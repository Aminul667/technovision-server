# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Security — do not access secrets

- **NEVER read, open, print, or `cat` the `.env` file** (or any `.env.*` except `.env.example`). It contains live secrets (database URL, Better Auth secret, Stripe keys, R2 keys, OpenAI key, SMTP password).
- This is enforced by a `permissions.deny` rule in `.claude/settings.json`; treat it as a hard boundary, not a suggestion.
- When you need to know which environment variables exist, read `.env.example` or [src/app/config/env.ts](src/app/config/env.ts) instead.
- Never echo secret values into terminal output, commits, or generated files.

## Project overview

TypeScript REST API server (`technovision-server`) for the Techno Vision storefront: Express 5, Prisma 7 (PostgreSQL + pgvector), Better Auth, Stripe, Cloudflare R2, OpenAI (shopping assistant). The frontend lives in the sibling `technovision-client` folder.

- **Module system:** `"type": "commonjs"` in package.json, but source is written as ES modules and bundled to ESM by tsup. Deployed on Vercel as one serverless function (`api/index.mjs`).
- **Package manager:** pnpm.

## Commands

| Task | Command |
| --- | --- |
| Dev server (watch) | `pnpm dev` |
| Build (prisma generate + tsup → `api/`) | `pnpm build` |
| Type-check (no emit) | `npx tsc --noEmit` |
| Forward Stripe webhooks locally | `pnpm stripe:listen` |
| Seed everything / one table | `pnpm seed`, `pnpm seed:brands`, … |
| Create the super admin | `pnpm seed:super-admin` |
| Re-index products for the assistant | `pnpm assistant:reindex` |

There is no test suite. Run `npx tsc --noEmit` to verify changes compile before considering work done.

## Architecture

- **Entry:** [src/server.ts](src/server.ts) starts the HTTP server locally; [src/index.ts](src/index.ts) exports the app for Vercel; [src/app.ts](src/app.ts) builds the Express app (CORS, rate limiting, Better Auth handler, JSON parser, routes, error handling).
- **Config:** [src/app/config/env.ts](src/app/config/env.ts) loads `.env`, fails at startup if a required variable is missing, and default-exports the `config` object. Read env vars through `config`, never `process.env` directly. Add new vars there and in `.env.example`.
- **Auth:** [src/app/lib/auth.ts](src/app/lib/auth.ts) configures Better Auth. Mounted at `/api/auth` in `app.ts` **before** `express.json()` — keep that ordering. Route protection is `auth(UserRole.ADMIN)` etc. from [src/app/middleware/auth.ts](src/app/middleware/auth.ts).
- **Database:** Prisma with a split schema under `prisma/schema/`. The client is generated to `generated/prisma` at the repo root (git-ignored) — never edit it. The shared client is [src/app/lib/prisma.ts](src/app/lib/prisma.ts).
- **Modules:** [src/app/modules/](src/app/modules/)`<name>/` — lowercase (camelCase) folder, files named `<name>.route.ts`, `.controller.ts`, `.service.ts`, `.validation.ts`, `.interface.ts`, `.constants.ts`, `.utils.ts`. Only create the files a module needs; extra feature files (`rag.search.ts`, `invoice.pdf.tsx`) follow the same `<name>.<purpose>.ts` pattern. Register routes in [src/app/routes/index.ts](src/app/routes/index.ts) (mounted under `/api/v1`).
- **Error handling:** throw `AppError(statusCode, message)` from [src/app/errorHelper/AppError.ts](src/app/errorHelper/AppError.ts). Everything funnels through [globalErrorHandler](src/app/middleware/globalErrorHandler.ts), which delegates to the per-family translators in `src/app/errorHelper/` (Zod, Prisma). The client relies on the response shape `{ success, message, errorMessages?, error? }` — do not change it without updating `technovision-client`.
- **Responses:** use `sendResponse` from [src/app/shared/sendResponse.ts](src/app/shared/sendResponse.ts); wrap async handlers in `catchAsync`.
- **Email / PDF assets:** EJS templates and images live in `src/app/templates/` and are read from disk at runtime via `process.cwd()`; `vercel.json` ships that folder with the function. Moving it means updating `vercel.json`, `utils/email.ts`, `invoice.pdf.tsx` and `app.ts` together.

## Conventions

- Use `http-status` constants instead of magic numbers for status codes.
- Validate request input with Zod schemas via the `validateRequest` / `validateQuery` middleware.
- Keep pure, reusable helpers in `src/app/utils/`; third-party clients in `src/app/lib/`.
- The Stripe webhook (`/api/v1/order/webhook`) needs the raw body and is exempt from the global rate limiter — see the comments in `app.ts` before touching middleware order.
