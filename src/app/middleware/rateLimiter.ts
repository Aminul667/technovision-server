import { RateLimiterMemory, RateLimiterRes } from "rate-limiter-flexible";
import { NextFunction, Request, Response } from "express";

export const createRateLimiter = (
  windowMs: number = 15 * 60 * 1000,
  max: number = 10,
  message: string = "Too many attempts, please try again later.",
) => {
  const rateLimiter = new RateLimiterMemory({
    points: max, // max requests
    duration: windowMs / 1000, // convert ms to seconds
  });

  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const key = req.ip || "unknown";
      await rateLimiter.consume(key);
      next();
    } catch (err) {
      // consume() rejects with a plain RateLimiterRes when the limit is hit,
      // and a real Error on store/programming failures — only the former
      // should become a 429.
      if (err instanceof Error) return next(err);

      const msBeforeNext = (err as RateLimiterRes).msBeforeNext ?? 1000;
      res.set("Retry-After", String(Math.max(1, Math.ceil(msBeforeNext / 1000))));
      res.status(429).json({ success: false, message });
    }
  };
};

// Lenient app-wide limit: 100 requests per minute per IP
export const globalLimiter = createRateLimiter(
  60 * 1000,
  100,
  "Too many requests, please try again later.",
);