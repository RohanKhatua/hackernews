import { describe, expect, test } from "bun:test";
import {
  addTitleToProfile,
  buildIdf,
  cachedTitleTerms,
  termMatchScore,
  titleTerms,
  topTermReasons,
} from "@/lib/recommendation-scoring";

const keys = (title: string) => titleTerms(title).map((term) => term.key);

/** A profile built from titles the reader opened, each with weight 2 (a read). */
function profileFrom(titles: string[]) {
  const terms = new Map<string, number>();
  for (const title of titles) addTitleToProfile(terms, title, 2);
  return terms;
}

// Titles from the Dec 14 recommendation email, whose reasons read
// "matches years, for", "matches time, and", "matches you", "matches years, has".
const EMAIL_TITLES = [
  "France bill would jail Monero and crypto-mixer users for five years",
  "Memory safe C and C++, checked at compile time",
  "Ask HN: What are you optimistic about?",
  "Seagate has sold out all of next years HDD supply, raising prices to test demand",
  "Alpöge claims proofs for ABC, Vojta, and other major number theory conjectures",
];

const FILLER = ["for", "and", "you", "has", "years", "time", "the", "what"];

describe("titleTerms", () => {
  test("drops filler words from every title in the Dec 14 email", () => {
    for (const title of EMAIL_TITLES) {
      for (const word of FILLER) {
        expect(keys(title)).not.toContain(word);
      }
    }
  });

  test("keeps meaningful words and two-word phrases", () => {
    const terms = keys("Memory safe C and C++, checked at compile time");
    expect(terms).toContain("memory");
    expect(terms).toContain("memory safe");
    expect(terms).toContain("c++");
    expect(terms).toContain("compile");
  });

  test("filler words break phrases instead of joining across them", () => {
    const terms = keys("Rust for the web");
    expect(terms).toEqual(["rust", "web"]);
  });

  test("merges plural variants", () => {
    expect(keys("Compilers")).toEqual(["compiler"]);
    expect(keys("Compiler")).toEqual(["compiler"]);
  });

  test("keeps symbol tech terms whole", () => {
    expect(keys("Node.js and C# interop")).toEqual(
      expect.arrayContaining(["node.js", "c#", "interop"]),
    );
  });

  test("phrases never span punctuation", () => {
    const terms = keys("Proofs for ABC, Vojta, and other conjectures");
    expect(terms).toContain("abc");
    expect(terms).toContain("vojta");
    expect(terms).not.toContain("abc vojta");
  });

  test("folds accents so names still match", () => {
    expect(keys("Alpöge claims proofs")).toContain("alpoge");
  });

  test("lists each term once", () => {
    expect(keys("Rust rust Rust")).toEqual(["rust", "rust rust"]);
  });

  test("a title of only filler words has no terms", () => {
    expect(titleTerms("What are you doing for the next few years?")).toEqual([]);
  });
});

describe("matching a reader's profile", () => {
  // A reader who opened these stories. Filler words appear in all of them,
  // which is what made "for" and "and" their top "interests" before.
  const profile = profileFrom([
    "Show HN: A Rust compiler for the web, and what we learned",
    "Writing a garbage collector in Rust for fun and profit",
    "Why you should care about memory safety, and how Rust gets there",
    "Postgres query planning for the rest of us",
  ]);

  const candidates = [
    "France bill would jail Monero and crypto-mixer users for five years",
    "Ask HN: What are you optimistic about?",
    "Memory safety in Rust and C++, checked at compile time",
    "A tour of the Postgres query planner",
  ].map((title) => ({ title, terms: titleTerms(title) }));
  const idf = buildIdf(candidates.map((candidate) => candidate.terms));
  const score = (title: string) =>
    termMatchScore(
      profile,
      candidates.find((candidate) => candidate.title === title)!.terms,
      idf,
    );

  test("filler-only overlap scores zero", () => {
    expect(
      score("France bill would jail Monero and crypto-mixer users for five years"),
    ).toBe(0);
    expect(score("Ask HN: What are you optimistic about?")).toBe(0);
  });

  test("topical overlap scores above zero", () => {
    const rust = score("Memory safety in Rust and C++, checked at compile time");
    const postgres = score("A tour of the Postgres query planner");
    expect(rust).toBeGreaterThan(0);
    expect(postgres).toBeGreaterThan(0);
  });

  test("reasons name topics, never filler words", () => {
    const rust = candidates.find((candidate) =>
      candidate.title.startsWith("Memory safety"),
    )!;
    const reasons = topTermReasons(profile, rust.terms, idf);

    expect(reasons.length).toBeGreaterThan(0);
    expect(reasons.length).toBeLessThanOrEqual(2);
    for (const reason of reasons) {
      for (const word of reason.split(" ")) {
        expect(FILLER).not.toContain(word);
      }
    }
    // The phrase is shown instead of repeating its words on their own.
    expect(reasons).toContain("memory safety");
    expect(reasons).not.toContain("memory");
  });

  test("a story with only filler overlap gets no 'matches' reason", () => {
    const filler = candidates.find((candidate) =>
      candidate.title.startsWith("Ask HN"),
    )!;
    expect(topTermReasons(profile, filler.terms, idf)).toEqual([]);
  });
});

describe("buildIdf", () => {
  test("terms in every title count for less than rare ones", () => {
    const titles = [
      "Google ships Rust compiler",
      "Google cloud outage",
      "Google search changes",
      "Zig allocator internals",
    ].map(titleTerms);
    const idf = buildIdf(titles);

    expect(idf("google")).toBeLessThan(idf("zig"));
    expect(idf("zig")).toBeGreaterThan(0);
    expect(idf("zig")).toBeLessThanOrEqual(1);
  });

  test("a common term matched by the reader adds less than a rare one", () => {
    const titles = [
      "Google ships Rust compiler",
      "Google cloud outage",
      "Google search changes",
      "Zig allocator internals",
    ].map(titleTerms);
    const idf = buildIdf(titles);
    const profile = new Map([
      ["google", 10],
      ["zig", 10],
    ]);

    const common = termMatchScore(profile, titleTerms("Google cloud outage"), idf);
    const rare = termMatchScore(
      profile,
      titleTerms("Zig allocator internals"),
      idf,
    );
    expect(common).toBeLessThan(rare);
  });

  test("unseen terms and empty sets weigh fully", () => {
    expect(buildIdf([])("anything")).toBe(1);
    expect(buildIdf([titleTerms("Rust")])("zig")).toBe(1);
  });
});

describe("cachedTitleTerms", () => {
  test("returns the same terms as titleTerms", () => {
    for (const title of EMAIL_TITLES) {
      expect(cachedTitleTerms(title)).toEqual(titleTerms(title));
    }
  });

  test("tokenizes a title once", () => {
    const title = "Zig 0.15 ships an incremental compiler";
    expect(cachedTitleTerms(title)).toBe(cachedTitleTerms(title));
  });
});
