import { Request, Response } from "express";
import httpStatus from "http-status";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import config from "../../../config";
import { OrderService } from "../Order/order.service";
import { OfferService } from "../Offer/offer.service";
import { MediaService } from "../Media/media.service";
import { RagIndexing } from "../Rag/rag.indexing";
import { CartService } from "../Cart/cart.service";
import { isOpenAIConfigured } from "../../../lib/openai";

// Single daily Vercel Cron target (see vercel.json). Runs all daily
// maintenance tasks in one invocation so only one cron slot is used.
// No session auth: Vercel attaches the project's CRON_SECRET as a bearer
// token, and the route refuses everything else (including the case where
// the secret isn't configured at all).
//
// Tasks run via allSettled — one task failing can never skip the others.
// Any failure still returns 500 so the run shows as failed in Vercel's
// cron dashboard; every task is idempotent, so re-runs are safe.
const runDailyTasks = catchAsync(async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!config.cron_secret || authHeader !== `Bearer ${config.cron_secret}`) {
    sendResponse(res, {
      statusCode: httpStatus.UNAUTHORIZED,
      success: false,
      message: "Unauthorized",
      data: null,
    });
    return;
  }

  const [
    autoComplete,
    offerRecalc,
    pendingCleanup,
    mediaCleanup,
    ragReindex,
    guestCartCleanup,
  ] = await Promise.allSettled([
      OrderService.autoCompleteShippedOrders(),
      OfferService.recalculateOfferedProductDiscounts(),
      OrderService.deleteStalePendingOrders(),
      MediaService.deleteOrphanedUploads(),
      // Catches up anything a per-save re-index missed (OpenAI outage,
      // brand/category renames). Only changed products are re-embedded.
      isOpenAIConfigured()
        ? RagIndexing.reindexAllProducts()
        : Promise.resolve({ skipped: "OPENAI_API_KEY not set" }),
      // Abandoned guest carts (no activity for 30 days)
      CartService.deleteStaleGuestCarts(),
    ]);

  const taskResult = (result: PromiseSettledResult<unknown>, name: string) => {
    if (result.status === "fulfilled") {
      return { ok: true, ...(result.value as Record<string, unknown>) };
    }
    console.error(`[cron/daily] task "${name}" failed:`, result.reason);
    return {
      ok: false,
      error:
        result.reason instanceof Error
          ? result.reason.message
          : String(result.reason),
    };
  };

  const results = {
    autoCompleteShippedOrders: taskResult(
      autoComplete,
      "autoCompleteShippedOrders",
    ),
    recalculateOfferedProductDiscounts: taskResult(
      offerRecalc,
      "recalculateOfferedProductDiscounts",
    ),
    deleteStalePendingOrders: taskResult(
      pendingCleanup,
      "deleteStalePendingOrders",
    ),
    deleteOrphanedUploads: taskResult(mediaCleanup, "deleteOrphanedUploads"),
    reindexAssistantProducts: taskResult(
      ragReindex,
      "reindexAssistantProducts",
    ),
    deleteStaleGuestCarts: taskResult(
      guestCartCleanup,
      "deleteStaleGuestCarts",
    ),
  };

  const failedCount = Object.values(results).filter((r) => !r.ok).length;

  sendResponse(res, {
    statusCode: failedCount
      ? httpStatus.INTERNAL_SERVER_ERROR
      : httpStatus.OK,
    success: failedCount === 0,
    message: failedCount
      ? `${failedCount} daily task(s) failed`
      : "All daily tasks completed successfully",
    data: results,
  });
});

export const CronController = {
  runDailyTasks,
};