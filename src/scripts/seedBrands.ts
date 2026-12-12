import { prisma } from "../app/lib/prisma";
import { isRunDirectly, runScript } from "./runScript";
import { checkNames, readSeedData } from "./seedData";

// Seeds brands from data/brands.json. Run with: pnpm seed:brands
//
// Safe to re-run: a brand whose name already exists (any letter case,
// including soft-deleted ones) is skipped. New brands are appended after the
// existing ones, in the order they appear in the file.

type BrandSeed = { name: string; image?: string | null };

const FILE = "brands.json";

export const seedBrands = async () => {
  const rows = readSeedData<BrandSeed>(FILE);
  const names = checkNames(FILE, rows.map((r) => r.name));

  const existing = await prisma.brand.findMany({
    select: { name: true, isDeleted: true, position: true },
  });
  const existingByName = new Map(existing.map((b) => [b.name.toLowerCase(), b]));
  let position = Math.max(0, ...existing.map((b) => b.position));

  let created = 0;
  for (const [i, row] of rows.entries()) {
    const name = names[i]!;
    const found = existingByName.get(name.toLowerCase());
    if (found) {
      console.log(`  Skipped ${name} (already exists${found.isDeleted ? ", deleted" : ""})`);
      continue;
    }
    position += 1;
    await prisma.brand.create({
      data: { name, image: row.image ?? null, position },
    });
    console.log(`  Added ${name}`);
    created += 1;
  }

  console.log(`  Brands: ${created} added, ${rows.length - created} skipped.`);
};

if (isRunDirectly(import.meta.url)) void runScript(seedBrands);
