/**
 * Cloudflare Worker cron scheduler for the Next.js app.
 *
 * Cloudflare triggers the app's authenticated cron endpoints on a schedule.
 * This keeps scheduling on Cloudflare and lets any deployment (Fly, a VPS)
 * share the same cron.
 *
 * Ingestion is split into one source+category chunk per invocation: the worker
 * asks the app for its ingest plan, then calls each chunk sequentially. That
 * keeps every Worker invocation's subrequest count and runtime small (the cron
 * used to fetch every source in a single invocation and blew the limit).
 *
 * Secrets (set with `wrangler secret put`, never committed):
 *   APP_URL     - base URL of the deployed site, e.g. https://example.com
 *   CRON_SECRET - must match the app's CRON_SECRET env var
 *
 * The map below is keyed by the cron expression in wrangler.toml, so adding a
 * job is: one entry here + one entry in wrangler.toml's crons array.
 */

const INGEST_PATH = "/api/cron/ingest";

const JOBS = {
  "*/30 * * * *": INGEST_PATH,
  "30 1 * * *": "/api/send-newsletter",
  "30 2 * * MON": "/api/send-recommended",
};
// Note: send-newsletter runs daily at 01:30 UTC and send-recommended weekly
// (Mondays 02:30 UTC). Cloudflare numbers weekdays 1=Sunday..7=Saturday, so
// the day is spelled out to avoid the "1 means Monday" trap.

// The free plan allows 5 cron triggers per account, so the daily send's retry
// rides on the ingest tick instead of taking a trigger of its own. At 03:00
// UTC the ingest tick also calls send-newsletter again. The app keys each
// day's send by date and skips anyone already sent, so this only reaches
// subscribers the 01:30 run missed and sends nothing on a normal day.
const NEWSLETTER_RETRY_UTC_HOUR = 3;

function isNewsletterRetryTick(scheduledTime) {
  const at = new Date(scheduledTime);
  return (
    at.getUTCHours() === NEWSLETTER_RETRY_UTC_HOUR && at.getUTCMinutes() < 30
  );
}

function appUrl(env) {
  const base = env.APP_URL && env.APP_URL.replace(/\/$/, "");
  if (!base) {
    throw new Error("APP_URL secret is not configured");
  }
  return base;
}

function authHeaders(env) {
  return { authorization: `Bearer ${env.CRON_SECRET ?? ""}` };
}

async function request(env, path, init = {}) {
  const response = await fetch(`${appUrl(env)}${path}`, {
    ...init,
    headers: { ...authHeaders(env), ...(init.headers ?? {}) },
  });
  const body = await response.text();
  return { path, status: response.status, body };
}

async function ingestPlan(env) {
  const response = await request(env, `${INGEST_PATH}?plan=1`);
  if (response.status !== 200) {
    throw new Error(
      `ingest plan -> ${response.status} ${response.body.slice(0, 300)}`,
    );
  }
  const parsed = JSON.parse(response.body);
  if (!Array.isArray(parsed.jobs)) {
    throw new Error("ingest plan returned no jobs");
  }
  return parsed.jobs;
}

/**
 * Runs every source+category ingest chunk one after another. Sequential is
 * intentional: chunks share articles and keyword rows, and the app recomputes
 * counts at the end of each chunk.
 */
async function runIngestion(env) {
  const jobs = await ingestPlan(env);
  let failed = 0;
  let partial = 0;

  for (const job of jobs) {
    const query = new URLSearchParams({
      source: job.sourceId,
      category: job.category,
    }).toString();
    try {
      const result = await request(env, `${INGEST_PATH}?${query}`);
      if (result.status >= 400) {
        failed += 1;
        console.error(`${result.path} -> ${result.status} ${result.body.slice(0, 300)}`);
      } else if (result.status === 207) {
        // 207 = some items/providers failed but the chunk completed.
        partial += 1;
        console.warn(`${result.path} -> 207 ${result.body.slice(0, 300)}`);
      }
    } catch (error) {
      failed += 1;
      console.error(`ingest chunk failed (${job.sourceId}/${job.category}):`, error);
    }
  }

  const summary = `${jobs.length - failed}/${jobs.length} chunks ok${
    partial ? `, ${partial} partial` : ""
  }`;
  console.log(`ingest: ${summary}`);
  return { jobs: jobs.length, failed, partial };
}

async function trigger(env, path) {
  const result = await request(env, path);
  const preview =
    result.body.length > 500 ? `${result.body.slice(0, 500)}…` : result.body;
  console.log(`${path} -> ${result.status} ${preview}`);
  return { ...result, body: preview };
}

export default {
  async scheduled(controller, env, ctx) {
    const path = JOBS[controller.cron] ?? JOBS["*/30 * * * *"];
    ctx.waitUntil(
      (path === INGEST_PATH ? runIngestion(env) : trigger(env, path)).catch(
        (error) => console.error("cron job failed:", error),
      ),
    );
    if (path === INGEST_PATH && isNewsletterRetryTick(controller.scheduledTime)) {
      ctx.waitUntil(
        trigger(env, JOBS["30 1 * * *"]).catch((error) =>
          console.error("newsletter retry failed:", error),
        ),
      );
    }
  },

  // Manual trigger for local testing / backfills:
  //   curl -H "x-trigger-key: $CRON_SECRET" https://<worker>/ingest
  async fetch(request, env) {
    if (request.headers.get("x-trigger-key") !== env.CRON_SECRET) {
      return new Response("Unauthorized", { status: 401 });
    }
    const url = new URL(request.url);
    const path = JOBS[url.searchParams.get("cron") ?? ""] ?? JOBS["*/30 * * * *"];
    const result =
      path === INGEST_PATH ? await runIngestion(env) : await trigger(env, path);
    return Response.json(result);
  },
};
