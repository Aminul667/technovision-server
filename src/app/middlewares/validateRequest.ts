import { NextFunction, Request, Response } from "express";
import { ZodObject } from "zod";

const validateRequest =
  (schema: ZodObject) =>
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Write the parsed result back so Zod defaults/transforms (trim,
      // uppercase, .default()) actually reach the controllers.
      const parsed = await schema.parseAsync({
        body: req.body,
      });
      req.body = parsed.body;
      return next();
    } catch (err) {
      next(err);
    }
  };

export default validateRequest;
