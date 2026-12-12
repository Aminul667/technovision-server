import { NextFunction, Request, Response } from "express";
import { Prisma } from "../../../generated/prisma/client";
import { ZodError } from "zod";
import AppError from "../errorHelper/AppError";
import {
  handlePrismaClientInitializationError,
  handlePrismaClientKnownRequestError,
  handlePrismaClientUnknownRequestError,
  handlePrismaClientValidationError,
} from "../errorHelper/handlePrismaErrors";
import { handleZodError } from "../errorHelper/handleZodError";
import { TSimplifiedError } from "../interfaces/error.interface";
import config from "../config/env";

// Maps a thrown value onto a status code + client-safe message. Each error
// family has its own translator in ../errorHelper.
const simplifyError = (err: unknown): TSimplifiedError => {
  if (err instanceof AppError) {
    return {
      statusCode: err.statusCode,
      message: err.message || "Internal Server Error",
    };
  }
  if (err instanceof ZodError) return handleZodError(err);
  if (err instanceof Prisma.PrismaClientValidationError) {
    return handlePrismaClientValidationError(err);
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    return handlePrismaClientKnownRequestError(err);
  }
  if (err instanceof Prisma.PrismaClientUnknownRequestError) {
    return handlePrismaClientUnknownRequestError();
  }
  if (err instanceof Prisma.PrismaClientInitializationError) {
    return handlePrismaClientInitializationError(err);
  }

  return { statusCode: 500, message: "Internal Server Error" };
};

function errorHandler(
  err: any,
  req: Request,
  res: Response,
  next: NextFunction,
) {
  console.error(`${req.method} ${req.originalUrl} failed:`, err);

  const { statusCode, message, errorMessages } = simplifyError(err);

  // Field issues (Zod) are safe to send in every environment.
  let errorDetails: any = errorMessages;

  // Only expose technical details in development, without replacing
  // details already mapped above (e.g. Zod field issues).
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
    message,
    ...(errorMessages && { errorMessages }),
    error: errorDetails,
  });
}

export default errorHandler;
