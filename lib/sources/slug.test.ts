import { describe, expect, test } from "bun:test";
import {
  buildArticleSlug,
  shortHash,
  slugify,
} from "@/lib/sources/slug";

describe("slugify", () => {
  test("lowercases, strips punctuation, and joins words", () => {
    expect(slugify("Hello, World!")).toBe("hello-world");
    expect(slugify("  Multiple   spaces  ")).toBe("multiple-spaces");
  });

  test("removes diacritics", () => {
    expect(slugify("Ünïcode & Symbols")).toBe("unicode-symbols");
  });

  test("returns an empty string when nothing is left", () => {
    expect(slugify("!!!")).toBe("");
  });
});

describe("shortHash", () => {
  test("is deterministic and six characters by default", () => {
    expect(shortHash("abc")).toBe(shortHash("abc"));
    expect(shortHash("abc")).toHaveLength(6);
  });

  test("changes with the input", () => {
    expect(shortHash("abc")).not.toBe(shortHash("abd"));
  });
});

describe("buildArticleSlug", () => {
  test("combines the title with a hash of the source and external id", () => {
    const slug = buildArticleSlug("Title Here", "hackernews", "123");
    expect(slug.startsWith("title-here-")).toBe(true);
    expect(slug.endsWith(shortHash("hackernews:123"))).toBe(true);
  });

  test("falls back to 'story' for empty titles", () => {
    expect(buildArticleSlug("!!!", "hackernews", "1")).toStartWith("story-");
  });
});
