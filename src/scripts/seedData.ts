import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// Seed data lives as JSON in src/scripts/data/ so it can be edited without
// touching code. Each seed reads its own file through readSeedData().

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "data");

export const readSeedData = <T>(fileName: string): T[] => {
  const filePath = path.join(DATA_DIR, fileName);
  const parsed: unknown = JSON.parse(fs.readFileSync(filePath, "utf8"));
  if (!Array.isArray(parsed)) {
    throw new Error(`${fileName} must contain a JSON array`);
  }
  return parsed as T[];
};

/** Trims a name and rejects blanks and duplicates (case-insensitive) in a file. */
export const checkNames = (fileName: string, names: unknown[]) => {
  const seen = new Set<string>();
  return names.map((raw, i) => {
    const name = typeof raw === "string" ? raw.trim() : "";
    if (!name) throw new Error(`${fileName}: entry ${i + 1} has no name`);
    const key = name.toLowerCase();
    if (seen.has(key)) throw new Error(`${fileName}: "${name}" is listed twice`);
    seen.add(key);
    return name;
  });
};
