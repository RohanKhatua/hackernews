import { describe, expect, test } from "bun:test";
import { extractKeywords } from "@/lib/keywords";

describe("extractKeywords", () => {
  test("extracts weighted terms and drops stopwords", () => {
    const terms = extractKeywords({
      title: "Rust async runtimes compared",
      text: "Tokio and async-std are popular asynchronous runtimes for Rust.",
      limit: 5,
    });
    const names = terms.map((term) => term.term);

    expect(names).toContain("rust");
    expect(names).toContain("async");
    expect(names).not.toContain("the");
    expect(terms.length).toBeLessThanOrEqual(5);
  });

  test("sorts by descending weight", () => {
    const terms = extractKeywords({
      title: "Postgres performance tuning",
      text: "Postgres performance depends on tuning.",
    });
    const weights = terms.map((term) => term.weight);
    expect(weights).toEqual([...weights].sort((a, b) => b - a));
  });

  test("returns nothing for stopword-only input", () => {
    expect(extractKeywords({ title: "the and of to", limit: 5 })).toEqual([]);
  });

  test("respects the limit", () => {
    const terms = extractKeywords({
      title: "alpha beta gamma delta epsilon zeta eta theta",
      limit: 3,
    });
    expect(terms.length).toBeLessThanOrEqual(3);
  });
});
