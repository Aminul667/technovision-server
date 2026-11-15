// UK calendar days for reporting. The server runs in UTC (Vercel), so
// "today" must be worked out in Europe/London — otherwise during BST the day
// would reset at 1 a.m. UK time and late-evening sales land on tomorrow.

const TIME_ZONE = "Europe/London";

const formatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

const londonParts = (d: Date) => {
  const out: Record<string, number> = {};
  for (const p of formatter.formatToParts(d)) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return out as Record<
    "year" | "month" | "day" | "hour" | "minute" | "second",
    number
  >;
};

// How far London's wall clock is ahead of UTC at instant `d` (0 or 1 hour).
const londonOffsetMs = (d: Date) => {
  const p = londonParts(d);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(d.getTime() / 1000) * 1000;
};

const pad = (n: number) => String(n).padStart(2, "0");

/** The UK calendar date of an instant, as "yyyy-mm-dd". */
export const ukDateKey = (d: Date) => {
  const p = londonParts(d);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
};

/**
 * 00:00 UK time on the day containing `d`, moved by `addDays` calendar days
 * (e.g. startOfUkDay(now, -7) = midnight UK time a week ago). Correct across
 * BST/GMT changes.
 */
export const startOfUkDay = (d: Date = new Date(), addDays = 0) => {
  const p = londonParts(d);
  const utcMidnight = Date.UTC(p.year, p.month - 1, p.day + addDays);
  return new Date(utcMidnight - londonOffsetMs(new Date(utcMidnight)));
};

/** The calendar date after a "yyyy-mm-dd" key. */
export const nextDateKey = (key: string) => {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
};
