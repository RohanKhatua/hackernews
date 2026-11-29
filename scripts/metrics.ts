#!/usr/bin/env bun
/**
 * App observability, queryable from the terminal/chat.
 *
 *   bun run metrics            # everything
 *   bun run metrics users      # audience + subscriber counts
 *   bun run metrics content    # articles, keywords, last ingest
 *   bun run metrics traffic    # Cloudflare zone + Worker stats
 *   bun run metrics --json     # machine-readable output
 *
 * Reads DATABASE_URL from .env (the same Neon database Hyperdrive uses) and
 * Cloudflare credentials from CLOUDFLARE_API_TOKEN / the local `cf` login.
 * Override CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_ZONE_ID, CLOUDFLARE_WORKER_NAME
 * if the defaults below ever change.
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "../app/generated/prisma-node/client";
import { PrismaPg } from "@prisma/adapter-pg";

const DEFAULT_ACCOUNT_ID = "e7143da01d9db431a0472428bc040bbc";
const DEFAULT_ZONE_ID = "a6385b5979f523cdbb798827efd4519b";
const DEFAULT_WORKER_NAME = "hackernews";

type Mode = "all" | "users" | "content" | "traffic";

const argv = process.argv.slice(2);
const asJson = argv.includes("--json");
const mode = (argv.find((arg) => !arg.startsWith("--")) ?? "all") as Mode;

if (!["all", "users", "content", "traffic"].includes(mode)) {
  console.error(`Unknown mode "${mode}". Use: users | content | traffic | all`);
  process.exit(1);
}

const number = new Intl.NumberFormat("en-US");

function formatNumber(value: number | null | undefined) {
  if (value === null || value === undefined) return "-";
  return number.format(value);
}

function formatPercent(value: number) {
  return `${(value * 100).toFixed(2)}%`;
}

function formatCpu(microseconds: number | null | undefined) {
  if (microseconds === null || microseconds === undefined) return "-";
  return `${(microseconds / 1000).toFixed(1)} ms`;
}

function readCloudflareToken(): string {
  if (process.env.CLOUDFLARE_API_TOKEN) return process.env.CLOUDFLARE_API_TOKEN;
  try {
    const config = JSON.parse(
      readFileSync(
        join(homedir(), "Library/Preferences/cloudflare/config/default.json"),
        "utf8",
      ),
    ) as { oauth_token?: string };
    if (config.oauth_token) return config.oauth_token;
  } catch {
    // Fall through to the actionable error below.
  }
  throw new Error(
    "No Cloudflare credentials: set CLOUDFLARE_API_TOKEN or run `cf auth login`.",
  );
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is not set (add it to .env).");
  process.exit(1);
}

// Neon requires TLS. Strip `sslmode` so pg-connection-string does not emit its
// deprecation warning; the explicit `ssl` option below is equivalent.
const databaseUrl = new URL(connectionString);
databaseUrl.searchParams.delete("sslmode");
const isLocalDatabase = ["localhost", "127.0.0.1", "::1"].includes(
  databaseUrl.hostname,
);

// Bun's .env loader has already populated DATABASE_URL.
const db = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: databaseUrl.toString(),
    ssl: isLocalDatabase ? undefined : { rejectUnauthorized: false },
    max: 2,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 10_000,
  }),
});

async function getUsers() {
  const [readers] = await db.$queryRaw<
    Array<{
      total: number;
      ten_minutes: number;
      day: number;
      week: number;
      month: number;
      email_readers: number;
    }>
  >`
    SELECT
      count(*)::int AS total,
      count(*) FILTER (WHERE "lastSeenAt" > now() - interval '10 minutes')::int AS ten_minutes,
      count(*) FILTER (WHERE "lastSeenAt" > now() - interval '24 hours')::int AS day,
      count(*) FILTER (WHERE "lastSeenAt" > now() - interval '7 days')::int AS week,
      count(*) FILTER (WHERE "lastSeenAt" > now() - interval '30 days')::int AS month,
      count(*) FILTER (WHERE id LIKE 'email:%')::int AS email_readers
    FROM "Reader"
  `;

  const [interactors] = await db.$queryRaw<
    Array<{ ten_minutes: number; day: number; week: number; month: number }>
  >`
    SELECT
      count(DISTINCT "readerId") FILTER (WHERE "updatedAt" > now() - interval '10 minutes')::int AS ten_minutes,
      count(DISTINCT "readerId") FILTER (WHERE "updatedAt" > now() - interval '24 hours')::int AS day,
      count(DISTINCT "readerId") FILTER (WHERE "updatedAt" > now() - interval '7 days')::int AS week,
      count(DISTINCT "readerId") FILTER (WHERE "updatedAt" > now() - interval '30 days')::int AS month
    FROM "StoryInteraction"
  `;

  const [subscribers] = await db.$queryRaw<
    Array<{ total: number; confirmed: number; active: number }>
  >`
    SELECT
      count(*)::int AS total,
      count(*) FILTER (WHERE "confirmedAt" IS NOT NULL)::int AS confirmed,
      count(*) FILTER (WHERE "confirmedAt" IS NOT NULL AND active)::int AS active
    FROM "Subscriber"
  `;

  const [linked] = await db.$queryRaw<Array<{ subscribers: number }>>`
    SELECT count(DISTINCT "subscriberId")::int AS subscribers
    FROM "Reader"
    WHERE "subscriberId" IS NOT NULL
  `;

  const [admins] = await db.$queryRaw<Array<{ total: number }>>`
    SELECT count(*)::int AS total FROM "User"
  `;

  const [interactions] = await db.$queryRaw<
    Array<{ total: number; week: number }>
  >`
    SELECT
      count(*)::int AS total,
      count(*) FILTER (WHERE "updatedAt" > now() - interval '7 days')::int AS week
    FROM "StoryInteraction"
  `;

  const byType = await db.$queryRaw<Array<{ type: string; total: number }>>`
    SELECT type, count(*)::int AS total
    FROM "StoryInteraction"
    GROUP BY type
    ORDER BY total DESC
  `;

  const newReaders = await db.$queryRaw<Array<{ date: string; total: number }>>`
    SELECT
      to_char(date_trunc('day', "createdAt" AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS date,
      count(*)::int AS total
    FROM "Reader"
    WHERE "createdAt" > now() - interval '14 days'
    GROUP BY 1
    ORDER BY 1
  `;

  return {
    readers,
    interactors,
    subscribers,
    linkedSubscribers: linked.subscribers,
    admins: admins.total,
    interactions: { ...interactions, byType },
    newReaders,
  };
}

async function getContent() {
  const [articles] = await db.$queryRaw<
    Array<{ total: number; last_ingest: Date | null }>
  >`
    SELECT count(*)::int AS total, max("ingestedAt") AS last_ingest
    FROM "Article"
  `;

  const [keywords] = await db.$queryRaw<
    Array<{ total: number; empty: number }>
  >`
    SELECT
      count(*)::int AS total,
      count(*) FILTER (WHERE "articleCount" = 0)::int AS empty
    FROM "Keyword"
  `;

  const bySource = await db.$queryRaw<
    Array<{ source: string; total: number }>
  >`
    SELECT COALESCE("sourceId", 'unknown') AS source, count(*)::int AS total
    FROM "Article"
    GROUP BY 1
    ORDER BY total DESC
  `;

  return { articles, keywords, bySource };
}

async function cloudflareGraphql(query: string) {
  const response = await fetch(
    "https://api.cloudflare.com/client/v4/graphql",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${readCloudflareToken()}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ query }),
    },
  );
  const payload = (await response.json()) as {
    data?: unknown;
    errors?: Array<{ message: string }>;
  };
  if (payload.errors?.length) {
    throw new Error(payload.errors.map((error) => error.message).join("; "));
  }
  return payload.data as {
    viewer: {
      accounts: Array<{
        recent: Array<{
          dimensions: { status: string };
          sum: { requests: number; errors: number; subrequests: number };
          quantiles: { cpuTimeP50: number; cpuTimeP95: number; cpuTimeP99: number };
        }>;
        week: Array<{ sum: { requests: number; errors: number } }>;
      }>;
      zones: Array<{
        daily: Array<{
          dimensions: { date: string };
          sum: { requests: number };
          uniq: { uniques: number };
        }>;
      }>;
    };
  };
}

function isoDay(offsetDays = 0) {
  const date = new Date(Date.now() - offsetDays * 86_400_000);
  return date.toISOString().slice(0, 10);
}

async function getTraffic() {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID ?? DEFAULT_ACCOUNT_ID;
  const zoneId = process.env.CLOUDFLARE_ZONE_ID ?? DEFAULT_ZONE_ID;
  const worker = process.env.CLOUDFLARE_WORKER_NAME ?? DEFAULT_WORKER_NAME;

  const now = new Date();
  const dayAgo = new Date(now.getTime() - 86_400_000);
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);

  const data = await cloudflareGraphql(`
    query {
      viewer {
        accounts(filter: { accountTag: "${accountId}" }) {
          recent: workersInvocationsAdaptive(
            limit: 100
            filter: {
              scriptName: "${worker}"
              datetime_geq: "${dayAgo.toISOString()}"
              datetime_leq: "${now.toISOString()}"
            }
          ) {
            dimensions { status }
            sum { requests errors subrequests }
            quantiles { cpuTimeP50 cpuTimeP95 cpuTimeP99 }
          }
          week: workersInvocationsAdaptive(
            limit: 100
            filter: {
              scriptName: "${worker}"
              datetime_geq: "${weekAgo.toISOString()}"
              datetime_leq: "${now.toISOString()}"
            }
          ) {
            sum { requests errors }
          }
        }
        zones(filter: { zoneTag: "${zoneId}" }) {
          daily: httpRequests1dGroups(
            limit: 10
            filter: { date_geq: "${isoDay(7)}", date_leq: "${isoDay(0)}" }
            orderBy: [date_ASC]
          ) {
            dimensions { date }
            sum { requests }
            uniq { uniques }
          }
        }
      }
    }
  `);

  const account = data.viewer.accounts[0];
  const zone = data.viewer.zones[0];

  const statuses = account.recent
    .map((row) => ({
      status: row.dimensions.status,
      requests: row.sum.requests,
      errors: row.sum.errors,
    }))
    .sort((a, b) => b.requests - a.requests);

  const recent = statuses.reduce(
    (total, row) => ({
      requests: total.requests + row.requests,
      errors: total.errors + row.errors,
    }),
    { requests: 0, errors: 0 },
  );

  const success = account.recent.find(
    (row) => row.dimensions.status === "success",
  );

  const week = account.week.reduce(
    (total, row) => ({
      requests: total.requests + row.sum.requests,
      errors: total.errors + row.sum.errors,
    }),
    { requests: 0, errors: 0 },
  );

  return {
    worker: {
      name: worker,
      last24h: {
        ...recent,
        subrequests: account.recent.reduce(
          (sum, row) => sum + row.sum.subrequests,
          0,
        ),
        cpu: success?.quantiles ?? null,
        errorRate: recent.requests > 0 ? recent.errors / recent.requests : 0,
        statuses,
      },
      last7d: {
        ...week,
        errorRate: week.requests > 0 ? week.errors / week.requests : 0,
      },
    },
    zone: {
      daily: zone.daily.map((row) => ({
        date: row.dimensions.date,
        requests: row.sum.requests,
        uniques: row.uniq.uniques,
      })),
    },
  };
}

function printUsers(users: Awaited<ReturnType<typeof getUsers>>) {
  console.log("USERS / AUDIENCE (app database)");
  console.log(
    `  Readers (browser identities)  ${formatNumber(users.readers.total)} total`,
  );
  console.log(
    `    active                    ${formatNumber(users.readers.ten_minutes)} (10m) · ${formatNumber(users.readers.day)} (24h) · ${formatNumber(users.readers.week)} (7d) · ${formatNumber(users.readers.month)} (30d)`,
  );
  console.log(
    `    email-click readers       ${formatNumber(users.readers.email_readers)}`,
  );
  console.log(
    `  Readers with interactions   ${formatNumber(users.interactors.ten_minutes)} (10m) · ${formatNumber(users.interactors.day)} (24h) · ${formatNumber(users.interactors.week)} (7d) · ${formatNumber(users.interactors.month)} (30d)`,
  );
  console.log(
    `  Subscribers               ${formatNumber(users.subscribers.total)} total · ${formatNumber(users.subscribers.confirmed)} confirmed · ${formatNumber(users.subscribers.active)} active`,
  );
  console.log(
    `  Subscribers linked to a reader ${formatNumber(users.linkedSubscribers)}`,
  );
  console.log(`  Admin accounts            ${formatNumber(users.admins)}`);
  console.log(
    `  Interactions              ${formatNumber(users.interactions.total)} total · ${formatNumber(users.interactions.week)} in last 7d`,
  );
  if (users.interactions.byType.length) {
    console.log(
      `    by type                 ${users.interactions.byType
        .map((row) => `${row.type} ${formatNumber(row.total)}`)
        .join(" · ")}`,
    );
  }
  if (users.newReaders.length) {
    console.log("  New readers (14d)");
    for (const row of users.newReaders) {
      console.log(`    ${row.date}  ${formatNumber(row.total)}`);
    }
  }
}

function printContent(content: Awaited<ReturnType<typeof getContent>>) {
  console.log("\nCONTENT");
  console.log(
    `  Articles                  ${formatNumber(content.articles.total)} · last ingest ${
      content.articles.last_ingest
        ? content.articles.last_ingest.toISOString()
        : "never"
    }`,
  );
  console.log(
    `  Keywords                  ${formatNumber(content.keywords.total)} · ${formatNumber(content.keywords.empty)} empty`,
  );
  if (content.bySource.length) {
    console.log(
      `  by source                 ${content.bySource
        .map((row) => `${row.source} ${formatNumber(row.total)}`)
        .join(" · ")}`,
    );
  }
}

function printTraffic(traffic: Awaited<ReturnType<typeof getTraffic>>) {
  const worker = traffic.worker;
  console.log(`\nWORKER (${worker.name}, last 24h)`);
  console.log(
    `  Requests                  ${formatNumber(worker.last24h.requests)} · errors ${formatNumber(worker.last24h.errors)} (${formatPercent(worker.last24h.errorRate)}) · subrequests ${formatNumber(worker.last24h.subrequests)}`,
  );
  if (worker.last24h.cpu) {
    console.log(
      `  CPU p50 / p95 / p99       ${formatCpu(worker.last24h.cpu.cpuTimeP50)} / ${formatCpu(worker.last24h.cpu.cpuTimeP95)} / ${formatCpu(worker.last24h.cpu.cpuTimeP99)}`,
    );
  }
  for (const row of worker.last24h.statuses) {
    if (row.status === "success") continue;
    console.log(
      `    ${row.status.padEnd(22)} ${formatNumber(row.requests)}`,
    );
  }
  console.log(
    `  Last 7d                   ${formatNumber(worker.last7d.requests)} requests · ${formatNumber(worker.last7d.errors)} errors (${formatPercent(worker.last7d.errorRate)})`,
  );

  console.log("\nSITE (Cloudflare zone)");
  for (const row of traffic.zone.daily) {
    console.log(
      `    ${row.date}  ${formatNumber(row.uniques).padStart(9)} uniques  ${formatNumber(row.requests).padStart(12)} requests`,
    );
  }
}

async function main() {
  const result: Record<string, unknown> = {};

  if (mode === "all" || mode === "users") {
    result.users = await getUsers();
    if (!asJson) printUsers(result.users as Awaited<ReturnType<typeof getUsers>>);
  }

  if (mode === "all" || mode === "content") {
    result.content = await getContent();
    if (!asJson)
      printContent(result.content as Awaited<ReturnType<typeof getContent>>);
  }

  if (mode === "all" || mode === "traffic") {
    result.traffic = await getTraffic();
    if (!asJson)
      printTraffic(result.traffic as Awaited<ReturnType<typeof getTraffic>>);
  }

  if (asJson) {
    console.log(JSON.stringify(result, null, 2));
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => {
    void db.$disconnect();
  });
