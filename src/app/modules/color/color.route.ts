import express from "express";
import { ColorController } from "./color.controller";
import validateRequest from "../../middlewares/validateRequest";
import { ColorValidation } from "./color.validation";
import auth, { UserRole } from "../../middlewares/auth";

const router = express.Router();

router.get("/", auth(UserRole.ADMIN), ColorController.getAllColors);
router.get("/:colorId", auth(UserRole.ADMIN), ColorController.getColorById);

router.post(
  "/",
  auth(UserRole.ADMIN),
  validateRequest(ColorValidation.colorValidationSchema),
  ColorController.addColor
);

router.put(
  "/:colorId",
  auth(UserRole.ADMIN),
  validateRequest(ColorValidation.updateColorValidationSchema),
  ColorController.updateColorById
);

router.delete(
  "/:colorId",
  auth(UserRole.ADMIN),
  ColorController.deleteColorById
);

export const ColorRoutes = router;
