/**
 * Shares rendered pages across Worker isolates through Cloudflare's Cache API.
 *
 * OpenNext keeps ISR pages only in the memory of one isolate (see
 * open-next.config.ts), and Cloudflare's CDN does not cache a Worker's own
 * responses. So every fresh isolate re-renders `/`, `/best`, `/item/…` and the
 * metadata images from scratch, and a typical render (~13 ms of CPU) is over the
 * free plan's 10 ms limit. `worker.ts` wraps the OpenNext handler with
 * `withEdgeCache`, which serves a copy from the data center's cache when one is
 * fresh and stores new copies only when Next.js marked the response as shared
 * (`s-maxage` or `public, max-age`). Cache hits use no Worker CPU beyond the
 * lookup, though they still count as requests.
 *
 * What is never cached:
 * - anything but GET, `/api/*`, requests with an Authorization header, and
 *   OpenNext's own revalidation calls;
 * - React Server Component and router requests (`RSC`, `Next-Router-*`,
 *   `Next-Action`), whose body differs for the same URL;
 * - responses that are not 200, set a cookie, or are marked private/no-store.
 *
 * Cloudflare's Cache API ignores `stale-while-revalidate`, so a copy lives for
 * its `s-maxage` and is then rendered again.
 *
 * Public pages Next.js renders dynamically: the feeds read `?page=` and the
 * story, topic and item pages have no static params, so Next.js marks them
 * `private, no-store` and nothing above would ever cache them. Every visit
 * then rendered the page and queried the database. Those pages show the same
 * thing to everyone (no cookies are read or set on them), so
 * `PUBLIC_PAGE_SECONDS` gives each one a shared cache lifetime here.
 *
 * Outages: every stored page also gets a "last good copy" kept for 7 days
 * under a separate key. When a render fails with a 5xx (the database is out
 * of quota, Hacker News is down), the visitor and Google get that copy instead
 * of an error. With no copy at all, the error goes out as a 503 with
 * Retry-After, which tells crawlers the outage is temporary.
 */

type WaitUntil = { waitUntil(promise: Promise<unknown>): void };

const BYPASS_REQUEST_HEADERS = [
  "authorization",
  "rsc",
  "next-action",
  "next-router-prefetch",
  "next-router-state-tree",
  "next-router-segment-prefetch",
  // OpenNext's own revalidation calls (through WORKER_SELF_REFERENCE).
  "x-prerender-revalidate",
  "x-isr",
];

/** Response header that says whether the edge cache served the page. */
export const EDGE_CACHE_HEADER = "x-edge-cache";

/** How long the last good copy of a page is kept for outages. */
export const LAST_GOOD_COPY_SECONDS = 7 * 86_400;

/** Retry-After sent with a 503 when there is no good copy to fall back on. */
export const OUTAGE_RETRY_AFTER_SECONDS = 3_600;

/**
 * Shared cache lifetime for public pages that Next.js renders dynamically.
 * The database only changes when ingest runs (every 3 hours), so database
 * pages can live for hours. Item pages also show live Hacker News comments,
 * so they keep a short lifetime.
 */
const PUBLIC_PAGE_SECONDS: ReadonlyArray<readonly [RegExp, number]> = [
  [/^\/(?:best|newest|ask|show|jobs)?$/, 30 * 60],
  [/^\/topics\/[^/]+$/, 3 * 3_600],
  [/^\/story\/[^/]+$/, 3 * 3_600],
  [/^\/item\/\d+$/, 5 * 60],
];

/** Shared cache lifetime for a public dynamic page, or null for other paths. */
export function publicPageSeconds(pathname: string): number | null {
  for (const [pattern, seconds] of PUBLIC_PAGE_SECONDS) {
    if (pattern.test(pathname)) return seconds;
  }
  return null;
}

/**
 * Marks a public dynamic page as shareable for `seconds`. Browsers still
 * revalidate (max-age=0); only the edge cache keeps the copy. Responses that
 * failed or set a cookie are left alone.
 */
function asSharedPage(request: Request, response: Response): Response {
  const seconds = publicPageSeconds(new URL(request.url).pathname);
  if (seconds === null || response.status !== 200 || response.headers.has("set-cookie")) {
    return response;
  }
  const shared = new Response(response.body, response);
  shared.headers.set("cache-control", `public, max-age=0, s-maxage=${seconds}`);
  return shared;
}

/** Query parameter that marks the cache key of a page's last good copy. */
const LAST_GOOD_PARAM = "__edge_last_good";

export function isCacheableRequest(request: Request): boolean {
  if (request.method !== "GET") return false;

  const { pathname, searchParams } = new URL(request.url);
  if (pathname === "/api" || pathname.startsWith("/api/")) return false;
  if (searchParams.has("_rsc") || searchParams.has(LAST_GOOD_PARAM)) return false;

  return !BYPASS_REQUEST_HEADERS.some((name) => request.headers.has(name));
}

function directiveSeconds(cacheControl: string, name: string): number | null {
  const match = cacheControl.match(new RegExp(`(?:^|,)\\s*${name}\\s*=\\s*"?(\\d+)`, "i"));
  return match ? Number(match[1]) : null;
}

function hasDirective(cacheControl: string, name: string): boolean {
  return new RegExp(`(?:^|,)\\s*${name}\\s*(?:=|,|$)`, "i").test(cacheControl);
}

export function isCacheableResponse(response: Response): boolean {
  if (response.status !== 200) return false;
  if (response.headers.has("set-cookie")) return false;
  if ((response.headers.get("vary") ?? "").includes("*")) return false;

  const cacheControl = response.headers.get("cache-control") ?? "";
  if (
    hasDirective(cacheControl, "private") ||
    hasDirective(cacheControl, "no-store") ||
    hasDirective(cacheControl, "no-cache")
  ) {
    return false;
  }

  const sharedMaxAge = directiveSeconds(cacheControl, "s-maxage");
  if (sharedMaxAge !== null) return sharedMaxAge > 0;

  const maxAge = directiveSeconds(cacheControl, "max-age");
  return hasDirective(cacheControl, "public") && maxAge !== null && maxAge > 0;
}

/** Cache key: the URL alone, so request headers never split or leak entries. */
function cacheKey(request: Request): Request {
  return new Request(request.url, { method: "GET" });
}

/** Separate key for the long-lived copy served during outages. */
function lastGoodKey(request: Request): Request {
  const url = new URL(request.url);
  url.searchParams.set(LAST_GOOD_PARAM, "1");
  return new Request(url.toString(), { method: "GET" });
}

function asLastGoodCopy(response: Response): Response {
  const copy = new Response(response.body, response);
  copy.headers.set("cache-control", `public, max-age=${LAST_GOOD_COPY_SECONDS}`);
  return copy;
}

/**
 * Answers a failed render: the page's last good copy if one is cached, else
 * the error itself as a 503 with Retry-After. Neither may be stored by
 * browsers or other caches, so the real page returns as soon as it renders.
 */
async function serveDuringOutage(
  request: Request,
  cache: Cache,
  failed: Response | null,
): Promise<Response | null> {
  try {
    const lastGood = await cache.match(lastGoodKey(request));
    if (lastGood) {
      const copy = new Response(lastGood.body, lastGood);
      copy.headers.set(EDGE_CACHE_HEADER, "STALE");
      copy.headers.set("cache-control", "no-store");
      return copy;
    }
  } catch (error) {
    console.error("edge cache last-good lookup failed:", error);
  }

  if (!failed) return null;
  const unavailable = new Response(failed.body, {
    status: 503,
    statusText: "Service Unavailable",
    headers: failed.headers,
  });
  unavailable.headers.set("retry-after", String(OUTAGE_RETRY_AFTER_SECONDS));
  unavailable.headers.set("cache-control", "no-store");
  return unavailable;
}

function withCacheHeader(response: Response, value: "HIT" | "MISS"): Response {
  const copy = new Response(response.body, response);
  copy.headers.set(EDGE_CACHE_HEADER, value);
  return copy;
}

function defaultCache(): Cache | null {
  const storage = (globalThis as { caches?: { default?: Cache } }).caches;
  return storage?.default ?? null;
}

export async function withEdgeCache(
  request: Request,
  ctx: WaitUntil,
  render: () => Promise<Response>,
  cache: Cache | null = defaultCache(),
): Promise<Response> {
  if (!cache || !isCacheableRequest(request)) return render();

  const key = cacheKey(request);
  try {
    const hit = await cache.match(key);
    if (hit) return withCacheHeader(hit, "HIT");
  } catch (error) {
    console.error("edge cache lookup failed:", error);
  }

  let response: Response;
  try {
    response = await render();
  } catch (error) {
    const fallback = await serveDuringOutage(request, cache, null);
    if (fallback) return fallback;
    throw error;
  }

  if (response.status >= 500) {
    return (await serveDuringOutage(request, cache, response)) ?? response;
  }
  response = asSharedPage(request, response);
  if (!isCacheableResponse(response)) return response;

  const stored = withCacheHeader(response, "MISS");
  const lastGood = asLastGoodCopy(stored.clone());
  ctx.waitUntil(
    Promise.all([cache.put(key, stored.clone()), cache.put(lastGoodKey(request), lastGood)]).catch(
      (error) => {
        console.error("edge cache store failed:", error);
      },
    ),
  );
  return stored;
}
