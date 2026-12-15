/**
 * Pure helpers that turn story titles into the terms recommendations match on,
 * and score how well a story's terms fit a reader's profile.
 *
 * Kept separate from lib/recommendations.ts (a "use server" module, which may
 * only export async functions) so it can be unit tested.
 *
 * Why this exists: the old matcher split titles on whitespace and dropped only
 * a short list of 23 words, so filler like "for", "and", "you", "has" or
 * "years" became the strongest "interests" (they appear in almost every title
 * a reader opens) and drove both the ranking and the "matches ..." reason.
 *
 * Now:
 *   - Single words must pass the same stopword lists as lib/keywords.ts
 *     (function words, HN boilerplate and generic words like "new" or "time").
 *   - Adjacent meaningful words also form a two-word phrase ("memory safety"),
 *     which counts for more than either word alone.
 *   - Plural variants merge ("compilers" and "compiler").
 *   - Each match is weighted by how rare the term is across this run's
 *     candidate titles (inverse document frequency), so a term that shows up
 *     in half the front page tells us little about a reader.
 */

import { isPhraseToken, isTopicToken, termKey } from "@/lib/keywords";

export type TitleTerm = {
  /** Merge key used for matching ("compiler" for "compilers"). */
  key: string;
  /** The words as they appear in the title, shown in "matches ..." reasons. */
  surface: string;
  /** Two-word phrases are stronger evidence than single words. */
  phrase: boolean;
};

/** How much more a matched two-word phrase counts than a single word. */
export const PHRASE_MATCH_BOOST = 1.5;

/**
 * Tokens like "c++", "c#" or "node.js" carry meaning that the plain word
 * filter would strip, so they are kept whole.
 */
function isSymbolToken(token: string): boolean {
  return /[a-z]/.test(token) && /[+#]|[a-z0-9]\.[a-z0-9]/.test(token);
}

/** Lowercased tokens of one clause, accents folded ("Alpöge" -> "alpoge"). */
function rawTokens(clause: string): string[] {
  return clause
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9+#.]+/g, " ")
    .split(" ")
    .map((token) => token.replace(/^\.+|\.+$/g, ""))
    .filter(Boolean);
}

/** Splits on punctuation so phrases never span it ("ABC, Vojta"). */
function clauses(title: string): string[] {
  return title
    .split(/[,;:!?()\[\]{}"“”/\\|]+|\s[-–—]\s|\.\s/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Meaningful terms in a title, each listed once: single words that carry topic
 * meaning on their own, plus adjacent two-word phrases. Filler words are
 * dropped and break phrases, so "Rust for the web" yields "rust" and "web"
 * but not "rust web".
 */
export function titleTerms(title: string): TitleTerm[] {
  const seen = new Set<string>();
  const terms: TitleTerm[] = [];
  const add = (term: TitleTerm) => {
    if (seen.has(term.key)) return;
    seen.add(term.key);
    terms.push(term);
  };

  const keyOf = (word: string) => (isSymbolToken(word) ? word : termKey(word));

  for (const clause of clauses(title)) {
    let previous: string | null = null;
    for (const token of rawTokens(clause)) {
      const symbol = isSymbolToken(token);
      if (!symbol && !isPhraseToken(token)) {
        previous = null;
        continue;
      }

      if (symbol || isTopicToken(token)) {
        add({ key: keyOf(token), surface: token, phrase: false });
      }

      if (previous) {
        add({
          key: `${keyOf(previous)} ${keyOf(token)}`,
          surface: `${previous} ${token}`,
          phrase: true,
        });
      }
      previous = token;
    }
  }

  return terms;
}

/**
 * Most titles are tokenized again and again: every request scores the same
 * candidate pool and rebuilds the reader's profile from up to 250 titles they
 * opened. `cachedTitleTerms` keeps each title's terms for the life of the
 * Worker isolate, up to this many titles, then starts over.
 */
const TITLE_TERMS_CACHE_LIMIT = 2_000;
const titleTermsCache = new Map<string, TitleTerm[]>();

/**
 * `titleTerms`, remembered per title. The returned array is shared between
 * callers, so treat it as read-only.
 */
export function cachedTitleTerms(title: string): TitleTerm[] {
  const hit = titleTermsCache.get(title);
  if (hit) return hit;

  if (titleTermsCache.size >= TITLE_TERMS_CACHE_LIMIT) titleTermsCache.clear();
  const terms = titleTerms(title);
  titleTermsCache.set(title, terms);
  return terms;
}

/**
 * Inverse document frequency for each term across a set of titles, scaled to
 * 0..1: a term found in one title scores near 1, a term in every title near 0.
 * Terms not seen in the set get 1.
 */
export function buildIdf(titles: TitleTerm[][]): (key: string) => number {
  const documentFrequency = new Map<string, number>();
  for (const terms of titles) {
    for (const term of terms) {
      documentFrequency.set(
        term.key,
        (documentFrequency.get(term.key) ?? 0) + 1,
      );
    }
  }

  const total = titles.length;
  const normalizer = Math.log(total + 1);
  return (key: string) => {
    const frequency = documentFrequency.get(key) ?? 0;
    if (frequency === 0 || normalizer === 0) return 1;
    return Math.max(0, Math.log((total + 1) / (frequency + 1)) / normalizer);
  };
}

/** Adds a title's terms to a profile with the given interaction weight. */
export function addTitleToProfile(
  profileTerms: Map<string, number>,
  title: string,
  amount: number,
): void {
  for (const term of cachedTitleTerms(title)) {
    profileTerms.set(term.key, (profileTerms.get(term.key) ?? 0) + amount);
  }
}

type TermMatch = { term: TitleTerm; score: number };

function termMatches(
  profileTerms: Map<string, number>,
  storyTerms: TitleTerm[],
  idf: (key: string) => number,
): TermMatch[] {
  return storyTerms
    .map((term) => ({
      term,
      score:
        (profileTerms.get(term.key) ?? 0) *
        idf(term.key) *
        (term.phrase ? PHRASE_MATCH_BOOST : 1),
    }))
    .filter((match) => match.score !== 0);
}

/** Sum of the reader's interest in each of the story's terms, rarity-weighted. */
export function termMatchScore(
  profileTerms: Map<string, number>,
  storyTerms: TitleTerm[],
  idf: (key: string) => number,
): number {
  // Runs for every candidate on every request, so it sums in place rather
  // than building the match list that `topTermReasons` needs.
  let total = 0;
  for (const term of storyTerms) {
    const interest = profileTerms.get(term.key);
    if (!interest) continue;
    total +=
      interest * idf(term.key) * (term.phrase ? PHRASE_MATCH_BOOST : 1);
  }
  return total;
}

/**
 * The strongest positive matches, for the "matches ..." reason. A word is left
 * out when a matched phrase already contains it ("memory safety", not
 * "memory safety, memory").
 */
export function topTermReasons(
  profileTerms: Map<string, number>,
  storyTerms: TitleTerm[],
  idf: (key: string) => number,
  limit = 2,
): string[] {
  const ranked = termMatches(profileTerms, storyTerms, idf)
    .filter((match) => match.score > 0)
    .sort((a, b) => b.score - a.score);

  const contains = (outer: string, inner: string) => {
    const outerWords = outer.split(" ");
    return inner.split(" ").every((word) => outerWords.includes(word));
  };

  let picked: string[] = [];
  for (const match of ranked) {
    const surface = match.term.surface;
    if (picked.some((existing) => contains(existing, surface))) continue;
    // A phrase replaces single words it contains that were picked already.
    const remaining = picked.filter((existing) => !contains(surface, existing));
    if (remaining.length >= limit) continue;
    picked = [...remaining, surface];
  }
  return picked;
}
