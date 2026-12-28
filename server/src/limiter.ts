/** Counts tries per visitor in memory. Forgetting them when the object sleeps is fine. */
export class Limiter {
  #seen = new Map<string, { since: number; count: number }>();
  readonly #max: number;
  readonly #windowMs: number;

  constructor(max: number, windowMs = 60_000) {
    this.#max = max;
    this.#windowMs = windowMs;
  }

  /** Whether the visitor has used up their tries. With `count`, this try is added. */
  isOver(visitor: string, count: boolean): boolean {
    const now = Date.now();
    if (this.#seen.size > 5_000) {
      for (const [key, seen] of this.#seen) if (now - seen.since > this.#windowMs) this.#seen.delete(key);
    }
    let seen = this.#seen.get(visitor);
    if (!seen || now - seen.since > this.#windowMs) {
      seen = { since: now, count: 0 };
      if (count) this.#seen.set(visitor, seen);
    }
    if (seen.count >= this.#max) return true;
    if (count) seen.count++;
    return false;
  }
}
