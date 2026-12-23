"use server";

import { prisma } from "@/lib/db";
import {
  articleToStory,
  getStoryDomain,
  type HackerNewsStory,
} from "@/lib/hn";
import {
  addTitleToProfile,
  buildIdf,
  cachedTitleTerms,
  termMatchScore,
  topTermReasons,
  type TitleTerm,
} from "@/lib/recommendation-scoring";
import { createTtlMemo } from "@/lib/ttl-memo";

type WeightedProfile = {
  terms: Map<string, number>;
  domains: Map<string, number>;
  authors: Map<string, number>;
  seenStoryIds: Set<number>;
  dismissedStoryIds: Set<number>;
  /** Number of distinct stories behind the profile — drives cold start. */
  distinctStoryCount: number;
};

export type RecommendedStory = HackerNewsStory & {
  recommendationScore: number;
  recommendationReasons: string[];
};

/** Explicit, tunable signal weights for interaction types. */
const SIGNAL_WEIGHTS = {
  read: 2,
  like: 5,
  dismiss: -6,
} as const;

/** A profile with fewer distinct stories than this is treated as cold start. */
const COLD_START_MIN_STORIES = 5;

/**
 * Recommendation candidates come from the ingested Article table instead of a
 * live HN scan. On the Workers free plan a live scan of 300+ items per
 * subscriber blows the 50-subrequest budget, and the database is refreshed
 * every 3 hours anyway.
 */
const RECOMMENDATION_WINDOW_DAYS = 7;
const CANDIDATE_LIMIT = 500;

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

async function fetchCandidateStories(): Promise<HackerNewsStory[]> {
  const since = new Date(
    Date.now() - RECOMMENDATION_WINDOW_DAYS * 86_400_000,
  );
  const rows = await prisma.article.findMany({
    where: { sourceId: "hackernews", publishedAt: { gte: since } },
    orderBy: [{ score: "desc" }, { publishedAt: "desc" }],
    take: CANDIDATE_LIMIT,
    select: ARTICLE_STORY_SELECT,
  });

  return rows
    .map(articleToStory)
    .filter((story): story is HackerNewsStory => story !== null);
}

type CandidatePool = {
  candidates: { story: HackerNewsStory; terms: TitleTerm[] }[];
  idf: (key: string) => number;
};

/**
 * How long one Worker isolate reuses the candidate pool. The Article table only
 * changes when ingest runs (every 3 hours), so half an hour of reuse loses
 * nothing and keeps "For you" visits from waking the database.
 *
 * Without it every "For you" request read 500 articles from the database and
 * tokenized all 500 titles before scoring, which pushed a single request past
 * the free plan's 10 ms CPU limit.
 */
const CANDIDATE_POOL_TTL_MS = 30 * 60_000;

/**
 * Candidate stories with their title terms and rarity weights, built once per
 * isolate every few minutes and shared by every reader. Rarity is measured
 * across the whole pool, including stories a given reader dismissed.
 */
const candidatePool = createTtlMemo<CandidatePool>(
  CANDIDATE_POOL_TTL_MS,
  async () => {
    const stories = await fetchCandidateStories();
    const candidates = stories.map((story) => ({
      story,
      terms: cachedTitleTerms(story.title),
    }));
    return { candidates, idf: buildIdf(candidates.map(({ terms }) => terms)) };
  },
);

function bump(
  map: Map<string, number>,
  key: string | null | undefined,
  amount: number,
) {
  if (!key) return;
  map.set(key, (map.get(key) ?? 0) + amount);
}

function interactionWeight(type: "read" | "like" | "dismiss") {
  if (type === "like") return SIGNAL_WEIGHTS.like;
  if (type === "dismiss") return SIGNAL_WEIGHTS.dismiss;
  return SIGNAL_WEIGHTS.read;
}

export async function recordStoryInteraction({
  readerId,
  story,
  type,
  subscriberId,
}: {
  readerId: string;
  story: HackerNewsStory;
  type: "read" | "like" | "dismiss";
  /** Optional: pins this reader to a subscriber at write time (email clicks). */
  subscriberId?: string;
}) {
  const domain = getStoryDomain(story.url);
  const weight = interactionWeight(type);

  // The Reader row must exist before the interaction insert (FK), so this
  // is sequenced, not parallel. Cheap primary-key upsert.
  const reader = await prisma.reader.upsert({
    where: { id: readerId },
    create: { id: readerId, subscriberId },
    update: subscriberId
      ? { subscriberId, lastSeenAt: new Date() }
      : { lastSeenAt: new Date() },
  });
  void reader;

  return prisma.storyInteraction.upsert({
    where: {
      readerId_storyId_type: {
        readerId,
        storyId: story.id,
        type,
      },
    },
    create: {
      readerId,
      storyId: story.id,
      type,
      weight,
      storyTitle: story.title,
      storyUrl: story.url,
      storyBy: story.by,
      storyScore: story.score,
      storyComments: story.descendants,
      storyTime: story.time,
      domain,
    },
    update: {
      count: { increment: 1 },
      weight,
      storyTitle: story.title,
      storyUrl: story.url,
      storyBy: story.by,
      storyScore: story.score,
      storyComments: story.descendants,
      storyTime: story.time,
      domain,
    },
  });
}

async function buildProfile({
  readerId,
  subscriberId,
}: {
  readerId?: string;
  subscriberId?: string;
}): Promise<WeightedProfile> {
  // A subscriber's profile spans every Reader linked to it — each browser
  // they've subscribed or claimed from, plus their synthetic email-click
  // reader (`email:<subscriberId>`).
  const readerIds = subscriberId
    ? (
        await prisma.reader.findMany({
          where: { subscriberId },
          select: { id: true },
        })
      ).map((reader) => reader.id)
    : readerId
      ? [readerId]
      : [];

  const interactions =
    readerIds.length > 0
      ? await prisma.storyInteraction.findMany({
          where: { readerId: { in: readerIds } },
          orderBy: { updatedAt: "desc" },
          take: 250,
        })
      : [];

  const profile: WeightedProfile = {
    terms: new Map(),
    domains: new Map(),
    authors: new Map(),
    seenStoryIds: new Set(),
    dismissedStoryIds: new Set(),
    distinctStoryCount: 0,
  };

  for (const interaction of interactions) {
    const recency = Math.max(
      0.15,
      1 -
        (Date.now() - interaction.updatedAt.getTime()) /
          (1000 * 60 * 60 * 24 * 45),
    );
    const amount = interaction.weight * interaction.count * recency;

    profile.seenStoryIds.add(interaction.storyId);
    if (interaction.type === "dismiss") {
      profile.dismissedStoryIds.add(interaction.storyId);
    }

    addTitleToProfile(profile.terms, interaction.storyTitle, amount);

    bump(profile.domains, interaction.domain, amount * 1.4);
    bump(profile.authors, interaction.storyBy, amount);
  }

  profile.distinctStoryCount = profile.seenStoryIds.size;

  return profile;
}

/** Raw HN momentum: the popularity part of the score. */
function momentumScore(story: HackerNewsStory) {
  const hnScore = Math.log10((story.score ?? 0) + 10) * 1.8;
  const commentScore = Math.log10((story.descendants ?? 0) + 10);
  const ageHours = story.time ? (Date.now() / 1000 - story.time) / 3600 : 72;
  const freshness = Math.max(0, 3 - ageHours / 18);

  return hnScore + commentScore + freshness;
}

function scoreStory(
  story: HackerNewsStory,
  storyTerms: TitleTerm[],
  profile: WeightedProfile,
  idf: (key: string) => number,
  coldStart: boolean,
) {
  const domain = getStoryDomain(story.url);
  const termScore = termMatchScore(profile.terms, storyTerms, idf);
  const domainScore = domain ? (profile.domains.get(domain) ?? 0) : 0;
  const authorScore = story.by ? (profile.authors.get(story.by) ?? 0) : 0;
  const seenPenalty = profile.seenStoryIds.has(story.id) ? 8 : 0;

  const personalScore =
    termScore * 0.45 + domainScore * 0.8 + authorScore * 0.5;
  const momentum = momentumScore(story);

  // Cold start: not enough signal to trust personalization, so blend it
  // evenly with popularity instead of letting term scores swing the list.
  return coldStart
    ? (personalScore + momentum) / 2 - seenPenalty
    : personalScore + momentum - seenPenalty;
}

function recommendationReasons(
  story: HackerNewsStory,
  storyTerms: TitleTerm[],
  profile: WeightedProfile,
  idf: (key: string) => number,
) {
  const domain = getStoryDomain(story.url);
  const termMatches = topTermReasons(profile.terms, storyTerms, idf);
  const reasons = [];

  if (domain && (profile.domains.get(domain) ?? 0) > 0) {
    reasons.push(`more from ${domain}`);
  }

  if (story.by && (profile.authors.get(story.by) ?? 0) > 0) {
    reasons.push(`you read ${story.by}`);
  }

  if (termMatches.length > 0) {
    reasons.push(`matches ${termMatches.join(", ")}`);
  }

  if (reasons.length === 0) {
    reasons.push("strong HN momentum");
  }

  return reasons.slice(0, 2);
}

export async function getRecommendedStories({
  readerId,
  subscriberId,
  limit = 10,
}: {
  readerId?: string;
  subscriberId?: string;
  limit?: number;
}): Promise<{ stories: RecommendedStory[]; coldStart: boolean }> {
  const profile = await buildProfile({ readerId, subscriberId });
  const coldStart = profile.distinctStoryCount < COLD_START_MIN_STORIES;
  const { candidates, idf } = await candidatePool.get();

  // Score every candidate, but work out the "matches ..." reasons only for the
  // stories that are returned: reasons are the costliest part and don't affect
  // the order.
  const ranked = candidates
    .filter(({ story }) => !profile.dismissedStoryIds.has(story.id))
    .map((candidate) => ({
      candidate,
      score: scoreStory(candidate.story, candidate.terms, profile, idf, coldStart),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ candidate: { story, terms }, score }) => ({
      ...story,
      recommendationScore: score,
      recommendationReasons: recommendationReasons(story, terms, profile, idf),
    }));

  return { stories: ranked, coldStart };
}

export async function getRecommendedStoriesForEmail(email: string, limit = 5) {
  const subscriber = await prisma.subscriber.findUnique({ where: { email } });

  if (!subscriber) {
    const { candidates } = await candidatePool.get();
    return candidates.slice(0, limit).map(({ story }) => ({
      ...story,
      recommendationScore: story.score ?? 0,
      recommendationReasons: ["top HN story"],
    }));
  }

  const { stories } = await getRecommendedStories({
    subscriberId: subscriber.id,
    limit,
  });
  return stories;
}
