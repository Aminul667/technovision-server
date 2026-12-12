import { NextFunction, Request, Response } from "express";
import { Prisma } from "../../../generated/prisma/client";
import httpStatus from "http-status";
import ApiError from "../error/ApiErrors";
import config from "../../config";
import { ZodError } from "zod";

function errorHandler(
  err: any,
  req: Request,
  res: Response,
  next: NextFunction,
) {
  let statusCode = 500;
  let errorMessage = "Internal Server Error";
  let errorDetails: any = undefined;
  // Field-level issues in the shape the client maps onto form fields
  let errorMessages: { path: string; message: string }[] | undefined;

  console.error(`${req.method} ${req.originalUrl} failed:`, err);

  // Custom application errors
  if (err instanceof ApiError) {
    statusCode = err.statusCode;
    errorMessage = err.message || errorMessage;
  }

  // Zod validation errors
  else if (err instanceof ZodError) {
    statusCode = httpStatus.BAD_REQUEST;

    // Strip the request wrapper so paths match form field names
    // ("body.contactNumber" -> "contactNumber").
    errorMessages = err.issues.map((issue) => {
      const segments = issue.path.map(String);
      if (["body", "query", "params"].includes(segments[0] ?? "")) {
        segments.shift();
      }
      return { path: segments.join("."), message: issue.message };
    });

    // Lead with the first real problem rather than a generic
    // "Validation failed", so toasts tell the user what to fix.
    const [first, ...rest] = errorMessages;
    errorMessage = first
      ? rest.length
        ? `${first.message} (and ${rest.length} more issue${rest.length === 1 ? "" : "s"})`
        : first.message
      : "Some of the information provided is invalid.";

    errorDetails = errorMessages;
  }

  // Prisma validation errors
  else if (err instanceof Prisma.PrismaClientValidationError) {
    statusCode = httpStatus.BAD_REQUEST;

    const argErrors = err.message.match(/Argument `(\w+)`[^\n]*/g);
    if (argErrors) {
      errorMessage = argErrors.map((line) => line.trim()).join("; ");
    } else {
      errorMessage = "Invalid or missing input fields";
    }
  }

  // Prisma known request errors
  else if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case "P2002": {
        statusCode = httpStatus.CONFLICT;
        const meta = err.meta as any;
        const fields =
          meta?.target ?? meta?.driverAdapterError?.cause?.constraint?.fields;
        const target = (fields as string[])?.join(", ");
        errorMessage = target
          ? `Duplicate value for: ${target}`
          : "Duplicate key error";
        break;
      }

      case "P2025":
        statusCode = httpStatus.BAD_REQUEST;
        errorMessage = "Required record not found";
        break;

      case "P2003":
        statusCode = httpStatus.BAD_REQUEST;
        errorMessage = "Foreign key constraint failed";
        break;

      default:
        statusCode = httpStatus.BAD_REQUEST;
        errorMessage = "Database request error";
    }
  }

  // Prisma unknown request errors
  else if (err instanceof Prisma.PrismaClientUnknownRequestError) {
    statusCode = httpStatus.INTERNAL_SERVER_ERROR;
    errorMessage = "Error occurred during query execution";
  }

  // Prisma initialization errors
  else if (err instanceof Prisma.PrismaClientInitializationError) {
    switch (err.errorCode) {
      case "P1000":
        statusCode = httpStatus.UNAUTHORIZED;
        errorMessage = "Authentication failed. Please check credentials";
        break;

      case "P1001":
        statusCode = httpStatus.SERVICE_UNAVAILABLE;
        errorMessage = "Cannot reach database server";
        break;

      default:
        statusCode = httpStatus.INTERNAL_SERVER_ERROR;
        errorMessage = "Database initialization failed";
    }
  }

  // Only expose technical details in development, without replacing
  // details a branch above already mapped (e.g. Zod field issues).
  if (config.env === "development") {
    errorDetails = {
      ...(errorDetails !== undefined && { issues: errorDetails }),
      name: err?.name,
      message: err?.message,
      code: err?.code,
      meta: err?.meta,
      stack: err?.stack,
    };
  }

  res.status(statusCode).json({
    success: false,
    message: errorMessage,
    ...(errorMessages && { errorMessages }),
    error: errorDetails,
  });
}

export default errorHandler;
