import { describe, expect, test } from "bun:test";
import { isCrawler } from "@/lib/bots";

describe("isCrawler", () => {
  test("matches search engines that we let in", () => {
    expect(
      isCrawler("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"),
    ).toBe(true);
    expect(isCrawler("Mozilla/5.0 (compatible; bingbot/2.0)")).toBe(true);
    expect(isCrawler("Mozilla/5.0 (compatible; GPTBot/1.0)")).toBe(true);
  });

  test("leaves people's browsers alone", () => {
    expect(
      isCrawler(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
      ),
    ).toBe(false);
    expect(isCrawler(null)).toBe(false);
  });
});
