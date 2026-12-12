import { Prisma, Status } from "../../../../generated/prisma/client";
import { prisma } from "../../../lib/prisma";
import { mapVariantWithOffer } from "../Variant/variant.utils";
import { RagEmbedding } from "./rag.embedding";

export type TProductSearchParams = {
  query: string;
  minPrice?: number | null;
  maxPrice?: number | null;
  category?: string | null;
  brand?: string | null;
  inStockOnly?: boolean | null;
  limit?: number | null;
};

// Reciprocal Rank Fusion constant — the standard value; dampens the advantage
// of being #1 vs #2 in either ranking.
const RRF_K = 60;
// Candidates taken from each ranking before fusing.
const CANDIDATES_PER_RANKING = 40;

// Escape LIKE wildcards in user/model-supplied text.
const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

// OR-query of the words in the search, e.g. "rtx 4060 laptop" ->
// "rtx | 4060 | laptop". Tokens are letters/digits only, so nothing in them
// can be read as a tsquery operator.
const toKeywordQuery = (query: string) => {
  const tokens = [
    ...new Set(query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []),
  ].filter((token) => token.length >= 2);
  return tokens.slice(0, 16).join(" | ");
};

// The price a customer actually pays for the cheapest variant.
const effectivePriceSql = Prisma.sql`COALESCE(p."startingFromDiscountedPrice", p."startingFromPrice")`;

/**
 * Hybrid product search: semantic (pgvector cosine) + keyword (Postgres full
 * text) rankings, fused with Reciprocal Rank Fusion. Keyword search catches
 * exact model names ("RTX 4060", "iPhone 15 Pro") that embeddings blur;
 * semantic search catches intent ("lightweight laptop for travel").
 *
 * Filters run in SQL on live columns, so status, price and stock are never
 * stale. Returns product ids, best first.
 */
const searchProductIds = async (params: TProductSearchParams) => {
  const limit = Math.min(Math.max(params.limit ?? 8, 1), 20);
  const vector = RagEmbedding.toVectorLiteral(
    await RagEmbedding.embedText(params.query),
  );
  const keywordQuery = toKeywordQuery(params.query);

  const conditions: Prisma.Sql[] = [
    Prisma.sql`p."isDeleted" = false`,
    Prisma.sql`p."status" = 'ACTIVE'`,
  ];
  if (params.minPrice != null) {
    conditions.push(Prisma.sql`${effectivePriceSql} >= ${params.minPrice}`);
  }
  if (params.maxPrice != null) {
    conditions.push(Prisma.sql`${effectivePriceSql} <= ${params.maxPrice}`);
  }
  if (params.category) {
    conditions.push(
      Prisma.sql`c."name" ILIKE ${`%${escapeLike(params.category)}%`}`,
    );
  }
  if (params.brand) {
    conditions.push(
      Prisma.sql`b."name" ILIKE ${`%${escapeLike(params.brand)}%`}`,
    );
  }
  if (params.inStockOnly) {
    conditions.push(Prisma.sql`EXISTS (
      SELECT 1 FROM "product_variants" v
      WHERE v."productId" = p."id"
        AND v."isDeleted" = false AND v."isActive" = true AND v."stock" > 0
    )`);
  }

  const keywordCte = keywordQuery
    ? Prisma.sql`
      keyword AS (
        SELECT f."id",
               ROW_NUMBER() OVER (ORDER BY ts_rank_cd(f."tsv", q) DESC) AS rank
        FROM filtered f, to_tsquery('simple', ${keywordQuery}) q
        WHERE f."tsv" @@ q
        ORDER BY ts_rank_cd(f."tsv", q) DESC
        LIMIT ${CANDIDATES_PER_RANKING}
      )`
    : Prisma.sql`
      keyword AS (
        SELECT NULL::text AS "id", NULL::bigint AS rank WHERE false
      )`;

  const rows = await prisma.$queryRaw<{ id: string }[]>`
    WITH filtered AS (
      SELECT p."id", e."embedding", to_tsvector('simple', e."content") AS "tsv"
      FROM "product_embeddings" e
      JOIN "products" p ON p."id" = e."productId"
      JOIN "categories" c ON c."id" = p."categoryId"
      JOIN "brands" b ON b."id" = p."brandId"
      WHERE ${Prisma.join(conditions, " AND ")}
    ),
    semantic AS (
      SELECT f."id",
             ROW_NUMBER() OVER (ORDER BY f."embedding" <=> ${vector}::vector) AS rank
      FROM filtered f
      ORDER BY f."embedding" <=> ${vector}::vector
      LIMIT ${CANDIDATES_PER_RANKING}
    ),
    ${keywordCte}
    SELECT COALESCE(s."id", k."id") AS "id"
    FROM semantic s
    FULL OUTER JOIN keyword k ON k."id" = s."id"
    ORDER BY
      COALESCE(1.0 / (${RRF_K} + s.rank), 0) +
      COALESCE(1.0 / (${RRF_K} + k.rank), 0) DESC
    LIMIT ${limit}
  `;

  return rows.map((row) => row.id);
};

/**
 * Nearest neighbours of a product's own embedding — no LLM, no embedding API
 * call, just one SQL query. Empty if the product hasn't been indexed yet.
 */
const similarProductIds = async (productId: string, limit = 8) => {
  const safeLimit = Math.min(Math.max(limit, 1), 20);
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    WITH target AS (
      SELECT "embedding" FROM "product_embeddings" WHERE "productId" = ${productId}
    )
    SELECT p."id"
    FROM "product_embeddings" e
    JOIN "products" p ON p."id" = e."productId"
    CROSS JOIN target t
    WHERE p."isDeleted" = false
      AND p."status" = 'ACTIVE'
      AND p."id" <> ${productId}
    ORDER BY e."embedding" <=> t."embedding"
    LIMIT ${safeLimit}
  `;
  return rows.map((row) => row.id);
};

// Same shape as the storefront product listing (ProductService
// .getAllProductsFromDB) so the client can reuse its product card.
const getProductCards = async (productIds: string[]) => {
  if (!productIds.length) return [];

  const products = await prisma.product.findMany({
    where: { id: { in: productIds }, isDeleted: false, status: Status.ACTIVE },
    include: {
      _count: {
        select: { variants: { where: { isDeleted: false, isActive: true } } },
      },
      category: {
        select: { id: true, name: true, image: true, categoryType: true },
      },
      brand: { select: { id: true, name: true, image: true } },
    },
  });

  const byId = new Map(products.map((product) => [product.id, product]));
  return productIds
    .map((id) => byId.get(id))
    .filter((product) => product !== undefined)
    .map(({ _count, ...product }) => ({
      ...product,
      variantCount: _count.variants,
    }));
};

const assistantVariantSelect = {
  id: true,
  model: true,
  colorName: true,
  price: true,
  stock: true,
  ram: true,
  storage: true,
  processor: true,
  cpuCore: true,
  gpuCore: true,
  screenSize: true,
  condition: true,
  offerAssignment: {
    select: {
      startsAt: true,
      endsAt: true,
      offer: {
        select: { id: true, name: true, type: true, value: true, isActive: true },
      },
    },
  },
} satisfies Prisma.ProductVariantSelect;

/**
 * Live product data for the assistant: current prices (after offers), stock
 * and specs. `withDescription` adds the description text (embedded copy).
 */
const getProductsForAssistant = async (
  productIds: string[],
  { withDescription = false, maxVariants = 6 } = {},
) => {
  if (!productIds.length) return [];

  const products = await prisma.product.findMany({
    where: { id: { in: productIds }, isDeleted: false, status: Status.ACTIVE },
    select: {
      id: true,
      title: true,
      averageRating: true,
      brand: { select: { name: true } },
      category: { select: { name: true } },
      embedding: withDescription ? { select: { content: true } } : false,
      variants: {
        where: { isDeleted: false, isActive: true },
        select: assistantVariantSelect,
        orderBy: { price: "asc" },
      },
    },
  });

  const byId = new Map(products.map((product) => [product.id, product]));
  return productIds
    .map((id) => byId.get(id))
    .filter((product) => product !== undefined)
    .map((product) => {
      const variants = product.variants.map(mapVariantWithOffer);
      const prices = variants.map((v) => v.discountedPrice ?? v.price);

      return {
        productId: product.id,
        title: product.title,
        brand: product.brand.name,
        category: product.category.name,
        averageRating: product.averageRating,
        lowestPrice: prices.length ? Math.min(...prices) : null,
        inStock: variants.some((v) => v.stock > 0),
        variantCount: variants.length,
        variants: variants.slice(0, maxVariants).map((v) => ({
          model: v.model,
          colour: v.colorName,
          ram: v.ram,
          storage: v.storage,
          processor: v.processor,
          cpuCores: v.cpuCore,
          gpuCores: v.gpuCore,
          screenSize: v.screenSize,
          condition: v.condition,
          price: v.price,
          priceAfterOffer: v.discountedPrice ?? null,
          offer: v.offer?.name ?? null,
          inStock: v.stock > 0,
        })),
        ...(withDescription && {
          details: product.embedding?.content ?? null,
        }),
      };
    });
};

export const RagSearch = {
  searchProductIds,
  similarProductIds,
  getProductCards,
  getProductsForAssistant,
};
