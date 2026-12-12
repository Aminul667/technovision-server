import { CategoryType } from "../../generated/prisma/enums";
import { prisma } from "../app/lib/prisma";
import { isRunDirectly, runScript } from "./runScript";
import { checkNames, readSeedData } from "./seedData";

// Seeds categories from data/categories.json. Run with: pnpm seed:categories
//
// Safe to re-run: a category whose name already exists (any letter case,
// including soft-deleted ones) is skipped. New categories are appended after
// the existing ones, in the order they appear in the file.
//
// categoryType must be one of: Featured, HotCategories, TopCategories, Other.

type CategorySeed = {
  name: string;
  categoryType: CategoryType;
  image?: string | null;
};

const FILE = "categories.json";
const VALID_TYPES = Object.values(CategoryType) as string[];

export const seedCategories = async () => {
  const rows = readSeedData<CategorySeed>(FILE);
  const names = checkNames(FILE, rows.map((r) => r.name));

  // Validate the whole file before writing anything.
  rows.forEach((row, i) => {
    if (!VALID_TYPES.includes(row.categoryType)) {
      throw new Error(
        `${FILE}: "${names[i]}" has categoryType "${row.categoryType}". Use one of: ${VALID_TYPES.join(", ")}`,
      );
    }
  });

  const existing = await prisma.category.findMany({
    select: { name: true, isDeleted: true, position: true },
  });
  const existingByName = new Map(existing.map((c) => [c.name.toLowerCase(), c]));
  let position = Math.max(0, ...existing.map((c) => c.position));

  let created = 0;
  for (const [i, row] of rows.entries()) {
    const name = names[i]!;
    const found = existingByName.get(name.toLowerCase());
    if (found) {
      console.log(`  Skipped ${name} (already exists${found.isDeleted ? ", deleted" : ""})`);
      continue;
    }
    position += 1;
    await prisma.category.create({
      data: {
        name,
        categoryType: row.categoryType,
        image: row.image ?? null,
        position,
      },
    });
    console.log(`  Added ${name} (${row.categoryType})`);
    created += 1;
  }

  console.log(`  Categories: ${created} added, ${rows.length - created} skipped.`);
};

if (isRunDirectly(import.meta.url)) void runScript(seedCategories);
