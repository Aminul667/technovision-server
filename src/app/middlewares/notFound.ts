import { Request, Response } from "express";

export function notFound(req: Request, res: Response) {
  res.status(404).json({
    success: false,
    message: "API NOT FOUND",
    path: req.originalUrl,
    date: Date(),
  });
}
