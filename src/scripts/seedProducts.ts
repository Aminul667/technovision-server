import {
  ProductCondition,
  Status,
} from "../../generated/prisma/enums";
import { generateSlug } from "../app/utils/slug";
import { prisma } from "../app/lib/prisma";
import { isRunDirectly, runScript } from "./runScript";
import { readSeedData } from "./seedData";

// Seeds products and their variants from data/products.json.
// Run with: pnpm seed:products (after brands, categories and colours).
//
// Each product names its brand, category and variant colours; those are
// looked up by name in the database, so run the earlier seeds first.
//
// Safe to re-run: a product whose title matches an existing (non-deleted)
// product is skipped along with its variants. The whole file is checked
// before anything is written, and each product is created together with its
// variants in one transaction, so a failure never leaves a half-made product.
//
// Defaults: status ACTIVE (visible in the shop), thumbnail = first image of
// the first variant, startingFromPrice = cheapest variant price.

type VariantSeed = {
  sku: string;
  model: string;
  color?: string;
  price: number;
  stock?: number;
  ram?: string;
  storage?: string;
  processor?: string;
  cpuCore?: string;
  gpuCore?: string;
  screenSize?: string;
  condition: ProductCondition;
  images: string[];
  isActive?: boolean;
};

type ProductSeed = {
  title: string;
  brand: string;
  category: string;
  description: string;
  tags?: string[];
  thumbnail?: string;
  status?: Status;
  isNewArrival?: boolean;
  isBestSelling?: boolean;
  variants: VariantSeed[];
};

const FILE = "products.json";
const CONDITIONS = Object.values(ProductCondition) as string[];
const STATUSES = Object.values(Status) as string[];

const isUrl = (value: unknown) => {
  if (typeof value !== "string") return false;
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

export const seedProducts = async () => {
  const rows = readSeedData<ProductSeed>(FILE);

  const [brands, categories, colors, existingSkus] = await Promise.all([
    prisma.brand.findMany({ where: { isDeleted: false }, select: { id: true, name: true } }),
    prisma.category.findMany({ where: { isDeleted: false }, select: { id: true, name: true } }),
    prisma.color.findMany({ select: { name: true, code: true } }),
    prisma.productVariant.findMany({ where: { isDeleted: false }, select: { sku: true } }),
  ]);
  const byName = <T extends { name: string }>(list: T[]) =>
    new Map(list.map((x) => [x.name.toLowerCase(), x]));
  const brandMap = byName(brands);
  const categoryMap = byName(categories);
  const colorMap = byName(colors);
  const skusInDb = new Set(existingSkus.map((v) => v.sku.toLowerCase()));

  // ── Validate the whole file before writing anything ──────────────────────
  const problems: string[] = [];
  const slugsInFile = new Set<string>();
  const skusInFile = new Set<string>();

  rows.forEach((row, i) => {
    const label = row.title?.trim() || `entry ${i + 1}`;
    const fail = (msg: string) => problems.push(`"${label}": ${msg}`);

    if (!row.title?.trim()) fail("missing title");
    if (!row.description?.trim()) fail("missing description");
    const slug = generateSlug(row.title ?? "");
    if (slugsInFile.has(slug)) fail("title is listed twice");
    slugsInFile.add(slug);

    if (!brandMap.has(row.brand?.toLowerCase() ?? ""))
      fail(`brand "${row.brand}" not found (run pnpm seed:brands first)`);
    if (!categoryMap.has(row.category?.toLowerCase() ?? ""))
      fail(`category "${row.category}" not found (run pnpm seed:categories first)`);
    if (row.status && !STATUSES.includes(row.status))
      fail(`status "${row.status}" must be one of ${STATUSES.join(", ")}`);
    if (row.thumbnail && !isUrl(row.thumbnail)) fail("thumbnail must be a URL");

    if (!Array.isArray(row.variants) || row.variants.length === 0) {
      fail("needs at least one variant");
      return;
    }
    row.variants.forEach((v, j) => {
      const vfail = (msg: string) => fail(`variant ${j + 1} (${v.sku ?? "no SKU"}): ${msg}`);
      const sku = v.sku?.trim().toLowerCase();
      if (!sku) vfail("missing sku");
      else if (skusInFile.has(sku)) vfail("SKU is used twice in the file");
      skusInFile.add(sku ?? "");
      if (!v.model?.trim()) vfail("missing model");
      if (typeof v.price !== "number" || v.price < 0) vfail("price must be a number ≥ 0");
      if (v.stock !== undefined && (!Number.isInteger(v.stock) || v.stock < 0))
        vfail("stock must be a whole number ≥ 0");
      if (!CONDITIONS.includes(v.condition))
        vfail(`condition "${v.condition}" must be one of ${CONDITIONS.join(", ")}`);
      if (v.color && !colorMap.has(v.color.toLowerCase()))
        vfail(`colour "${v.color}" not found (run pnpm seed:colors first)`);
      if (!Array.isArray(v.images) || v.images.length === 0 || !v.images.every(isUrl))
        vfail("needs at least one image, and every image must be a URL");
    });
  });

  if (problems.length > 0) {
    throw new Error(`${FILE} has problems:\n  - ${problems.join("\n  - ")}`);
  }

  // ── Create ────────────────────────────────────────────────────────────────
  let created = 0;
  let variantCount = 0;

  for (const row of rows) {
    const title = row.title.trim();
    const slug = generateSlug(title);

    const duplicate = await prisma.product.findFirst({
      where: { slug, isDeleted: false },
      select: { id: true },
    });
    if (duplicate) {
      console.log(`  Skipped ${title} (already exists)`);
      continue;
    }

    // A new product's SKU clashing with an existing variant would break the
    // admin's SKU lookups, so refuse rather than create a duplicate.
    const clash = row.variants.find((v) => skusInDb.has(v.sku.trim().toLowerCase()));
    if (clash) {
      console.log(`  Skipped ${title} (SKU ${clash.sku} is already used by another variant)`);
      continue;
    }

    const firstImage = row.variants[0]!.images[0]!;
    const cheapest = Math.min(...row.variants.map((v) => v.price));

    await prisma.product.create({
      data: {
        title,
        slug,
        description: row.description,
        tags: row.tags ?? [],
        thumbnail: row.thumbnail ?? firstImage,
        startingFromPrice: cheapest,
        status: row.status ?? Status.ACTIVE,
        isNewArrival: row.isNewArrival ?? false,
        isBestSelling: row.isBestSelling ?? false,
        brandId: brandMap.get(row.brand.toLowerCase())!.id,
        categoryId: categoryMap.get(row.category.toLowerCase())!.id,
        variants: {
          create: row.variants.map((v) => {
            const color = v.color ? colorMap.get(v.color.toLowerCase()) : undefined;
            return {
              sku: v.sku.trim(),
              model: v.model.trim(),
              colorName: color?.name ?? null,
              colorCode: color?.code ?? null,
              price: v.price,
              stock: v.stock ?? 0,
              ram: v.ram ?? null,
              storage: v.storage ?? null,
              processor: v.processor ?? null,
              cpuCore: v.cpuCore ?? null,
              gpuCore: v.gpuCore ?? null,
              screenSize: v.screenSize ?? null,
              condition: v.condition,
              images: v.images,
              isActive: v.isActive ?? true,
            };
          }),
        },
      },
    });

    row.variants.forEach((v) => skusInDb.add(v.sku.trim().toLowerCase()));
    console.log(`  Added ${title} (${row.variants.length} variant${row.variants.length === 1 ? "" : "s"}, from £${cheapest})`);
    created += 1;
    variantCount += row.variants.length;
  }

  console.log(
    `  Products: ${created} added with ${variantCount} variants, ${rows.length - created} skipped.`,
  );
};

if (isRunDirectly(import.meta.url)) void runScript(seedProducts);
