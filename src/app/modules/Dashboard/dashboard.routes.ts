import express from "express";
import auth, { UserRole } from "../../middlewares/auth";
import { DashboardController } from "./dashboard.controller";

const router = express.Router();

router.get("/overview", auth(UserRole.ADMIN), DashboardController.getOverview);

router.get("/me", auth(UserRole.USER), DashboardController.getMyOverview);

export const DashboardRoutes = router;