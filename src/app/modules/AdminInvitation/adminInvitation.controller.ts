import { Request, Response } from "express";
import httpStatus from "http-status";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import ApiError from "../../error/ApiErrors";
import { AdminInvitationService } from "./adminInvitation.service";

const actorOf = (req: Request) => ({
  id: req.user!.id,
  name: req.user!.name,
});

const createInvitation = catchAsync(async (req: Request, res: Response) => {
  const result = await AdminInvitationService.createInvitation(
    actorOf(req),
    req.body,
  );

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: `Invitation sent to ${result.email}`,
    data: result,
  });
});

const getInvitations = catchAsync(async (_req: Request, res: Response) => {
  const result = await AdminInvitationService.getInvitations();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Invitations retrieved successfully",
    data: result,
  });
});

const resendInvitation = catchAsync(async (req: Request, res: Response) => {
  const result = await AdminInvitationService.resendInvitation(
    actorOf(req),
    req.params.id as string,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: `Invitation re-sent to ${result.email}`,
    data: result,
  });
});

const revokeInvitation = catchAsync(async (req: Request, res: Response) => {
  const result = await AdminInvitationService.revokeInvitation(
    req.params.id as string,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Invitation revoked",
    data: result,
  });
});

const verifyInvitation = catchAsync(async (req: Request, res: Response) => {
  const token = req.query.token;
  if (typeof token !== "string" || !token) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Invitation token is missing.");
  }
  const result = await AdminInvitationService.verifyInvitation(token);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Invitation is valid",
    data: result,
  });
});

const acceptInvitation = catchAsync(async (req: Request, res: Response) => {
  const result = await AdminInvitationService.acceptInvitation(req.body);

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Your admin account has been created. Please log in.",
    data: result,
  });
});

export const AdminInvitationController = {
  createInvitation,
  getInvitations,
  resendInvitation,
  revokeInvitation,
  verifyInvitation,
  acceptInvitation,
};
