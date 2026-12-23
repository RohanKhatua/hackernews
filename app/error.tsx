"use client";

import Link from "next/link";

/**
 * Shown when a page can't load, usually because the database or Hacker News
 * didn't answer. The edge cache sends this with a 503 and Retry-After (see
 * lib/edge-cache.ts) when it has no earlier copy of the page to serve instead.
 */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="container max-w-5xl flex-1 px-4 py-16 sm:px-6">
      <h1 className="text-2xl font-semibold">This page couldn&apos;t load right now</h1>
      <p className="mt-3 text-muted-foreground">
        Part of the site is taking a short break. The front page still works, and this page
        should be back soon.
      </p>
      <div className="mt-6 flex gap-3">
        <Link
          href="/"
          className="rounded-full border-[1.5px] border-foreground px-3.5 py-1.5 text-sm font-semibold text-foreground no-underline"
        >
          Go to the front page
        </Link>
        <button
          type="button"
          onClick={reset}
          className="rounded-full border-[1.5px] border-border px-3.5 py-1.5 text-sm font-semibold text-foreground hover:border-foreground"
        >
          Try again
        </button>
      </div>
    </main>
  );
}
