import { z, ZodTypeAny } from "zod";
import { Request, Response, NextFunction, RequestHandler } from "express";

export function validateQuery<S extends ZodTypeAny>(schema: S): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const raw = req.query ?? {};
    const cleaned = Object.fromEntries(
      Object.entries(raw).filter(
        ([, v]) => v !== "" && v !== undefined && v !== null
      )
    );

    const parsed = schema.safeParse(cleaned);
    if (!parsed.success) {
      // Hand off to the global error handler so query errors get the same
      // readable message + errorMessages shape as body validation errors.
      return next(parsed.error);
    }

    res.locals.query = parsed.data;
    next();
  };
}
