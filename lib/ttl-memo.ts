/**
 * Keeps the result of an async load for a fixed time, per Worker isolate.
 *
 * Module-level state lives as long as the isolate, which on Cloudflare serves
 * many requests in a row. Callers that arrive while a load is running share it,
 * and a failed load is forgotten so the next call tries again.
 */
export type TtlMemo<T> = {
  get(): Promise<T>;
  /** Drops the stored value, so the next `get` loads again. */
  clear(): void;
};

export function createTtlMemo<T>(
  ttlMs: number,
  load: () => Promise<T>,
  now: () => number = Date.now,
): TtlMemo<T> {
  let entry: { loadedAt: number; value: Promise<T> } | null = null;

  return {
    get() {
      const time = now();
      if (entry && time - entry.loadedAt < ttlMs) return entry.value;

      const value = load();
      const current = { loadedAt: time, value };
      entry = current;
      value.catch(() => {
        if (entry === current) entry = null;
      });
      return value;
    },
    clear() {
      entry = null;
    },
  };
}
