// How long an invitation link stays valid.
export const INVITATION_TTL_HOURS = 72;

// Matches better-auth's default password rules for email/password accounts.
export const ADMIN_PASSWORD_MIN_LENGTH = 8;
export const ADMIN_PASSWORD_MAX_LENGTH = 128;

export type InvitationStatus = "PENDING" | "ACCEPTED" | "REVOKED" | "EXPIRED";
