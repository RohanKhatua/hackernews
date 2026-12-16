import { describe, expect, test } from "bun:test";
import {
  TRACKING_TOKEN_PLACEHOLDER,
  buildStoryLinks,
  fillTrackingToken,
} from "@/lib/email/story-links";

const appUrl = "https://hn.example.dev";
const stories = [
  { id: 1, url: "https://example.com/a?x=1&y=2" },
  { id: 2 },
];

describe("buildStoryLinks", () => {
  test("wraps links through /api/track for subscribers", () => {
    const links = buildStoryLinks(stories[0], appUrl, "abc.def");
    expect(links.href).toStartWith(`${appUrl}/api/track?token=abc.def&storyId=1&to=`);
    expect(links.commentsHref).toStartWith(`${appUrl}/api/track?token=abc.def&storyId=1&to=`);
  });

  test("uses plain links without a token", () => {
    expect(buildStoryLinks(stories[0], appUrl, null)).toEqual({
      href: "https://example.com/a?x=1&y=2",
      commentsHref: `${appUrl}/item/1`,
    });
  });

  test("leaves the placeholder untouched", () => {
    const links = buildStoryLinks(stories[1], appUrl, TRACKING_TOKEN_PLACEHOLDER);
    expect(links.href).toContain(`token=${TRACKING_TOKEN_PLACEHOLDER}&`);
  });
});

describe("fillTrackingToken", () => {
  // Tokens are base64url, a dot and an HMAC; include characters that need
  // encoding too, in case the format changes.
  for (const token of ["dHJhY2s6c3ViXzE.c2lnbmF0dXJl-_", "a+b/c=d&e"]) {
    test(`matches links built with the real token (${token})`, () => {
      const html = (t: string) =>
        stories
          .map((story) => {
            const { href, commentsHref } = buildStoryLinks(story, appUrl, t);
            return `<a href="${href}">story</a><a href="${commentsHref}">comments</a>`;
          })
          .join("");

      expect(fillTrackingToken(html(TRACKING_TOKEN_PLACEHOLDER), token)).toBe(
        html(token),
      );
    });
  }

  test("fills every link, not just the first", () => {
    const template = `${TRACKING_TOKEN_PLACEHOLDER} ${TRACKING_TOKEN_PLACEHOLDER}`;
    expect(fillTrackingToken(template, "t")).toBe("t t");
  });
});
