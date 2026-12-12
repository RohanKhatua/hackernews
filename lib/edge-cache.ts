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
 * its `s-maxage` (300 s for the feed pages) and is then rendered again.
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

export function isCacheableRequest(request: Request): boolean {
  if (request.method !== "GET") return false;

  const { pathname, searchParams } = new URL(request.url);
  if (pathname === "/api" || pathname.startsWith("/api/")) return false;
  if (searchParams.has("_rsc")) return false;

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

  const response = await render();
  if (!isCacheableResponse(response)) return response;

  const stored = withCacheHeader(response, "MISS");
  ctx.waitUntil(
    cache.put(key, stored.clone()).catch((error) => {
      console.error("edge cache store failed:", error);
    }),
  );
  return stored;
}
