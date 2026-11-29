import { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/db";
import { cachedArticleExcerpt } from "@/lib/excerpts";
import { getStoryDomain } from "@/lib/hn";
import { extractKeywords, type ExtractedKeyword } from "@/lib/keywords";
import { providers as allProviders } from "@/lib/sources/registry";
import { buildArticleSlug, shortHash, slugify } from "@/lib/sources/slug";
import type { NewsCategory, NewsItem, NewsProvider } from "@/lib/sources/types";

const EXCERPT_CONCURRENCY = 5;
/**
 * Cap uncached excerpt fetches per invocation. Each one is a Worker
 * subrequest, and every source/category is invoked separately by the cron
 * worker, so this keeps one chunk inside the Workers subrequest budget.
 * Items that miss out are filled in on a later run.
 */
const MAX_EXCERPTS_PER_RUN = 5;
const LINK_INSERT_CHUNK = 1000;

export interface IngestionSummary {
  providerId: string;
  category: NewsCategory;
  fetched: number;
  upserted: number;
  keywords: number;
  errors: string[];
}

export interface RunIngestionOptions {
  sourceIds?: string[];
  categories?: NewsCategory[];
  limitPerCategory?: number;
}

export interface RunIngestionResult {
  summaries: IngestionSummary[];
  durationMs: number;
  ok: boolean;
}

interface PreparedItem {
  item: NewsItem;
  excerpt?: string;
  domain?: string;
  slug: string;
  keywords: ExtractedKeyword[];
}

interface PreparedBatch {
  summary: IngestionSummary;
  keywordIds: string[];
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await fn(items[index]);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => worker()),
  );
  return results;
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Loads excerpts already stored for these articles so we only re-fetch article
 * meta descriptions for genuinely new items.
 */
async function loadExistingArticles(
  sourceId: string,
  externalIds: string[],
): Promise<{ ids: Set<string>; excerpts: Map<string, string> }> {
  const rows = await prisma.article.findMany({
    where: { sourceId, externalId: { in: externalIds } },
    select: { externalId: true, excerpt: true },
  });

  const ids = new Set<string>();
  const excerpts = new Map<string, string>();
  for (const row of rows) {
    ids.add(row.externalId);
    if (row.excerpt) excerpts.set(row.externalId, row.excerpt);
  }
  return { ids, excerpts };
}

async function prepareItems(
  items: NewsItem[],
  existingExcerpts: Map<string, string>,
): Promise<PreparedItem[]> {
  let excerptBudget = MAX_EXCERPTS_PER_RUN;

  return mapWithConcurrency(items, EXCERPT_CONCURRENCY, async (item) => {
    let excerpt = item.excerpt ?? existingExcerpts.get(item.externalId);

    // Only fetch when we have never stored one for this article.
    if (!excerpt && item.url && excerptBudget > 0) {
      excerptBudget -= 1;
      excerpt = (await cachedArticleExcerpt(item.url)) ?? undefined;
    }

    return {
      item,
      excerpt,
      domain: getStoryDomain(item.url) ?? undefined,
      slug: buildArticleSlug(item.title, item.sourceId, item.externalId),
      keywords: extractKeywords({
        title: item.title,
        text: item.text,
        excerpt: excerpt ?? item.excerpt,
        tags: item.tags,
      }),
    };
  });
}

/** Inserts only articles we have not seen before (one round trip). */
async function insertNewArticles(
  prepared: PreparedItem[],
  existingIds: Set<string>,
  category: NewsCategory,
): Promise<void> {
  const missing = prepared.filter(
    (entry) => !existingIds.has(entry.item.externalId),
  );
  if (missing.length === 0) return;

  await prisma.article.createMany({
    data: missing.map(({ item, excerpt, domain, slug }) => ({
      sourceId: item.sourceId,
      externalId: item.externalId,
      slug,
      title: item.title,
      url: item.url,
      text: item.text,
      excerpt,
      author: item.author,
      sourceLabel: item.sourceLabel,
      domain,
      categories: [category],
      score: item.score,
      commentCount: item.commentCount,
      publishedAt: item.createdAt,
    })),
    // A concurrent ingest chunk may have inserted some of these already.
    skipDuplicates: true,
  });
}

/**
 * Refreshes mutable fields (score, comments, title, ...) for every article in
 * the batch with a single statement, and merges the feed category into the
 * existing category list. Rows with nothing new are left untouched.
 */
async function updateArticles(
  sourceId: string,
  prepared: PreparedItem[],
  category: NewsCategory,
): Promise<void> {
  if (prepared.length === 0) return;

  const values = prepared.map(({ item, excerpt, domain }) =>
    Prisma.sql`(
      ${sourceId}::text,
      ${item.externalId}::text,
      ${item.title}::text,
      ${item.url ?? null}::text,
      ${item.text ?? null}::text,
      ${item.author ?? null}::text,
      ${item.sourceLabel ?? null}::text,
      ${domain ?? null}::text,
      ${item.score ?? null}::int,
      ${item.commentCount ?? null}::int,
      ${item.createdAt}::timestamptz,
      ${excerpt ?? null}::text,
      ${category}::text
    )`,
  );

  await prisma.$executeRaw(Prisma.sql`
    UPDATE "Article" AS a
    SET
      title = v.title,
      url = v.url,
      text = v.text,
      author = v.author,
      "sourceLabel" = v."sourceLabel",
      domain = v.domain,
      score = v.score,
      "commentCount" = v."commentCount",
      "publishedAt" = v."publishedAt",
      excerpt = COALESCE(a.excerpt, v.excerpt),
      categories = ARRAY(SELECT DISTINCT unnest(a.categories || ARRAY[v.category])),
      "updatedAt" = now()
    FROM (VALUES ${Prisma.join(values)}) AS v(
      "sourceId", "externalId", title, url, text, author, "sourceLabel", "domain",
      score, "commentCount", "publishedAt", excerpt, category
    )
    WHERE a."sourceId" = v."sourceId"
      AND a."externalId" = v."externalId"
      AND (
        (
          a.title, a.url, a.text, a.author, a."sourceLabel", a.domain,
          a.score, a."commentCount", a."publishedAt"
        ) IS DISTINCT FROM (
          v.title, v.url, v.text, v.author, v."sourceLabel", v.domain,
          v.score, v."commentCount", v."publishedAt"
        )
        OR NOT (v.category = ANY(a.categories))
        OR (a.excerpt IS NULL AND v.excerpt IS NOT NULL)
      )
  `);
}

async function loadArticleIds(
  sourceId: string,
  externalIds: string[],
): Promise<Map<string, string>> {
  const rows = await prisma.article.findMany({
    where: { sourceId, externalId: { in: externalIds } },
    select: { id: true, externalId: true },
  });
  return new Map(rows.map((row) => [row.externalId, row.id]));
}

/**
 * Resolves every keyword term in the batch to an id using at most three
 * queries (lookup, create, re-read) instead of one lookup per article/term.
 */
async function resolveKeywordIds(terms: string[]): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  const uniqueTerms = Array.from(new Set(terms));
  if (uniqueTerms.length === 0) return ids;

  const existing = await prisma.keyword.findMany({
    where: { term: { in: uniqueTerms } },
    select: { id: true, term: true },
  });
  for (const keyword of existing) ids.set(keyword.term, keyword.id);

  const missing = uniqueTerms.filter((term) => !ids.has(term));
  if (missing.length === 0) return ids;

  const candidates = missing.map((term) => ({
    term,
    base: slugify(term) || "topic",
  }));

  // Only terms get a unique constraint on `term`; slugs collide when different
  // terms normalize to the same string, so disambiguate before inserting.
  const taken = await prisma.keyword.findMany({
    where: { slug: { in: candidates.map((candidate) => candidate.base) } },
    select: { slug: true },
  });
  const usedSlugs = new Set(taken.map((row) => row.slug));

  const rows = candidates.map(({ term, base }) => {
    let slug = base;
    if (usedSlugs.has(slug)) slug = `${base}-${shortHash(term)}`;
    let attempt = 1;
    while (usedSlugs.has(slug)) {
      slug = `${base}-${shortHash(term)}-${attempt++}`;
    }
    usedSlugs.add(slug);
    return { term, slug };
  });

  await prisma.keyword.createMany({ data: rows, skipDuplicates: true });

  const created = await prisma.keyword.findMany({
    where: { term: { in: missing } },
    select: { id: true, term: true },
  });
  for (const keyword of created) ids.set(keyword.term, keyword.id);

  return ids;
}

/** Replaces all keyword links for the batch in two (chunked) statements. */
async function replaceKeywordLinks(
  articleIds: string[],
  links: Array<{ articleId: string; keywordId: string; weight: number }>,
): Promise<void> {
  if (articleIds.length === 0) return;

  await prisma.articleKeyword.deleteMany({
    where: { articleId: { in: articleIds } },
  });

  for (const linksChunk of chunk(links, LINK_INSERT_CHUNK)) {
    await prisma.articleKeyword.createMany({
      data: linksChunk,
      skipDuplicates: true,
    });
  }
}

/**
 * Recomputes article counts for the keywords this run touched, and drops any
 * that ended up orphaned. One statement instead of count+update per keyword.
 */
async function recountKeywords(keywordIds: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(keywordIds));
  if (uniqueIds.length === 0) return;

  const idList = Prisma.join(uniqueIds);

  await prisma.$executeRaw(Prisma.sql`
    WITH counts AS (
      SELECT k.id, COUNT(ak."articleId")::int AS cnt
      FROM "Keyword" k
      LEFT JOIN "ArticleKeyword" ak ON ak."keywordId" = k.id
      WHERE k.id IN (${idList})
      GROUP BY k.id
    )
    UPDATE "Keyword" k
    SET "articleCount" = counts.cnt
    FROM counts
    WHERE k.id = counts.id
      AND k."articleCount" IS DISTINCT FROM counts.cnt
  `);

  await prisma.$executeRaw(Prisma.sql`
    DELETE FROM "Keyword" k
    WHERE k.id IN (${idList})
      AND NOT EXISTS (
        SELECT 1 FROM "ArticleKeyword" ak WHERE ak."keywordId" = k.id
      )
  `);
}

async function ingestBatch(
  provider: NewsProvider,
  category: NewsCategory,
  limit: number,
): Promise<PreparedBatch> {
  const summary: IngestionSummary = {
    providerId: provider.id,
    category,
    fetched: 0,
    upserted: 0,
    keywords: 0,
    errors: [],
  };

  let items: NewsItem[] = [];
  try {
    items = await provider.getStories(category, { limit });
    summary.fetched = items.length;
  } catch (error) {
    summary.errors.push(`fetch: ${String(error)}`);
    return { summary, keywordIds: [] };
  }

  if (items.length === 0) return { summary, keywordIds: [] };

  const externalIds = items.map((item) => item.externalId);

  try {
    const existing = await loadExistingArticles(provider.id, externalIds);
    const prepared = await prepareItems(items, existing.excerpts);

    await insertNewArticles(prepared, existing.ids, category);
    await updateArticles(provider.id, prepared, category);

    const idByExternal = await loadArticleIds(provider.id, externalIds);
    const keywordIds = await resolveKeywordIds(
      prepared.flatMap((entry) => entry.keywords.map((keyword) => keyword.term)),
    );

    const links: Array<{ articleId: string; keywordId: string; weight: number }> = [];
    for (const entry of prepared) {
      const articleId = idByExternal.get(entry.item.externalId);
      if (!articleId) continue;
      for (const keyword of entry.keywords) {
        const keywordId = keywordIds.get(keyword.term);
        if (keywordId) {
          links.push({ articleId, keywordId, weight: keyword.weight });
        }
      }
    }

    await replaceKeywordLinks(
      Array.from(idByExternal.values()),
      links,
    );

    summary.upserted = prepared.length;
    summary.keywords = links.length;

    return { summary, keywordIds: Array.from(keywordIds.values()) };
  } catch (error) {
    summary.errors.push(`batch: ${String(error)}`);
    return { summary, keywordIds: [] };
  }
}

export async function ingestProviderCategory(
  provider: NewsProvider,
  category: NewsCategory,
  limit: number,
): Promise<IngestionSummary> {
  return (await ingestBatch(provider, category, limit)).summary;
}

export async function runIngestion(
  options: RunIngestionOptions = {},
): Promise<RunIngestionResult> {
  const startedAt = Date.now();
  const limit = options.limitPerCategory ?? 30;

  const selected = allProviders.filter(
    (provider) =>
      !options.sourceIds?.length || options.sourceIds.includes(provider.id),
  );

  const touchedKeywordIds = new Set<string>();

  const summaries = await Promise.all(
    selected.map(async (provider) => {
      const categories = provider.categories.filter(
        (category) =>
          !options.categories?.length || options.categories.includes(category),
      );

      const providerSummaries: IngestionSummary[] = [];
      // Categories run sequentially per provider to stay polite to the APIs
      // and to keep the subrequest count of one invocation predictable.
      for (const category of categories) {
        const { summary, keywordIds } = await ingestBatch(
          provider,
          category,
          limit,
        );
        providerSummaries.push(summary);
        for (const id of keywordIds) touchedKeywordIds.add(id);
      }
      return providerSummaries;
    }),
  );

  const flat = summaries.flat();

  try {
    await recountKeywords(Array.from(touchedKeywordIds));
  } catch (error) {
    console.error("Failed to recount keywords:", error);
  }

  return {
    summaries: flat,
    durationMs: Date.now() - startedAt,
    ok: flat.every((summary) => summary.errors.length === 0),
  };
}
