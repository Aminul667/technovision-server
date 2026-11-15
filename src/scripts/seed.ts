import { isRunDirectly, runScript } from "./runScript";
import { seedBrands } from "./seedBrands";
import { seedCategories } from "./seedCategories";
import { seedColors } from "./seedColors";
import { seedProducts } from "./seedProducts";
import { seedSuperAdmin } from "./seedSuperAdmin";

// Every seed, in dependency order. `pnpm seed` runs them all; each one skips
// what is already in the database and says so, so this is safe to re-run.
// A failing step is reported and the rest still run. New seeds go here and
// get their own `seed:<name>` script in package.json.
const SEEDS: { name: string; run: () => Promise<void> }[] = [
  { name: "Super admin", run: seedSuperAdmin },
  { name: "Brands", run: seedBrands },
  { name: "Categories", run: seedCategories },
  { name: "Colours", run: seedColors },
  { name: "Products", run: seedProducts },
];

const seedAll = async () => {
  const failed: string[] = [];

  for (const seed of SEEDS) {
    console.log(`\n${seed.name}`);
    try {
      await seed.run();
    } catch (error) {
      failed.push(seed.name);
      console.error(
        `  Failed: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  if (failed.length > 0) {
    throw new Error(`\nSeeding finished with errors in: ${failed.join(", ")}.`);
  }
  console.log("\nSeeding finished.");
};

if (isRunDirectly(import.meta.url)) void runScript(seedAll);
