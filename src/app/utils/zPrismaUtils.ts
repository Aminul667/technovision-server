import z from "zod";

type UndefinedToNull<T> = {
  [K in keyof T]: undefined extends T[K]
    ? Exclude<T[K], undefined> | null
    : T[K];
};

export const zFromPrismaEnum = <T extends string>(
  e: Record<string, T>,
  label = "Value",
) => {
  const values = Object.values(e) as [T, ...T[]];
  return z.enum(values, {
    message: `${label} must be one of: ${values.join(", ")}.`,
  });
};

export function zodToPrisma<T extends Record<string, any>>(
  input: T
): UndefinedToNull<T> {
  const out: Record<string, unknown> = {};

  for (const key in input) {
    out[key] = input[key] === undefined ? null : input[key];
  }

  return out as UndefinedToNull<T>;
}
