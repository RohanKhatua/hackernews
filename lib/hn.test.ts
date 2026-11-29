import { describe, expect, test } from "bun:test";
import { articleToStory, type ArticleStoryRow } from "@/lib/hn";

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
