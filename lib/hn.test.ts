import { afterEach, describe, expect, test } from "bun:test";
import {
  articleToStory,
  fetchItemOrThrow,
  fetchStory,
  type ArticleStoryRow,
} from "@/lib/hn";

const row: ArticleStoryRow = {
  externalId: "123",
  title: "Hello",
  url: "https://example.com/post",
  text: null,
  excerpt: "A short excerpt",
  author: "pg",
  score: 42,
  commentCount: 7,
  publishedAt: new Date("2026-11-29T10:00:00Z"),
};

describe("articleToStory", () => {
  test("maps an article row onto the HN story shape", () => {
    const story = articleToStory(row);
    expect(story).not.toBeNull();
    expect(story?.id).toBe(123);
    expect(story?.title).toBe("Hello");
    expect(story?.url).toBe("https://example.com/post");
    expect(story?.excerpt).toBe("A short excerpt");
    expect(story?.by).toBe("pg");
    expect(story?.score).toBe(42);
    expect(story?.descendants).toBe(7);
    expect(story?.time).toBe(
      Math.floor(new Date("2026-11-29T10:00:00Z").getTime() / 1000),
    );
  });

  test("rejects non-numeric and non-positive external ids", () => {
    expect(articleToStory({ ...row, externalId: "lobsters-id" })).toBeNull();
    expect(articleToStory({ ...row, externalId: "0" })).toBeNull();
  });
});

describe("fetchItemOrThrow", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  const respond = (body: string, status = 200) => {
    globalThis.fetch = (async () =>
      new Response(body, { status })) as unknown as typeof fetch;
  };

  test("returns the item when HN has it", async () => {
    respond(JSON.stringify({ id: 1, title: "Hi" }));
    expect(await fetchItemOrThrow(1)).toEqual({ id: 1, title: "Hi" });
  });

  test("returns null when HN says the item doesn't exist", async () => {
    respond("null");
    expect(await fetchItemOrThrow(1)).toBeNull();
  });

  test("throws when HN answers with an error status", async () => {
    respond("", 503);
    await expect(fetchItemOrThrow(1)).rejects.toThrow("HTTP 503");
  });

  test("throws when the request fails", async () => {
    globalThis.fetch = (async () => {
      throw new TypeError("network down");
    }) as unknown as typeof fetch;
    await expect(fetchItemOrThrow(1)).rejects.toThrow("network down");
  });

  test("fetchStory still swallows failures for non-page callers", async () => {
    respond("", 503);
    const originalError = console.error;
    console.error = () => {};
    try {
      expect(await fetchStory(1)).toBeNull();
    } finally {
      console.error = originalError;
    }
  });
});
