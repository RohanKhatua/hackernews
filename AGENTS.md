# Repository instructions

## Verification

- Use Bun (`bun install`, `bun run ...`); the root `postinstall` runs `prisma generate`.
- Run `bun run lint` and `bunx tsc --noEmit` for focused verification. `bun run build` is the production build, but `next.config.mjs` currently ignores ESLint and TypeScript errors during builds, so do not treat a passing build as type/lint verification.
- There is no test script or configured test suite.

## Structure and runtime

- This is a single Next.js App Router application: pages/UI are under `app/` and `components/`; server-side HN fetching and business logic live in `lib/`; API handlers are `app/api/**/route.ts`.
- `lib/hn.ts` fetches and caches official Hacker News API data with a 5-minute revalidation window. `middleware.ts` creates the anonymous reader cookie and must keep forwarding it to downstream handlers.
- PostgreSQL access is through the singleton Prisma client in `lib/db.ts`. The schema is `prisma/schema.prisma` and CLI configuration (schema path, `DATABASE_URL`) lives in `prisma.config.ts`. Apply database changes with Prisma migrations and regenerate the client after schema changes (`bunx prisma migrate dev`, `bunx prisma generate`). Prisma 7 generates two clients into `app/generated/` (gitignored via `postinstall`): the app uses the `runtime = "cloudflare"` client (static Wasm query compiler for Workers), while scripts use the Node client (`app/generated/prisma-node`). Do not edit generated Prisma output under `app/generated/` by hand.
- Next.js runs on Turbopack (`next dev --turbopack`, `next build --turbopack`). This is required for Prisma 7 on Workers: the Workerd client imports its Wasm query compiler with `?module`, which OpenNext patches for the Worker bundle but webpack cannot handle.
- `react-emails/` is a separate Bun package for React Email templates (`bun run dev` from that directory); it has its own manifest and lockfile.

## Configuration and operations

- Copy `.env.example` to `.env` for local setup. Database/auth/email integrations require `DATABASE_URL`, `NEXTAUTH_SECRET`, `RESEND_API_KEY`, `FROM_EMAIL`, and `NEXT_PUBLIC_APP_URL`; cron/API/webhook authentication uses `CRON_SECRET`, `NEWSLETTER_API_KEY`, `UNSUBSCRIBE_SECRET`, and `RESEND_WEBHOOK_SECRET`.
- The first admin is created once through `/setup` (`/api/admin/setup` rejects setup after an admin exists). Admin and newsletter routes rely on NextAuth and the shared Prisma database.
- The Cloudflare cron worker (`cloudflare/worker.js`) invokes `/api/cron/ingest` every 3 hours (to keep the Free Neon database asleep most of the day) plus `/api/send-newsletter` daily and `/api/send-recommended` weekly; preserve their authorization checks when changing these routes. Email delivery is abstracted in `lib/email/provider.ts` and currently defaults to Resend.

## Change constraints

- Keep shadcn components under `components/ui/` and use the aliases configured in `components.json` (`@/components`, `@/lib`, `@/hooks`).
- Always raise a pull request for changes: create a descriptive branch, commit only the files you changed, push the branch, and open a PR with `gh pr create` (include a summary and the verification you ran). Never push directly to `main`.
- Every pull request must include screenshots in its description. For visual changes, include before-and-after screenshots at the same viewport size.
- Never commit secrets or local/generated artifacts: `.env`, `.dev.vars`, `.next/`, `.open-next/`, `.wrangler/`, or local dashboards such as `metrics-dashboard.html`.
