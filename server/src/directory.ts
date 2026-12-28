import { DurableObject } from 'cloudflare:workers';
import { ROOM_WORDS } from '@plot-twist/shared';
import type { Env } from './index.ts';
import { Limiter } from './limiter.ts';

/** Cloudflare's free plan stops live rooms after this many requests in a UTC day. */
const FREE_REQUESTS = 100_000;
/** New rooms pause here, so games already running can finish. */
const PAUSE_AT = 0.9;

/**
 * The single list of which code belongs to which room. Every game gets a fresh
 * room even when a word is reused, so a room always runs near its own host.
 */
export class Directory extends DurableObject<Env> {
  #wrongCodes = new Limiter(12);
  #newRooms = new Limiter(10);

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS codes (code TEXT PRIMARY KEY, room_id TEXT NOT NULL) WITHOUT ROWID');
  }

  claim(roomId: string, visitor: string): { code: string } | { problem: 'slow-down' | 'busy' } {
    if (this.#newRooms.isOver(visitor, true)) return { problem: 'slow-down' };
    const used = new Set(this.ctx.storage.sql.exec<{ code: string }>('SELECT code FROM codes').toArray().map((r) => r.code));
    const free = ROOM_WORDS.filter((word) => !used.has(word));
    const code = free[Math.floor(Math.random() * free.length)];
    if (!code || this.usage().share >= PAUSE_AT) return { problem: 'busy' };
    this.ctx.storage.sql.exec('INSERT INTO codes (code, room_id) VALUES (?, ?)', code, roomId);
    return { code };
  }

  find(code: string, visitor: string): { roomId: string } | { problem: 'slow-down' | 'no-room' } {
    // Only wrong tries count, so a whole party on one Wi-Fi can join together.
    if (this.#wrongCodes.isOver(visitor, false)) return { problem: 'slow-down' };
    const row = this.ctx.storage.sql.exec<{ room_id: string }>('SELECT room_id FROM codes WHERE code = ?', code).toArray()[0];
    if (row) return { roomId: row.room_id };
    this.#wrongCodes.isOver(visitor, true);
    return { problem: 'no-room' };
  }

  release(code: string, roomId: string): void {
    this.ctx.storage.sql.exec('DELETE FROM codes WHERE code = ? AND room_id = ?', code, roomId);
  }

  /** Rooms report what they have used now and then, so this is a close estimate. */
  spend(requests: number): void {
    const { day, requests: before } = this.#today();
    this.ctx.storage.kv.put('usage', { day, requests: before + requests });
  }

  usage(): { requests: number; limit: number; share: number; rooms: number } {
    const { requests } = this.#today();
    const rooms = this.ctx.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM codes').one().n;
    return { requests: Math.round(requests), limit: FREE_REQUESTS, share: requests / FREE_REQUESTS, rooms };
  }

  #today(): { day: string; requests: number } {
    const day = new Date().toISOString().slice(0, 10);
    const saved = this.ctx.storage.kv.get<{ day: string; requests: number }>('usage');
    return saved?.day === day ? saved : { day, requests: 0 };
  }
}
