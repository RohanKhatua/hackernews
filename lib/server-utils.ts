"use server";

import { prisma } from "@/lib/db";
import {
  articleToStory,
  fetchStories,
  fetchStoryIds,
  type HackerNewsStory,
} from "@/lib/hn";

/**
 * How far back the email digs for the daily digest. The database is refreshed
 * every 30 minutes by the ingest cron, so this is both fresher and much
 * cheaper than scanning HN live.
 */
const TOP_STORIES_WINDOW_HOURS = 72;
const WIDENED_WINDOW_DAYS = 7;
/** Small live fallback only when the database has nothing usable. */
const LIVE_FALLBACK_SCAN = 20;

const ARTICLE_STORY_SELECT = {
  externalId: true,
  title: true,
  url: true,
  text: true,
  excerpt: true,
  author: true,
  score: true,
  commentCount: true,
  publishedAt: true,
} as const;

async function fromDatabase(since: Date, limit: number) {
  const rows = await prisma.article.findMany({
    where: { sourceId: "hackernews", publishedAt: { gte: since } },
    orderBy: [{ score: "desc" }, { publishedAt: "desc" }],
    take: limit,
    select: ARTICLE_STORY_SELECT,
  });

  return rows
    .map(articleToStory)
    .filter((story): story is HackerNewsStory => story !== null);
}

/**
 * Fetches the top stories for the current digest, ordered by HN score.
 *
 * Prefers the ingested Article table (one database query, stored excerpts) so
 * a newsletter send stays well inside the Workers free-plan subrequest budget.
 * Falls back to a bounded live scan only if the database is empty.
 */
export async function fetchTopStories(limit: number = 5) {
  try {
    const recent = await fromDatabase(
      new Date(Date.now() - TOP_STORIES_WINDOW_HOURS * 3_600_000),
      limit,
    );
    if (recent.length >= limit) return recent;

    const widened = await fromDatabase(
      new Date(Date.now() - WIDENED_WINDOW_DAYS * 86_400_000),
      limit,
    );
    if (widened.length > 0) return widened;
  } catch (error) {
    console.error("Error fetching top stories from database: ", error);
  }

  try {
    const storyIds = await fetchStoryIds("top");
    const stories = await fetchStories(storyIds.slice(0, LIVE_FALLBACK_SCAN));
    return [...stories]
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
      .slice(0, limit);
  } catch (error) {
    console.error("Error fetching top stories: ", error);
    return [];
  }
}
