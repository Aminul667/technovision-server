import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { prisma } from "./prisma";
import config from "../config";
import { sendEmail } from "../app/utils/email";

// Password-reset tokens are valid for one hour.
const RESET_PASSWORD_TOKEN_TTL_SECONDS = 60 * 60;

// Email-verification links are valid for 24 hours — people often sign up and
// open the email later. An expired link can be re-sent from the login page.
const VERIFICATION_TOKEN_TTL_SECONDS = 24 * 60 * 60;

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: "postgresql", // or "mysql", "postgresql", ...etc
  }),
  trustedOrigins: config.app_urls,
  // Strict limits on the credential endpoints — the express global limiter
  // (100/min) is far too generous for password guessing. Windows are in
  // seconds; paths are relative to /api/auth. Counters are in-memory, same
  // per-instance caveat as the express limiters.
  rateLimit: {
    enabled: config.env === "production",
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 3 },
      // Sends a real email per request — keep it tight.
      "/request-password-reset": { window: 15 * 60, max: 3 },
      "/send-verification-email": { window: 15 * 60, max: 3 },
    },
  },
  user: {
    additionalFields: {
      // input: false — role/status must never be client-settable. Without it,
      // anyone could sign up with `"role": "ADMIN"` in the request body.
      // Privilege changes go through the admin endpoints (or the seed script).
      role: {
        type: "string",
        defaultValue: "USER",
        required: false,
        input: false,
      },
      phone: {
        type: "string",
        required: false,
      },
      status: {
        type: "string",
        defaultValue: "ACTIVE",
        required: false,
        input: false,
      },
    },
  },
  emailAndPassword: {
    enabled: true,
    autoSignIn: false,
    // Email/password users must verify before they can sign in (sign-in
    // returns 403 EMAIL_NOT_VERIFIED and re-sends the link).
    requireEmailVerification: true,
    resetPasswordTokenExpiresIn: RESET_PASSWORD_TOKEN_TTL_SECONDS,
    // Invalidate all existing sessions after a reset, in case the account was
    // compromised and the attacker still holds a valid session token.
    revokeSessionsOnPasswordReset: true,
    // Triggered by POST /api/auth/request-password-reset. better-auth stores a
    // reset token and calls this with the token; we email a link to our own
    // frontend reset page (not better-auth's default callback URL).
    sendResetPassword: async ({ user, token }) => {
      const resetUrl = `${config.app_urls[0]}/reset-password?token=${token}`;
      await sendEmail({
        to: user.email,
        subject: "Reset your password",
        templateName: "reset-password",
        templateData: {
          appName: config.app_name,
          userName: user.name,
          resetUrl,
          expiresInMinutes: RESET_PASSWORD_TOKEN_TTL_SECONDS / 60,
        },
      });
    },
    // Runs after a successful reset. Send a confirmation so the account owner
    // is alerted if the reset wasn't them. Never throw here — the reset has
    // already succeeded, so a failed notification must not surface as an error.
    onPasswordReset: async ({ user }) => {
      try {
        await sendEmail({
          to: user.email,
          subject: "Your password was changed",
          templateName: "password-changed",
          templateData: {
            appName: config.app_name,
            userName: user.name,
            userEmail: user.email,
          },
        });
      } catch (err) {
        console.error("Failed to send password-changed email:", err);
      }
    },
  },
  emailVerification: {
    // Email/password sign-ups get a verification email straight away, and an
    // unverified user who tries to sign in is sent a fresh link (the sign-in
    // itself is rejected with 403 EMAIL_NOT_VERIFIED — see
    // emailAndPassword.requireEmailVerification). Google sign-ins are already
    // verified by Google, so they skip this.
    sendOnSignUp: true,
    sendOnSignIn: true,
    // Clicking the link signs the user in, so they land on the site ready to
    // shop rather than having to log in again.
    autoSignInAfterVerification: true,
    expiresIn: VERIFICATION_TOKEN_TTL_SECONDS,
    // The link goes to our own frontend page, which confirms the token via
    // /api/auth/verify-email (proxied through Next.js), so the session cookie
    // is set on the frontend's domain.
    sendVerificationEmail: async ({ user, token }) => {
      const verificationUrl = `${config.app_urls[0]}/verify-email?token=${token}`;
      try {
        await sendEmail({
          to: user.email,
          subject: `Verify your email for ${config.app_name}`,
          templateName: "verify-email",
          templateData: {
            appName: config.app_name,
            userName: user.name,
            verificationUrl,
            expiresInHours: VERIFICATION_TOKEN_TTL_SECONDS / 3600,
          },
        });
      } catch (err) {
        // Don't fail the sign-up/sign-in request over a mail hiccup: the
        // account still exists, and the user can request another link from
        // the login page (or simply try signing in again).
        console.error("Failed to send verification email:", err);
      }
    },
  },

  databaseHooks: {
    account: {
      create: {
        // Pre-account-takeover guard. When a social login (e.g. Google) is
        // linked to an existing user whose email was NEVER verified, Better
        // Auth marks the user verified — but the password set at sign-up was
        // never proven to belong to the mailbox owner. Someone could have
        // registered the victim's email with their own password and waited
        // for the victim to "Sign in with Google". So the unverified password
        // is discarded; the real owner can set one later via Forgot password.
        before: async (account) => {
          if (account.providerId === "credential") return;

          const user = await prisma.user.findUnique({
            where: { id: account.userId },
            select: { emailVerified: true },
          });
          if (!user || user.emailVerified) return;

          const { count } = await prisma.account.deleteMany({
            where: { userId: account.userId, providerId: "credential" },
          });
          if (count > 0) {
            // Belt and braces: drop any sessions tied to the old credentials.
            await prisma.session.deleteMany({
              where: { userId: account.userId },
            });
            console.warn(
              `Removed unverified password for user ${account.userId} on ${account.providerId} link`,
            );
          }
        },
      },
    },
  },

  socialProviders: {
    google: {
      prompt: "select_account consent",
      accessType: "offline",
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
    },
  },
});

// npx @better-auth/cli migrate
