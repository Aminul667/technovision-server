import { Request, Response } from "express";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import httpStatus from "http-status";
import { OrderService } from "./order.service";
import { stripe } from "../../../lib/stripe";
import config from "../../../config";
import { IQueryParams } from "../../interfaces/query.interface";
import { OrderStatus } from "../../../../generated/prisma/client";

const createOrder = catchAsync(async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const result = await OrderService.createOrderFromCart(userId, req.body);

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Order created. Proceed to payment.",
    data: result,
  });
});

// Raw body is required for Stripe signature verification.
// This handler is NOT wrapped in catchAsync — errors must be handled manually
// so we can return a 400 before Stripe retries.
const handleWebhook = async (req: Request, res: Response) => {
  const signature = req.headers["stripe-signature"] as string;

  // Stripe signature verification requires the exact raw bytes Stripe signed.
  // Vercel's serverless wrapper may pre-parse the body, so try the known
  // raw-body hints before falling back to streaming the request ourselves.
  const anyReq = req as unknown as { rawBody?: Buffer | string; body?: unknown; readable?: boolean };
  let rawBody: Buffer;
  if (Buffer.isBuffer(anyReq.rawBody)) {
    rawBody = anyReq.rawBody;
  } else if (typeof anyReq.rawBody === "string") {
    rawBody = Buffer.from(anyReq.rawBody);
  } else if (Buffer.isBuffer(anyReq.body)) {
    rawBody = anyReq.body;
  } else if (anyReq.readable) {
    rawBody = await new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => resolve(Buffer.concat(chunks)));
      req.on("error", reject);
    });
  } else {
    console.error("[stripe-webhook] raw request body is not available");
    return res.status(400).json({
      message: "Webhook error: raw request body is not available",
    });
  }

  let event;
  try {
    event = stripe.webhooks.constructEvent(
      rawBody,
      signature,
      config.stripe.stripe_webhook_secret as string,
    );
  } catch (err: any) {
    // Almost always a stale/mismatched STRIPE_WEBHOOK_SECRET (e.g. a new
    // `stripe listen` session or a redeployed endpoint). Log it — a silent 400
    // here means the whole order-fulfilment flow (PAID status, emails) never runs.
    console.error(
      `[stripe-webhook] signature verification failed: ${err.message}`,
    );
    return res.status(400).json({ message: `Webhook error: ${err.message}` });
  }

  console.log(`[stripe-webhook] received event: ${event.type}`);

  try {
    if (event.type === "payment_intent.succeeded") {
      const paymentIntent = event.data.object;
      await OrderService.handlePaymentSuccess(paymentIntent.id);
    }

    if (event.type === "payment_intent.payment_failed") {
      const paymentIntent = event.data.object;
      await OrderService.handlePaymentFailed(paymentIntent.id);
    }
  } catch (err) {
    // Return 500 so Stripe retries the webhook
    return res.status(500).json({ message: "Webhook handler failed" });
  }

  res.json({ received: true });
};

const getUserOrders = catchAsync(async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const result = await OrderService.getUserOrdersFromDB(userId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Orders retrieved successfully!",
    data: result,
  });
});

const getUserPaymentHistory = catchAsync(
  async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const result = await OrderService.getUserPaymentHistory(
      userId,
      req.query as IQueryParams,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Payment history retrieved successfully!",
      data: result.data,
      meta: result.meta,
    });
  },
);

const getPaymentDetailById = catchAsync(
  async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const orderId = req.params.orderId as string;
    const result = await OrderService.getPaymentDetailByIdForUser(
      userId,
      orderId,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Payment detail retrieved successfully!",
      data: result,
    });
  },
);

const getOrderById = catchAsync(async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const orderId = req.params.orderId as string;
  const result = await OrderService.getOrderByIdFromDB(userId, orderId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Order retrieved successfully!",
    data: result,
  });
});

const cancelOrder = catchAsync(async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const orderId = req.params.orderId as string;
  const result = await OrderService.cancelOrderInDB(userId, orderId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Order cancelled successfully!",
    data: result,
  });
});

// ─────────── Admin ───────────────────────────────────────────────────────

const getPaymentStatsForAdmin = catchAsync(async (_req: Request, res: Response) => {
  const result = await OrderService.getPaymentStatsForAdmin();
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Payment stats retrieved successfully",
    data: result,
  });
});

const getOrderStatsForAdmin = catchAsync(async (_req: Request, res: Response) => {
  const result = await OrderService.getOrderStatsForAdmin();
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Order stats retrieved successfully",
    data: result,
  });
});

const getAllOrdersForAdmin = catchAsync(async (req: Request, res: Response) => {
  const result = await OrderService.getAllOrdersForAdmin(
    req.query as IQueryParams,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Orders retrieved successfully!",
    data: result.data,
    meta: result.meta,
  });
});

const getOrderByIdForAdmin = catchAsync(async (req: Request, res: Response) => {
  const orderId = req.params.orderId as string;
  const result = await OrderService.getOrderByIdForAdmin(orderId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Order retrieved successfully!",
    data: result,
  });
});

const updateOrderStatusByAdmin = catchAsync(
  async (req: Request, res: Response) => {
    const orderId = req.params.orderId as string;
    const { status, trackingNumber, carrier, trackingLink, deliveryType } =
      req.body as {
        status: OrderStatus;
        trackingNumber?: string;
        carrier?: string;
        trackingLink?: string;
        deliveryType?: string;
      };
    const author = { id: req.user!.id, name: req.user!.name };
    const result = await OrderService.updateOrderStatusByAdmin(
      orderId,
      {
        status,
        ...(trackingNumber ? { trackingNumber } : {}),
        ...(carrier ? { carrier } : {}),
        ...(trackingLink ? { trackingLink } : {}),
        ...(deliveryType ? { deliveryType } : {}),
      },
      author,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: `Order status updated to ${status}`,
      data: result,
    });
  },
);

// Note to the customer + serials. Omitted fields are left unchanged; null
// clears them.
const updateOrderDetailsByAdmin = catchAsync(
  async (req: Request, res: Response) => {
    const orderId = req.params.orderId as string;
    const { customerNote, serials } = req.body as {
      customerNote?: string | null;
      serials?: { key: string; value: string }[] | null;
    };
    const result = await OrderService.updateOrderDetailsByAdmin(orderId, {
      customerNote,
      serials,
    });

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Order details saved",
      data: result,
    });
  },
);

// Full or partial refund. Body: { amount?, reason?, restock? } — amount
// omitted refunds the remaining balance; only listed items are restocked.
const refundOrder = catchAsync(async (req: Request, res: Response) => {
  const orderId = req.params.orderId as string;
  const author = { id: req.user!.id, name: req.user!.name };
  const result = await OrderService.refundOrderByAdmin(
    orderId,
    author,
    req.body,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: result.fullyRefunded
      ? "Order fully refunded"
      : `Refunded £${result.refund.amount.toFixed(2)} — £${result.remainingAmount.toFixed(2)} still refundable`,
    data: result,
  });
});

const getPaymentHistoryForAdmin = catchAsync(
  async (req: Request, res: Response) => {
    const result = await OrderService.getPaymentHistoryForAdmin(
      req.query as IQueryParams,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Payment history retrieved successfully!",
      data: result.data,
      meta: result.meta,
    });
  },
);

const getPaymentDetailForAdmin = catchAsync(
  async (req: Request, res: Response) => {
    const orderId = req.params.orderId as string;
    const result = await OrderService.getPaymentDetailForAdmin(orderId);

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Payment detail retrieved successfully!",
      data: result,
    });
  },
);

const addOrderNote = catchAsync(async (req: Request, res: Response) => {
  const orderId = req.params.orderId as string;
  const { body } = req.body as { body: string };
  const author = { id: req.user!.id, name: req.user!.name };
  const result = await OrderService.addOrderNoteByAdmin(orderId, author, body);

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Note added to order",
    data: result,
  });
});

export const OrderController = {
  getPaymentStatsForAdmin,
  getOrderStatsForAdmin,
  createOrder,
  handleWebhook,
  getUserOrders,
  getUserPaymentHistory,
  getPaymentDetailById,
  getOrderById,
  cancelOrder,
  getAllOrdersForAdmin,
  getOrderByIdForAdmin,
  updateOrderStatusByAdmin,
  updateOrderDetailsByAdmin,
  refundOrder,
  addOrderNote,
  getPaymentHistoryForAdmin,
  getPaymentDetailForAdmin,
};
