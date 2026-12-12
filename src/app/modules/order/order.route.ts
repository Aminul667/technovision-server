import express from "express";
import auth, { UserRole } from "../../middlewares/auth";
import { OrderController } from "./order.controller";
import validateRequest from "../../middlewares/validateRequest";
import { OrderValidation } from "./order.validation";
import { createRateLimiter } from "../../middlewares/rateLimiter";
import { InvoiceController } from "../Invoice/invoice.controller";

const router = express.Router();

// Webhook — raw body is handled in app.ts before express.json()
// No auth middleware — Stripe calls this directly
router.post("/webhook", OrderController.handleWebhook);

// Each call creates a Stripe payment intent — limit to stop scripted churn
// without touching real shoppers.
router.post(
  "/",
  auth(UserRole.USER),
  createRateLimiter(15 * 60 * 1000, 10, "Too many order attempts, please try again later."),
  validateRequest(OrderValidation.createOrderSchema),
  OrderController.createOrder,
);

router.get("/", auth(UserRole.USER), OrderController.getUserOrders);

// Must come BEFORE /:orderId so "payments" isn't matched as an orderId
router.get(
  "/payments",
  auth(UserRole.USER),
  OrderController.getUserPaymentHistory,
);

router.get(
  "/payments/:orderId",
  auth(UserRole.USER),
  OrderController.getPaymentDetailById,
);

// Invoice PDF for the customer's own paid order
router.get(
  "/payments/:orderId/invoice",
  auth(UserRole.USER),
  InvoiceController.getMyInvoice,
);

// Admin routes — must be registered BEFORE /:orderId so "admin" isn't matched as an ID
router.get(
  "/admin",
  auth(UserRole.ADMIN),
  OrderController.getAllOrdersForAdmin,
);

// Must come BEFORE /admin/:orderId so "payments" isn't matched as an orderId
router.get(
  "/admin/payments",
  auth(UserRole.ADMIN),
  OrderController.getPaymentHistoryForAdmin,
);

// Must come BEFORE /admin/payments/:orderId so "stats" isn't an orderId
router.get(
  "/admin/payments/stats",
  auth(UserRole.ADMIN),
  OrderController.getPaymentStatsForAdmin,
);

router.get(
  "/admin/payments/:orderId",
  auth(UserRole.ADMIN),
  OrderController.getPaymentDetailForAdmin,
);

// Invoice PDF for any paid order
router.get(
  "/admin/payments/:orderId/invoice",
  auth(UserRole.ADMIN),
  InvoiceController.getInvoiceForAdmin,
);

// Must come BEFORE /admin/:orderId so "stats" isn't matched as an orderId
router.get(
  "/admin/stats",
  auth(UserRole.ADMIN),
  OrderController.getOrderStatsForAdmin,
);

router.get(
  "/admin/:orderId",
  auth(UserRole.ADMIN),
  OrderController.getOrderByIdForAdmin,
);

router.patch(
  "/admin/:orderId/status",
  auth(UserRole.ADMIN),
  validateRequest(OrderValidation.updateOrderStatusSchema),
  OrderController.updateOrderStatusByAdmin,
);

// Note to the customer + device serials. One PATCH covers the first save and
// later edits (they're fields on the order, not a separate resource).
router.patch(
  "/admin/:orderId/details",
  auth(UserRole.ADMIN),
  validateRequest(OrderValidation.updateOrderDetailsSchema),
  OrderController.updateOrderDetailsByAdmin,
);

router.post(
  "/admin/:orderId/notes",
  auth(UserRole.ADMIN),
  validateRequest(OrderValidation.addOrderNoteSchema),
  OrderController.addOrderNote,
);

// Full or partial refund — records an OrderRefund row and issues the money
// movement via Stripe. See OrderService.refundOrderByAdmin.
router.post(
  "/admin/:orderId/refund",
  auth(UserRole.ADMIN),
  validateRequest(OrderValidation.refundOrderSchema),
  OrderController.refundOrder,
);

router.get("/:orderId", auth(UserRole.USER), OrderController.getOrderById);

router.patch(
  "/:orderId/cancel",
  auth(UserRole.USER),
  OrderController.cancelOrder,
);

export const OrderRoutes = router;