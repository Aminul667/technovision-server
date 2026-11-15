import { createHash } from "crypto";
import { Prisma } from "../../../../generated/prisma/client";
import config from "../../../config";
import { prisma } from "../../../lib/prisma";
import { isOpenAIConfigured } from "../../../lib/openai";
import { RagEmbedding } from "./rag.embedding";

// Everything the embedded text is built from. Price, stock and offers are
// intentionally absent: they change often and are joined live at search time.
const productDocumentInclude = {
  brand: { select: { name: true } },
  category: { select: { name: true } },
  variants: {
    where: { isDeleted: false, isActive: true },
    select: {
      model: true,
      colorName: true,
      ram: true,
      storage: true,
      processor: true,
      cpuCore: true,
      gpuCore: true,
      screenSize: true,
      condition: true,
      others: true,
    },
  },
} satisfies Prisma.ProductInclude;

type ProductForDocument = Prisma.ProductGetPayload<{
  include: typeof productDocumentInclude;
}>;

// text-embedding-3-small takes ~8k tokens; descriptions beyond this add little
// for retrieval and only cost tokens.
const MAX_DESCRIPTION_CHARS = 6000;

const unique = (values: (string | null | undefined)[]) => [
  ...new Set(
    values
      .map((value) => value?.trim())
      .filter((value): value is string => Boolean(value)),
  ),
];

// "LikeNew" -> "Like New", "VeryGood" -> "Very Good"
const humanizeEnum = (value: string) =>
  value.replace(/([a-z])([A-Z])/g, "$1 $2");

// Descriptions are Tiptap HTML. Keep block boundaries as line breaks so list
// items and paragraphs don't run together.
const htmlToText = (html: string) =>
  html
    .replace(/<\s*(br|\/p|\/li|\/h[1-6]|\/div)\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();

// `others` is a free-form spec record ({ "Battery": "5000mAh", ... }).
// Only primitive values are useful as text.
const otherSpecs = (variants: ProductForDocument["variants"]) => {
  const specs = new Map<string, Set<string>>();
  for (const variant of variants) {
    const others = variant.others;
    if (!others || typeof others !== "object" || Array.isArray(others)) continue;
    for (const [key, value] of Object.entries(others)) {
      if (
        typeof value !== "string" &&
        typeof value !== "number" &&
        typeof value !== "boolean"
      ) {
        continue;
      }
      const text = String(value).trim();
      if (!text) continue;
      if (!specs.has(key)) specs.set(key, new Set());
      specs.get(key)!.add(text);
    }
  }
  return [...specs].map(([key, values]) => `${key}: ${[...values].join(", ")}`);
};

/** The text that gets embedded for one product. */
const buildProductDocument = (product: ProductForDocument) => {
  const { variants } = product;
  const line = (label: string, values: string[]) =>
    values.length ? `${label}: ${values.join(", ")}` : null;

  const description = htmlToText(product.description).slice(
    0,
    MAX_DESCRIPTION_CHARS,
  );

  return [
    `Product: ${product.title}`,
    `Brand: ${product.brand.name}`,
    `Category: ${product.category.name}`,
    line("Tags", unique(product.tags)),
    line("Models", unique(variants.map((v) => v.model))),
    line("Processor", unique(variants.map((v) => v.processor))),
    line("CPU cores", unique(variants.map((v) => v.cpuCore))),
    line("GPU cores", unique(variants.map((v) => v.gpuCore))),
    line("RAM", unique(variants.map((v) => v.ram))),
    line("Storage", unique(variants.map((v) => v.storage))),
    line("Screen size", unique(variants.map((v) => v.screenSize))),
    line("Colours", unique(variants.map((v) => v.colorName))),
    line(
      "Condition",
      unique(variants.map((v) => humanizeEnum(v.condition))),
    ),
    ...otherSpecs(variants),
    description ? `Description:\n${description}` : null,
  ]
    .filter(Boolean)
    .join("\n");
};

// Includes the model name so switching embedding models re-embeds everything.
const hashContent = (content: string) =>
  createHash("sha256")
    .update(`${config.openai.embedding_model}\n${content}`)
    .digest("hex");

const upsertEmbedding = async (
  productId: string,
  content: string,
  contentHash: string,
  vector: number[],
) => {
  await prisma.$executeRaw`
    INSERT INTO "product_embeddings"
      ("id", "productId", "content", "contentHash", "model", "embedding", "updatedAt")
    VALUES (
      gen_random_uuid()::text,
      ${productId},
      ${content},
      ${contentHash},
      ${config.openai.embedding_model},
      ${RagEmbedding.toVectorLiteral(vector)}::vector,
      NOW()
    )
    ON CONFLICT ("productId") DO UPDATE SET
      "content" = EXCLUDED."content",
      "contentHash" = EXCLUDED."contentHash",
      "model" = EXCLUDED."model",
      "embedding" = EXCLUDED."embedding",
      "updatedAt" = NOW()
  `;
};

/**
 * Re-embeds one product if its text changed. Inactive products are indexed
 * too (search filters by status live), so activating one needs no re-index.
 */
const reindexProduct = async (productId: string) => {
  const product = await prisma.product.findUnique({
    where: { id: productId },
    include: productDocumentInclude,
  });

  // Hard-deleted products lose their embedding via ON DELETE CASCADE.
  if (!product) return { status: "missing" as const };

  if (product.isDeleted) {
    await prisma.productEmbedding.deleteMany({ where: { productId } });
    return { status: "removed" as const };
  }

  const content = buildProductDocument(product);
  const contentHash = hashContent(content);

  const existing = await prisma.productEmbedding.findUnique({
    where: { productId },
    select: { contentHash: true },
  });
  if (existing?.contentHash === contentHash) {
    return { status: "unchanged" as const };
  }

  const vector = await RagEmbedding.embedText(content);
  await upsertEmbedding(productId, content, contentHash, vector);
  return { status: "embedded" as const };
};

/**
 * Called after admin product/variant writes. Never throws: a failed embedding
 * must not fail the admin's save — the daily cron re-index catches it up.
 */
const reindexProductSafe = async (productId: string) => {
  if (!isOpenAIConfigured()) return;
  try {
    await reindexProduct(productId);
  } catch (error) {
    console.error(`[rag] failed to re-index product ${productId}:`, error);
  }
};

/**
 * Re-indexes the whole catalogue, embedding only products whose text changed
 * (or all of them with `force`). Safe to run repeatedly — used by the daily
 * cron and the admin re-index endpoint.
 */
const reindexAllProducts = async ({ force = false } = {}) => {
  const [products, existing] = await Promise.all([
    prisma.product.findMany({
      where: { isDeleted: false },
      include: productDocumentInclude,
    }),
    prisma.productEmbedding.findMany({
      select: { productId: true, contentHash: true },
    }),
  ]);

  const existingHashes = new Map(
    existing.map((row) => [row.productId, row.contentHash]),
  );

  const changed = products
    .map((product) => {
      const content = buildProductDocument(product);
      return { productId: product.id, content, contentHash: hashContent(content) };
    })
    .filter(
      (doc) => force || existingHashes.get(doc.productId) !== doc.contentHash,
    );

  if (changed.length) {
    const vectors = await RagEmbedding.embedTexts(
      changed.map((doc) => doc.content),
    );
    for (const [i, doc] of changed.entries()) {
      await upsertEmbedding(
        doc.productId,
        doc.content,
        doc.contentHash,
        vectors[i]!,
      );
    }
  }

  // Soft-deleted products keep their row in `products`, so the cascade
  // doesn't fire for them.
  const removed = await prisma.productEmbedding.deleteMany({
    where: { product: { isDeleted: true } },
  });

  return {
    totalProducts: products.length,
    embedded: changed.length,
    unchanged: products.length - changed.length,
    removed: removed.count,
  };
};

export const RagIndexing = {
  buildProductDocument,
  reindexProduct,
  reindexProductSafe,
  reindexAllProducts,
};
