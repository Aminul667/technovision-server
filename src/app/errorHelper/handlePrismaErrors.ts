import httpStatus from "http-status";
import { Prisma } from "../../../generated/prisma/client";
import { TSimplifiedError } from "../interfaces/error.interface";

export const handlePrismaClientValidationError = (
  err: Prisma.PrismaClientValidationError,
): TSimplifiedError => {
  const argErrors = err.message.match(/Argument `(\w+)`[^\n]*/g);

  return {
    statusCode: httpStatus.BAD_REQUEST,
    message: argErrors
      ? argErrors.map((line) => line.trim()).join("; ")
      : "Invalid or missing input fields",
  };
};

export const handlePrismaClientKnownRequestError = (
  err: Prisma.PrismaClientKnownRequestError,
): TSimplifiedError => {
  switch (err.code) {
    case "P2002": {
      const meta = err.meta as any;
      const fields =
        meta?.target ?? meta?.driverAdapterError?.cause?.constraint?.fields;
      const target = (fields as string[])?.join(", ");
      return {
        statusCode: httpStatus.CONFLICT,
        message: target
          ? `Duplicate value for: ${target}`
          : "Duplicate key error",
      };
    }

    case "P2025":
      return {
        statusCode: httpStatus.BAD_REQUEST,
        message: "Required record not found",
      };

    case "P2003":
      return {
        statusCode: httpStatus.BAD_REQUEST,
        message: "Foreign key constraint failed",
      };

    default:
      return {
        statusCode: httpStatus.BAD_REQUEST,
        message: "Database request error",
      };
  }
};

export const handlePrismaClientUnknownRequestError = (): TSimplifiedError => ({
  statusCode: httpStatus.INTERNAL_SERVER_ERROR,
  message: "Error occurred during query execution",
});

export const handlePrismaClientInitializationError = (
  err: Prisma.PrismaClientInitializationError,
): TSimplifiedError => {
  switch (err.errorCode) {
    case "P1000":
      return {
        statusCode: httpStatus.UNAUTHORIZED,
        message: "Authentication failed. Please check credentials",
      };

    case "P1001":
      return {
        statusCode: httpStatus.SERVICE_UNAVAILABLE,
        message: "Cannot reach database server",
      };

    default:
      return {
        statusCode: httpStatus.INTERNAL_SERVER_ERROR,
        message: "Database initialization failed",
      };
  }
};
