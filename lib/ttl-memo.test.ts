import { describe, expect, test } from "bun:test";
import { createTtlMemo } from "@/lib/ttl-memo";

describe("createTtlMemo", () => {
  test("loads once while the value is fresh", async () => {
    let clock = 0;
    let loads = 0;
    const memo = createTtlMemo(1_000, async () => ++loads, () => clock);

    expect(await memo.get()).toBe(1);
    clock = 999;
    expect(await memo.get()).toBe(1);
    expect(loads).toBe(1);
  });

  test("loads again once the value is stale", async () => {
    let clock = 0;
    let loads = 0;
    const memo = createTtlMemo(1_000, async () => ++loads, () => clock);

    await memo.get();
    clock = 1_000;
    expect(await memo.get()).toBe(2);
  });

  test("callers during a load share it", async () => {
    let loads = 0;
    let release: (value: number) => void = () => {};
    const memo = createTtlMemo(1_000, () => {
      loads += 1;
      return new Promise<number>((resolve) => {
        release = resolve;
      });
    });

    const first = memo.get();
    const second = memo.get();
    release(7);
    expect(await Promise.all([first, second])).toEqual([7, 7]);
    expect(loads).toBe(1);
  });

  test("forgets a failed load", async () => {
    let loads = 0;
    const memo = createTtlMemo(1_000, async () => {
      loads += 1;
      if (loads === 1) throw new Error("database down");
      return loads;
    });

    await expect(memo.get()).rejects.toThrow("database down");
    expect(await memo.get()).toBe(2);
  });

  test("clear forces the next load", async () => {
    let loads = 0;
    const memo = createTtlMemo(1_000, async () => ++loads);

    await memo.get();
    memo.clear();
    expect(await memo.get()).toBe(2);
  });
});
