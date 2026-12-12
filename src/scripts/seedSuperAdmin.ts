import { prisma } from "../app/lib/prisma";
import { auth } from "../app/lib/auth";
import { UserRole } from "../app/middleware/auth";
import config from "../app/config/env";
import { isRunDirectly, runScript } from "./runScript";

// Creates the super admin account. Run with: pnpm seed:super-admin
//
// This is the ONLY way to get a SUPER_ADMIN — the API never assigns that role.
// Further admins are promoted from the dashboard by the super admin.
//
// Uses better-auth's internals directly (no HTTP, the server needn't be
// running) so the account is created already verified, without sending a
// verification email.
//
// Required env vars: ADMIN_EMAIL, ADMIN_PASS
// Optional: ADMIN_NAME (defaults to "Super Admin")
export async function seedSuperAdmin() {
  const email = config.admin.email?.trim().toLowerCase();
  const password = config.admin.password;
  const name = config.admin.name || "Super Admin";

  if (!email || !password) {
    throw new Error("ADMIN_EMAIL and ADMIN_PASS must be set in the environment");
  }
  if (password.length < 12) {
    throw new Error(
      "ADMIN_PASS must be at least 12 characters — this is the most privileged account",
    );
  }

  console.log("***** Super admin seeding started");

  const existingUser = await prisma.user.findUnique({
    where: { email },
    select: { id: true, role: true },
  });

  if (existingUser) {
    if (existingUser.role === UserRole.SUPER_ADMIN) {
      console.log(`${email} is already a super admin — nothing to do`);
      return;
    }
    // The account named in .env exists (e.g. an earlier admin): promote it.
    // Its password is never changed here.
    await prisma.user.update({
      where: { id: existingUser.id },
      data: { role: UserRole.SUPER_ADMIN, emailVerified: true },
    });
    console.log(
      `**** Existing account ${email} promoted from ${existingUser.role ?? "USER"} to SUPER_ADMIN`,
    );
    return;
  }

  const ctx = await auth.$context;
  const hash = await ctx.password.hash(password);

  const user = await ctx.internalAdapter.createUser({
    name,
    email,
    emailVerified: true,
  }, { method: "email-password" });
  await ctx.internalAdapter.linkAccount({
    userId: user.id,
    providerId: "credential",
    accountId: user.id,
    password: hash,
  });
  console.log("**** Account created");

  // Set via Prisma because `role` is not client-settable (input: false).
  await prisma.user.update({
    where: { id: user.id },
    data: { role: UserRole.SUPER_ADMIN },
  });
  console.log("**** Role set to SUPER_ADMIN");

  console.log("******* SUCCESS *******");
}

if (isRunDirectly(import.meta.url)) void runScript(seedSuperAdmin);
