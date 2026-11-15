import express from "express";
import auth, { UserRole } from "../../middlewares/auth";
import validateRequest from "../../middlewares/validateRequest";
import { MediaController } from "./media.controller";
import { MediaValidation } from "./media.validation";

const router = express.Router();

router.get("/", auth(UserRole.ADMIN), MediaController.getAllMedia);

// Direct-to-R2 upload flow:
//   1. POST /media/upload-urls  -> presigned PUT URLs
//   2. browser PUTs each file to R2
//   3. POST /media               -> verify objects exist, save rows
router.post(
  "/upload-urls",
  auth(UserRole.ADMIN),
  validateRequest(MediaValidation.createUploadUrlsValidationSchema),
  MediaController.createUploadUrls,
);

router.post(
  "/",
  auth(UserRole.ADMIN),
  validateRequest(MediaValidation.confirmUploadsValidationSchema),
  MediaController.confirmUploads,
);

router.delete(
  "/:mediaId",
  auth(UserRole.ADMIN),
  MediaController.deleteMediaById,
);

export const MediaRoutes = router;
