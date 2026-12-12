import path from "path";
import { fileURLToPath } from "url";
import { prisma } from "../app/lib/prisma";

// Shared runner for the seed scripts in this folder.

/**
 * True when the file whose `import.meta.url` is passed is the script being
 * executed (`npx tsx src/scripts/seedBrands.ts`), false when it is only
 * imported (e.g. by seed.ts). Lets each seed run on its own or as part of
 * `pnpm seed` without running twice.
 */
export const isRunDirectly = (metaUrl: string) => {
  const entry = process.argv[1];
  if (!entry) return false;
  const normalize = (p: string) => {
    const resolved = path.resolve(p).replace(/\.(ts|js|mjs|cjs)$/, "");
    return process.platform === "win32" ? resolved.toLowerCase() : resolved;
  };
  return normalize(fileURLToPath(metaUrl)) === normalize(entry);
};

/**
 * Runs a script, reports a failure with a non-zero exit code, and always
 * closes the database connection so the process can exit.
 */
export const runScript = async (fn: () => Promise<void>) => {
  try {
    await fn();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
};
