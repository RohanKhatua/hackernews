import { describe, expect, test } from "bun:test";
import {
  feedItemPath,
  feedPageHref,
  itemDomain,
  parsePageParam,
} from "@/lib/paths";

describe("parsePageParam", () => {
  test("defaults to page 1 for missing or invalid input", () => {
    expect(parsePageParam(undefined)).toBe(1);
    expect(parsePageParam("")).toBe(1);
    expect(parsePageParam("not-a-number")).toBe(1);
  });

  test("accepts positive integers, arrays, and floors decimals", () => {
    expect(parsePageParam("2")).toBe(2);
    expect(parsePageParam("3.9")).toBe(3);
    expect(parsePageParam(["4", "5"])).toBe(4);
  });

  test("rejects zero and negative pages", () => {
    expect(parsePageParam("0")).toBe(1);
    expect(parsePageParam("-2")).toBe(1);
  });
});

describe("feedItemPath", () => {
  test("uses the numeric item route for HN stories", () => {
    expect(feedItemPath({ id: 123, slug: "hello" })).toBe("/item/123");
  });

  test("falls back to the slug route for other sources", () => {
    expect(feedItemPath({ id: 0, slug: "hello-world" })).toBe(
      "/story/hello-world",
    );
  });
});

describe("feedPageHref", () => {
  test("returns the bare route for page 1", () => {
    expect(feedPageHref("top", 1)).toBe("/");
  });

  test("adds the page query for later pages", () => {
    expect(feedPageHref("new", 2)).toBe("/newest?page=2");
    expect(feedPageHref("job", 3)).toBe("/jobs?page=3");
  });
});

describe("itemDomain", () => {
  test("strips www and parses the hostname", () => {
    expect(itemDomain("https://www.example.com/post")).toBe("example.com");
  });

  test("returns null for missing or invalid urls", () => {
    expect(itemDomain(undefined)).toBeNull();
    expect(itemDomain("not a url")).toBeNull();
  });
});
