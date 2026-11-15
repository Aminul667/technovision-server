import { z } from "zod";

/**
 * Global fallback messages for Zod issues that a schema didn't give a
 * custom message for. Turns "Invalid input: expected string, received
 * undefined" into "Shipping city is required."
 *
 * Schema-level messages always win over this map.
 */

// "shippingPostalCode" -> "Shipping postal code"
export const humanizeField = (path: PropertyKey[] = []): string => {
  // Skip the request wrapper ("body"/"query"/"params") and array indexes.
  const key = [...path]
    .reverse()
    .find((p) => typeof p === "string" && !["body", "query", "params"].includes(p));
  if (typeof key !== "string") return "This field";
  const words = key
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .toLowerCase()
    .trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const describeType = (expected: unknown): string => {
  switch (expected) {
    case "string":
      return "text";
    case "number":
    case "int":
      return "a number";
    case "boolean":
      return "true or false";
    case "array":
      return "a list";
    case "object":
      return "an object";
    case "date":
      return "a date";
    default:
      return String(expected);
  }
};

const FORMAT_LABELS: Record<string, string> = {
  email: "a valid email address",
  url: "a valid URL",
  uuid: "a valid ID",
  datetime: "a valid date and time",
  date: "a valid date",
  regex: "in the correct format",
};

export const zodErrorMap = (iss: any): string | undefined => {
  const field = humanizeField(iss.path);

  switch (iss.code) {
    case "invalid_type":
      if (iss.input === undefined || iss.input === null) {
        return `${field} is required.`;
      }
      return `${field} must be ${describeType(iss.expected)}.`;

    case "too_small": {
      const min = Number(iss.minimum);
      if (iss.origin === "string") {
        return min <= 1
          ? `${field} is required.`
          : `${field} must be at least ${min} characters.`;
      }
      if (iss.origin === "array" || iss.origin === "set") {
        return `${field} must contain at least ${min} item${min === 1 ? "" : "s"}.`;
      }
      return iss.inclusive === false
        ? `${field} must be greater than ${min}.`
        : `${field} must be at least ${min}.`;
    }

    case "too_big": {
      const max = Number(iss.maximum);
      if (iss.origin === "string") {
        return `${field} must be ${max} characters or fewer.`;
      }
      if (iss.origin === "array" || iss.origin === "set") {
        return `${field} must contain at most ${max} item${max === 1 ? "" : "s"}.`;
      }
      return iss.inclusive === false
        ? `${field} must be less than ${max}.`
        : `${field} must be at most ${max}.`;
    }

    case "invalid_format":
      return `${field} must be ${FORMAT_LABELS[iss.format] ?? "in a valid format"}.`;

    case "invalid_value":
      if (Array.isArray(iss.values) && iss.values.length) {
        return `${field} must be one of: ${iss.values.join(", ")}.`;
      }
      return `${field} has an invalid value.`;

    case "not_multiple_of":
      return iss.divisor === 1
        ? `${field} must be a whole number.`
        : `${field} must be a multiple of ${iss.divisor}.`;

    case "unrecognized_keys":
      return `Unexpected field${iss.keys?.length === 1 ? "" : "s"}: ${iss.keys?.join(", ")}.`;

    default:
      return `${field} is invalid.`;
  }
};

let installed = false;
export const installZodErrorMap = () => {
  if (installed) return;
  z.config({ customError: zodErrorMap });
  installed = true;
};
