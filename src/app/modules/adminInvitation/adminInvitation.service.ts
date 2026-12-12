import crypto from "crypto";
import httpStatus from "http-status";
import config from "../../config/env";
import { auth } from "../../lib/auth";
import { prisma } from "../../lib/prisma";
import AppError from "../../errorHelper/AppError";
import { UserRole } from "../../middleware/auth";
import { sendEmail } from "../../utils/email";
import {
  INVITATION_TTL_HOURS,
  InvitationStatus,
} from "./adminInvitation.constants";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const generateToken = () => crypto.randomBytes(32).toString("base64url");

const hashToken = (token: string) =>
  crypto.createHash("sha256").update(token).digest("hex");

const newExpiry = () =>
  new Date(Date.now() + INVITATION_TTL_HOURS * 60 * 60 * 1000);

type InvitationRow = {
  acceptedAt: Date | null;
  revokedAt: Date | null;
  expiresAt: Date;
};

const getStatus = (inv: InvitationRow): InvitationStatus => {
  if (inv.acceptedAt) return "ACCEPTED";
  if (inv.revokedAt) return "REVOKED";
  if (inv.expiresAt.getTime() <= Date.now()) return "EXPIRED";
  return "PENDING";
};

// Never expose tokenHash to the client.
const invitationSelect = {
  id: true,
  email: true,
  name: true,
  expiresAt: true,
  acceptedAt: true,
  revokedAt: true,
  createdAt: true,
  invitedBy: { select: { id: true, name: true, email: true } },
} as const;

const sendInvitationEmail = async (
  email: string,
  name: string | null,
  inviterName: string,
  token: string,
) => {
  const inviteUrl = `${config.app_urls[0]}/accept-invite?token=${token}`;
  await sendEmail({
    to: email,
    subject: `You're invited to join ${config.app_name} as an admin`,
    templateName: "admin-invitation",
    templateData: {
      appName: config.app_name,
      inviteeName: name,
      inviterName,
      inviteUrl,
      expiresInHours: INVITATION_TTL_HOURS,
    },
  });
};

const assertNoAccount = async (email: string) => {
  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });
  if (existing) {
    throw new AppError(
      httpStatus.CONFLICT,
      "This email already has an account. Admin invitations must use an email that isn't registered yet.",
    );
  }
};

// ---------------------------------------------------------------------------
// Super admin actions
// ---------------------------------------------------------------------------

const createInvitation = async (
  actor: { id: string; name: string },
  payload: { email: string; name?: string },
) => {
  const email = payload.email.trim().toLowerCase();
  const name = payload.name?.trim() || null;

  await assertNoAccount(email);

  const pending = await prisma.adminInvitation.findFirst({
    where: {
      email,
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: { id: true },
  });
  if (pending) {
    throw new AppError(
      httpStatus.CONFLICT,
      "There's already a pending invitation for this email. Resend it instead.",
    );
  }

  const token = generateToken();
  const invitation = await prisma.adminInvitation.create({
    data: {
      email,
      name,
      tokenHash: hashToken(token),
      invitedById: actor.id,
      expiresAt: newExpiry(),
    },
    select: invitationSelect,
  });

  try {
    await sendInvitationEmail(email, name, actor.name, token);
  } catch (err) {
    // Don't leave an invitation behind that nobody received.
    await prisma.adminInvitation.delete({ where: { id: invitation.id } });
    throw new AppError(
      httpStatus.BAD_GATEWAY,
      "Couldn't send the invitation email. Please try again.",
    );
  }

  return { ...invitation, status: getStatus(invitation) };
};

const getInvitations = async () => {
  const invitations = await prisma.adminInvitation.findMany({
    orderBy: { createdAt: "desc" },
    select: invitationSelect,
  });
  return invitations.map((inv) => ({ ...inv, status: getStatus(inv) }));
};

// Issues a fresh link (the old one stops working) and a new expiry.
const resendInvitation = async (
  actor: { id: string; name: string },
  invitationId: string,
) => {
  const invitation = await prisma.adminInvitation.findUnique({
    where: { id: invitationId },
    select: { ...invitationSelect },
  });
  if (!invitation) {
    throw new AppError(httpStatus.NOT_FOUND, "Invitation not found");
  }
  if (invitation.acceptedAt) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "This invitation has already been accepted.",
    );
  }
  if (invitation.revokedAt) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "This invitation was revoked. Send a new invitation instead.",
    );
  }

  await assertNoAccount(invitation.email);

  const token = generateToken();
  const updated = await prisma.adminInvitation.update({
    where: { id: invitationId },
    data: { tokenHash: hashToken(token), expiresAt: newExpiry() },
    select: invitationSelect,
  });

  try {
    await sendInvitationEmail(updated.email, updated.name, actor.name, token);
  } catch {
    throw new AppError(
      httpStatus.BAD_GATEWAY,
      "Couldn't send the invitation email. Please try again.",
    );
  }

  return { ...updated, status: getStatus(updated) };
};

const revokeInvitation = async (invitationId: string) => {
  const invitation = await prisma.adminInvitation.findUnique({
    where: { id: invitationId },
    select: { acceptedAt: true, revokedAt: true },
  });
  if (!invitation) {
    throw new AppError(httpStatus.NOT_FOUND, "Invitation not found");
  }
  if (invitation.acceptedAt) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "This invitation has already been accepted. Ban or suspend the admin instead.",
    );
  }
  if (invitation.revokedAt) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invitation already revoked.");
  }

  const updated = await prisma.adminInvitation.update({
    where: { id: invitationId },
    data: { revokedAt: new Date() },
    select: invitationSelect,
  });
  return { ...updated, status: getStatus(updated) };
};

// ---------------------------------------------------------------------------
// Public (invitee) actions
// ---------------------------------------------------------------------------

const INVALID_LINK =
  "This invitation link is invalid. Ask the super admin to send a new one.";

const findUsableInvitation = async (token: string) => {
  const invitation = await prisma.adminInvitation.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      id: true,
      email: true,
      name: true,
      acceptedAt: true,
      revokedAt: true,
      expiresAt: true,
    },
  });
  if (!invitation) throw new AppError(httpStatus.BAD_REQUEST, INVALID_LINK);

  switch (getStatus(invitation)) {
    case "ACCEPTED":
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "This invitation has already been used. Please log in.",
      );
    case "REVOKED":
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "This invitation has been cancelled.",
      );
    case "EXPIRED":
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "This invitation has expired. Ask the super admin to resend it.",
      );
  }
  return invitation;
};

// Lets the accept page show the email (read-only) before the form is filled.
const verifyInvitation = async (token: string) => {
  const invitation = await findUsableInvitation(token);
  return { email: invitation.email, name: invitation.name };
};

const acceptInvitation = async (payload: {
  token: string;
  name: string;
  password: string;
}) => {
  const invitation = await findUsableInvitation(payload.token);
  await assertNoAccount(invitation.email);

  // Claim the invitation first so the same link can't be used twice, even by
  // two requests racing each other.
  const claimed = await prisma.adminInvitation.updateMany({
    where: { id: invitation.id, acceptedAt: null, revokedAt: null },
    data: { acceptedAt: new Date() },
  });
  if (claimed.count !== 1) {
    throw new AppError(httpStatus.BAD_REQUEST, INVALID_LINK);
  }

  let createdUserId: string | null = null;
  try {
    // Same approach as the seed script: create the user and password login
    // directly. The email is already proven (they clicked a link sent to it),
    // so the account starts verified and no verification email is sent.
    const ctx = await auth.$context;
    const hash = await ctx.password.hash(payload.password);
    const user = await ctx.internalAdapter.createUser({
      name: payload.name.trim(),
      email: invitation.email,
      emailVerified: true,
    }, { method: "email-password" });
    createdUserId = user.id;
    await ctx.internalAdapter.linkAccount({
      userId: user.id,
      providerId: "credential",
      accountId: user.id,
      password: hash,
    });
    // `role` isn't client-settable (input: false), so set it here. The role
    // always comes from the invitation, never from the request.
    await prisma.user.update({
      where: { id: user.id },
      data: { role: UserRole.ADMIN },
    });

    return { email: invitation.email };
  } catch (err) {
    // Undo a half-created account (it would block a retry), then release the
    // invitation so the same link can be used again.
    if (createdUserId) {
      await prisma.user
        .delete({ where: { id: createdUserId } })
        .catch((e) => console.error("Failed to clean up invited user:", e));
    }
    await prisma.adminInvitation.update({
      where: { id: invitation.id },
      data: { acceptedAt: null },
    });
    throw err;
  }
};

export const AdminInvitationService = {
  createInvitation,
  getInvitations,
  resendInvitation,
  revokeInvitation,
  verifyInvitation,
  acceptInvitation,
};
