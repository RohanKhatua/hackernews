import { describe, expect, test } from "bun:test";
import {
  EDGE_CACHE_HEADER,
  isCacheableRequest,
  isCacheableResponse,
  withEdgeCache,
} from "@/lib/edge-cache";

const ISR_HEADERS = { "cache-control": "s-maxage=300, stale-while-revalidate=31535700" };

function page(headers: Record<string, string> = ISR_HEADERS, status = 200) {
  return new Response("<html>page</html>", { status, headers });
}

class MemoryCache {
  entries = new Map<string, Response>();
  async match(request: Request) {
    return this.entries.get(request.url)?.clone();
  }
  async put(request: Request, response: Response) {
    this.entries.set(request.url, response);
  }
}

function collectingContext() {
  const pending: Promise<unknown>[] = [];
  return {
    ctx: { waitUntil: (promise: Promise<unknown>) => void pending.push(promise) },
    settle: () => Promise.all(pending),
  };
}

describe("isCacheableRequest", () => {
  test("accepts a plain page navigation", () => {
    expect(isCacheableRequest(new Request("https://hn.example/best"))).toBe(true);
  });

  test("skips non-GET, API routes and RSC payloads", () => {
    expect(isCacheableRequest(new Request("https://hn.example/", { method: "POST" }))).toBe(false);
    expect(isCacheableRequest(new Request("https://hn.example/api/track"))).toBe(false);
    expect(isCacheableRequest(new Request("https://hn.example/best?_rsc=abc"))).toBe(false);
    expect(
      isCacheableRequest(new Request("https://hn.example/best", { headers: { RSC: "1" } })),
    ).toBe(false);
  });

  test("skips signed-in API calls and OpenNext revalidation", () => {
    expect(
      isCacheableRequest(
        new Request("https://hn.example/", { headers: { authorization: "Bearer x" } }),
      ),
    ).toBe(false);
    expect(
      isCacheableRequest(
        new Request("https://hn.example/", { headers: { "x-prerender-revalidate": "1" } }),
      ),
    ).toBe(false);
  });
});

describe("isCacheableResponse", () => {
  test("stores ISR pages and immutable metadata images", () => {
    expect(isCacheableResponse(page())).toBe(true);
    expect(
      isCacheableResponse(
        page({ "cache-control": "public, immutable, no-transform, max-age=31536000" }),
      ),
    ).toBe(true);
  });

  test("skips dynamic, private, cookie-setting and error responses", () => {
    expect(isCacheableResponse(page({ "cache-control": "private, no-cache, no-store, max-age=0, must-revalidate" }))).toBe(false);
    expect(isCacheableResponse(page({ "cache-control": "s-maxage=0" }))).toBe(false);
    expect(isCacheableResponse(page({ ...ISR_HEADERS, "set-cookie": "a=b" }))).toBe(false);
    expect(isCacheableResponse(page(ISR_HEADERS, 500))).toBe(false);
    expect(isCacheableResponse(page({}))).toBe(false);
    expect(isCacheableResponse(page({ "cache-control": "max-age=60" }))).toBe(false);
  });
});

describe("withEdgeCache", () => {
  test("renders once, then serves the stored copy", async () => {
    const cache = new MemoryCache();
    const { ctx, settle } = collectingContext();
    let renders = 0;
    const render = async () => {
      renders += 1;
      return page();
    };

    const first = await withEdgeCache(
      new Request("https://hn.example/best"),
      ctx,
      render,
      cache as unknown as Cache,
    );
    await settle();
    const second = await withEdgeCache(
      new Request("https://hn.example/best", { headers: { "user-agent": "other" } }),
      ctx,
      render,
      cache as unknown as Cache,
    );

    expect(renders).toBe(1);
    expect(first.headers.get(EDGE_CACHE_HEADER)).toBe("MISS");
    expect(second.headers.get(EDGE_CACHE_HEADER)).toBe("HIT");
    expect(await second.text()).toBe("<html>page</html>");
  });

  test("passes uncacheable responses through untouched", async () => {
    const cache = new MemoryCache();
    const { ctx } = collectingContext();
    const response = await withEdgeCache(
      new Request("https://hn.example/search?q=rust"),
      ctx,
      async () => page({ "cache-control": "private, no-store" }),
      cache as unknown as Cache,
    );

    expect(response.headers.get(EDGE_CACHE_HEADER)).toBeNull();
    expect(cache.entries.size).toBe(0);
  });

  test("renders normally when no edge cache exists", async () => {
    const { ctx } = collectingContext();
    const response = await withEdgeCache(
      new Request("https://hn.example/"),
      ctx,
      async () => page(),
      null,
    );
    expect(response.status).toBe(200);
  });
});
