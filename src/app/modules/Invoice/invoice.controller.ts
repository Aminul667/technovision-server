import { Request, Response } from "express";
import catchAsync from "../../../shared/catchAsync";
import { InvoiceService } from "./invoice.service";

// Streams the invoice PDF. `?download=1` asks the browser to save it instead
// of displaying it inline (the in-app viewer uses inline).
const sendPdf = (
  req: Request,
  res: Response,
  { pdf, fileName }: { pdf: Buffer; fileName: string },
) => {
  const disposition = req.query.download ? "attachment" : "inline";
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Length", pdf.length);
  res.setHeader("Content-Disposition", `${disposition}; filename="${fileName}"`);
  // Personal data: never cache in shared caches.
  res.setHeader("Cache-Control", "private, no-store");
  res.end(pdf);
};

// Customer: only their own orders (another user's order is a 404).
const getMyInvoice = catchAsync(async (req: Request, res: Response) => {
  const result = await InvoiceService.getInvoicePdf(req.params.orderId as string, {
    userId: req.user!.id,
  });
  sendPdf(req, res, result);
});

// Admin: any order (the route is guarded by auth(UserRole.ADMIN)).
const getInvoiceForAdmin = catchAsync(async (req: Request, res: Response) => {
  const result = await InvoiceService.getInvoicePdf(req.params.orderId as string);
  sendPdf(req, res, result);
});

export const InvoiceController = { getMyInvoice, getInvoiceForAdmin };
