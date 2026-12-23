import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { JOBS, isNewsletterRetryTick } from "./worker.js";

const wranglerCrons = JSON.parse(
  readFileSync(new URL("./wrangler.toml", import.meta.url), "utf8").match(
    /crons\s*=\s*(\[[^\]]*\])/,
  )[1],
);

describe("cron schedule", () => {
  test("every job in worker.js has a trigger in wrangler.toml and back", () => {
    expect(Object.keys(JOBS).sort()).toEqual([...wranglerCrons].sort());
  });

  test("ingest runs every 3 hours, including the daily send's 01:30 slot", () => {
    const ingest = Object.entries(JOBS).find(([, path]) => path === "/api/cron/ingest");
    expect(ingest?.[0]).toBe("30 1-22/3 * * *");
  });

  test("the newsletter retry rides only the 04:30 UTC ingest tick", () => {
    const ticks = [1, 4, 7, 10, 13, 16, 19, 22].map((hour) =>
      Date.UTC(2026, 11, 24, hour, 30),
    );
    expect(ticks.filter(isNewsletterRetryTick).map((t) => new Date(t).getUTCHours())).toEqual([4]);
  });
});
