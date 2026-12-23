# Cloudflare cron worker

Schedules the app's cron jobs with a Cloudflare Worker Cron Trigger.

## One-time setup

```bash
# From the repo root. `bunx` downloads wrangler on demand.
cd cloudflare
bunx wrangler login
bunx wrangler secret put APP_URL      # e.g. https://your-app.example.com
bunx wrangler secret put CRON_SECRET  # same value as the app's CRON_SECRET
```

`CRON_SECRET` must match the environment variable used by the Next.js app
(`.env` locally, the deployment's env in production). The ingest route accepts
`Authorization: Bearer $CRON_SECRET`.

## Deploy / update

```bash
bun run worker:deploy      # bunx wrangler deploy --config cloudflare/wrangler.toml
```

## Test locally

```bash
bun run worker:dev
# in another shell:
curl -H "x-trigger-key: $CRON_SECRET" "http://localhost:8787/?cron=30 1-22/3 * * *"
```

You can also exercise the app endpoint directly without the worker:

```bash
curl -X POST -H "Authorization: Bearer $CRON_SECRET" \
  "http://localhost:3000/api/cron/ingest?source=hackernews&category=top&limit=10"
```

## Scheduling

Jobs are keyed by cron expression in `worker.js` (`JOBS`) and must also appear
in `wrangler.toml`'s `crons` array. The default schedule runs ingestion every
3 hours (01:30, 04:30, ... 22:30 UTC), the newsletter daily at 01:30 UTC, and the recommended digest
weekly (Mondays 02:30 UTC). Keep both files in sync when adding or moving a job.
Cloudflare numbers weekdays `1 = Sunday` through `7 = Saturday`, so use `MON`
(or `2`) for Monday.

Ingestion is chunked: the worker asks `GET /api/cron/ingest?plan=1` for the
list of `{sourceId, category}` pairs, then calls `POST
/api/cron/ingest?source=...&category=...` once per pair, sequentially. This
keeps each invocation's subrequest count and runtime inside the Workers limits
(HN alone fetches ~30 items plus excerpts, which used to blow the budget in a
single invocation). Add a new source to `lib/sources/registry.ts` and it is
picked up automatically; no worker change needed.
