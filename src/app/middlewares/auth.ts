import { NextFunction, Request, Response } from "express";
import { auth as betterAuth } from "../../lib/auth";

export enum UserRole {
  USER = "USER",
  ADMIN = "ADMIN",
  // Everything an ADMIN can do, plus inviting admins and banning/suspending
  // them. Only created via `pnpm seed:super-admin`; never assigned via the API.
  SUPER_ADMIN = "SUPER_ADMIN",
}

/**
 * Whether `role` satisfies a route that allows `allowed`. A SUPER_ADMIN passes
 * every ADMIN check, so the existing auth(UserRole.ADMIN) routes need no
 * changes. Routes that should be super-admin only use auth(UserRole.SUPER_ADMIN).
 */
const roleSatisfies = (role: string, allowed: UserRole[]) =>
  allowed.includes(role as UserRole) ||
  (role === UserRole.SUPER_ADMIN && allowed.includes(UserRole.ADMIN));

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        name: string;
        role: string;
        status: string;
        emailVerified: boolean;
      };
    }
  }
}

const authenticate = (roles: UserRole[], { optional }: { optional: boolean }) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      // get user session
      const session = await betterAuth.api.getSession({
        headers: req.headers as any,
      });

      // Optional routes serve guests too: carry on with req.user unset.
      if (!session && optional) {
        return next();
      }

      if (!session) {
        return res.status(401).json({
          success: false,
          message: "You are not authorized!",
        });
      }

      // Unverified accounts can't use protected APIs. Sign-in already refuses
      // them (requireEmailVerification in lib/auth.ts), but a session created
      // before verification was switched on would otherwise still get through.
      // Google sign-ins arrive verified, so they pass.
      if (!session.user.emailVerified) {
        return res.status(403).json({
          success: false,
          code: "EMAIL_NOT_VERIFIED",
          message: "Email verification required. Please verify your email.",
        });
      }

      const accountStatus = (session.user.status as string) ?? "ACTIVE";
      // Coalesce role the same way as status: the column is nullable, and a
      // null role must not silently bypass (or slip past) the role check below.
      const accountRole = (session.user.role as string) ?? UserRole.USER;

      // Reject suspended/banned accounts before downstream handlers run.
      // Admins enforce this via the user-management endpoints; sessions are
      // also deleted on ban, but stale tokens could otherwise still hit us.
      if (accountStatus !== "ACTIVE") {
        return res.status(403).json({
          success: false,
          message:
            accountStatus === "BANNED"
              ? "Your account has been banned."
              : "Your account is suspended. Please contact support.",
        });
      }

      req.user = {
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
        role: accountRole,
        status: accountStatus,
        emailVerified: session.user.emailVerified,
      };

      if (roles.length && !roleSatisfies(req.user.role, roles)) {
        return res.status(403).json({
          success: false,
          message:
            "Forbidden! You don't have permission to access this resources!",
        });
      }

      next();
    } catch (err) {
      next(err);
    }
  };
};

/** Requires a logged-in user with one of `roles`. */
const auth = (...roles: UserRole[]) => authenticate(roles, { optional: false });

/**
 * Lets guests through with req.user unset. A logged-in user is checked exactly
 * like auth() — unverified, suspended or wrong-role sessions are still
 * rejected — so a session is never silently downgraded to a guest.
 */
export const optionalAuth = (...roles: UserRole[]) =>
  authenticate(roles, { optional: true });

export default auth;
