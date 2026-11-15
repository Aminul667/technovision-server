import express from "express";
import { CronController } from "./cron.controller";

const router = express.Router();

// Daily Vercel Cron target (see vercel.json). GET because Vercel Cron only
// issues GET requests. Guarded by a CRON_SECRET bearer check in the
// controller, not session auth.
router.get("/daily", CronController.runDailyTasks);

export const CronRoutes = router;