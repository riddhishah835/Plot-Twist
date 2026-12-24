import { DurableObject } from 'cloudflare:workers';
import { ROOM_WORDS } from '@plot-twist/shared';
import type { Env } from './index.ts';

const LIMITS = {
  wrongCode: { max: 12, windowMs: 60_000 },
  newRoom: { max: 10, windowMs: 60_000 },
};

/**
 * The single list of which code belongs to which room. Every game gets a fresh
 * room even when a word is reused, so a room always runs near its own host.
 */
export class Directory extends DurableObject<Env> {
  #attempts = new Map<string, { since: number; count: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS codes (code TEXT PRIMARY KEY, room_id TEXT NOT NULL) WITHOUT ROWID');
  }

  claim(roomId: string, visitor: string): { code: string } | { problem: 'slow-down' | 'busy' } {
    if (this.#overLimit('newRoom', visitor, true)) return { problem: 'slow-down' };
    const used = new Set(this.ctx.storage.sql.exec<{ code: string }>('SELECT code FROM codes').toArray().map((r) => r.code));
    const free = ROOM_WORDS.filter((word) => !used.has(word));
    const code = free[Math.floor(Math.random() * free.length)];
    if (!code) return { problem: 'busy' };
    this.ctx.storage.sql.exec('INSERT INTO codes (code, room_id) VALUES (?, ?)', code, roomId);
    return { code };
  }

  find(code: string, visitor: string): { roomId: string } | { problem: 'slow-down' | 'no-room' } {
    // Only wrong tries count, so a whole party on one Wi-Fi can join together.
    if (this.#overLimit('wrongCode', visitor, false)) return { problem: 'slow-down' };
    const row = this.ctx.storage.sql.exec<{ room_id: string }>('SELECT room_id FROM codes WHERE code = ?', code).toArray()[0];
    if (row) return { roomId: row.room_id };
    this.#overLimit('wrongCode', visitor, true);
    return { problem: 'no-room' };
  }

  release(code: string, roomId: string): void {
    this.ctx.storage.sql.exec('DELETE FROM codes WHERE code = ? AND room_id = ?', code, roomId);
  }

  #overLimit(kind: keyof typeof LIMITS, visitor: string, count: boolean): boolean {
    const { max, windowMs } = LIMITS[kind];
    const now = Date.now();
    if (this.#attempts.size > 5_000) {
      for (const [key, seen] of this.#attempts) if (now - seen.since > windowMs) this.#attempts.delete(key);
    }
    const key = `${kind}:${visitor}`;
    let seen = this.#attempts.get(key);
    if (!seen || now - seen.since > windowMs) {
      seen = { since: now, count: 0 };
      if (count) this.#attempts.set(key, seen);
    }
    if (seen.count >= max) return true;
    if (count) seen.count++;
    return false;
  }
}
