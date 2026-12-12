import { prisma } from "../app/lib/prisma";
import { isRunDirectly, runScript } from "./runScript";
import { checkNames, readSeedData } from "./seedData";

// Seeds product colours from data/colors.json. Run with: pnpm seed:colors
//
// Safe to re-run: a colour is skipped when its name or its hex code already
// exists (any letter case), since both are unique in the database. Codes are
// stored as uppercase 6-digit hex, e.g. "#1A2B3C".

type ColorSeed = { name: string; code: string };

const FILE = "colors.json";
const HEX = /^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})$/;

// "#abc" -> "#AABBCC", "#a1b2c3" -> "#A1B2C3"
const normalizeHex = (code: string) => {
  const hex = code.trim().slice(1);
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
  return `#${full.toUpperCase()}`;
};

export const seedColors = async () => {
  const rows = readSeedData<ColorSeed>(FILE);
  const names = checkNames(FILE, rows.map((r) => r.name));

  // Validate the whole file before writing anything.
  const seenCodes = new Map<string, string>();
  const codes = rows.map((row, i) => {
    const raw = typeof row.code === "string" ? row.code.trim() : "";
    if (!HEX.test(raw)) {
      throw new Error(
        `${FILE}: "${names[i]}" has code "${row.code}". Use a hex value like #FF0000.`,
      );
    }
    const code = normalizeHex(raw);
    const other = seenCodes.get(code);
    if (other) {
      throw new Error(`${FILE}: "${names[i]}" and "${other}" both use ${code}`);
    }
    seenCodes.set(code, names[i]!);
    return code;
  });

  const existing = await prisma.color.findMany({ select: { name: true, code: true } });
  const nameTaken = new Map(existing.map((c) => [c.name.toLowerCase(), c.name]));
  const codeTaken = new Map(existing.map((c) => [c.code.toUpperCase(), c.name]));

  let created = 0;
  for (const [i, name] of names.entries()) {
    const code = codes[i]!;
    if (nameTaken.has(name.toLowerCase())) {
      console.log(`  Skipped ${name} (already exists)`);
      continue;
    }
    const owner = codeTaken.get(code);
    if (owner) {
      console.log(`  Skipped ${name} (${code} is already used by "${owner}")`);
      continue;
    }
    await prisma.color.create({ data: { name, code } });
    console.log(`  Added ${name} ${code}`);
    created += 1;
  }

  console.log(`  Colours: ${created} added, ${rows.length - created} skipped.`);
};

if (isRunDirectly(import.meta.url)) void runScript(seedColors);
