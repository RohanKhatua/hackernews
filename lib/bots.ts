/**
 * Crawlers we turn away. Almost all of the Worker's traffic was AI-training
 * and SEO crawlers re-fetching every nav page about once a minute. Each of
 * those requests is a full server render on the Workers free plan and many
 * blew the CPU limit.
 *
 * Used in two places:
 * - `app/robots.ts` disallows them everywhere, so crawlers that respect
 *   robots.txt stop on their own.
 * - `worker.ts` returns a 403 before OpenNext/Next.js starts, for crawlers
 *   that ignore robots.txt.
 *
 * Link-preview fetchers (facebookexternalhit, Twitterbot, Slackbot, …) and
 * search engines (Googlebot, Bingbot, DuckDuckBot) are deliberately absent.
 */
export const BLOCKED_BOT_USER_AGENTS = [
  // Meta AI training / Meta AI search
  "meta-externalagent",
  "meta-webindexer",
  "FacebookBot",
  // Other AI crawlers
  "ElevenlabsCrawler",
  "ClaudeBot",
  "anthropic-ai",
  "GPTBot",
  "CCBot",
  "Amazonbot",
  "Bytespider",
  "PerplexityBot",
  "Google-Extended",
  "Applebot-Extended",
  "cohere-ai",
  "Diffbot",
  "ImagesiftBot",
  "Timpibot",
  "AI2Bot",
  // SEO scrapers
  "SemrushBot",
  "AhrefsBot",
  "MJ12bot",
  "DotBot",
  "PetalBot",
  "DataForSeoBot",
] as const;

const BLOCKED_PATTERN = new RegExp(
  BLOCKED_BOT_USER_AGENTS.map((ua) =>
    ua.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
  ).join("|"),
  "i",
);

export function isBlockedBot(userAgent: string | null | undefined): boolean {
  return !!userAgent && BLOCKED_PATTERN.test(userAgent);
}

/**
 * Any automated client, including the search engines we let in. Search
 * crawlers run the page's JavaScript, so without this check their visits
 * would record "read" interactions and wake the database for nothing.
 */
const CRAWLER_PATTERN = /bot|crawl|spider|slurp|preview|headless|lighthouse/i;

export function isCrawler(userAgent: string | null | undefined): boolean {
  return !!userAgent && (CRAWLER_PATTERN.test(userAgent) || isBlockedBot(userAgent));
}
