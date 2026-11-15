// Customer-facing order numbers: "TV" + yymmdd (UK date the order was placed)
// + "N" + the running number (Order.displayId).
//
//   order #21 placed 11 Nov 2026  →  TV261111N21
//
// Letters and digits only, so it's safe in links/search and a double-click
// selects the whole thing. The running number alone guarantees uniqueness.

export const ORDER_NUMBER_PREFIX = "TV";
const TIME_ZONE = "Europe/London";

// yymmdd in UK time, so a late-night order during BST gets the right day.
const ukDateStamp = (date: Date) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}${get("month")}${get("day")}`;
};

/** Builds the order number, e.g. formatOrderNumber(21, createdAt) → "TV261111N21". */
export const formatOrderNumber = (displayId: number, createdAt: Date) =>
  `${ORDER_NUMBER_PREFIX}${ukDateStamp(createdAt)}N${displayId}`;

const LOOKS_LIKE_ORDER_NUMBER = /^\s*tv[\s._#-]*\d/i;

/**
 * Makes order-number searches forgiving: "tv-261111-n21", "TV 261111 N21"
 * and "#TV261111N21" all become "TV261111N21". Other search terms (names,
 * emails, payment intents) are returned unchanged.
 */
export const normalizeOrderNumberSearch = (term: string) =>
  LOOKS_LIKE_ORDER_NUMBER.test(term.replace(/^#/, ""))
    ? term.replace(/[^a-z0-9]/gi, "").toUpperCase()
    : term;
