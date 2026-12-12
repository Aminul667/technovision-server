import httpStatus from "http-status";
import { ZodError } from "zod";
import { TErrorSource, TSimplifiedError } from "../interfaces/error.interface";

export const handleZodError = (err: ZodError): TSimplifiedError => {
  // Strip the request wrapper so paths match form field names
  // ("body.contactNumber" -> "contactNumber").
  const errorMessages: TErrorSource[] = err.issues.map((issue) => {
    const segments = issue.path.map(String);
    if (["body", "query", "params"].includes(segments[0] ?? "")) {
      segments.shift();
    }
    return { path: segments.join("."), message: issue.message };
  });

  // Lead with the first real problem rather than a generic
  // "Validation failed", so toasts tell the user what to fix.
  const [first, ...rest] = errorMessages;
  const message = first
    ? rest.length
      ? `${first.message} (and ${rest.length} more issue${rest.length === 1 ? "" : "s"})`
      : first.message
    : "Some of the information provided is invalid.";

  return { statusCode: httpStatus.BAD_REQUEST, message, errorMessages };
};
