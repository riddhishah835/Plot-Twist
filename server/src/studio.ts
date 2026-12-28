import { DurableObject } from 'cloudflare:workers';
import { contentProblems, menuOf, sameShape, type Content, type Menu } from '@plot-twist/shared';
import { DEFAULTS, upToDate } from './defaults.ts';
import type { Env } from './index.ts';
import { Limiter } from './limiter.ts';

interface Version {
  version: number;
  at: number;
  content: Content;
}

const SESSION_MS = 12 * 60 * 60 * 1000;
const VERSIONS_KEPT = 30;
const MAX_GIFS = 200;

export interface StudioView {
  draft: Content;
  problems: string[];
  /** Whether the draft differs from what players get. */
  changed: boolean;
  live: number;
  versions: { version: number; at: number }[];
}

/** Holds the game's content: the live version, older ones and the admin's unpublished draft. */
export class Studio extends DurableObject<Env> {
  #wrongPasswords = new Limiter(5);
  /** Guesses from everywhere together, in case someone uses many addresses. */
  #allWrongPasswords = new Limiter(30);

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS gifs (id TEXT PRIMARY KEY, data BLOB NOT NULL) WITHOUT ROWID');
  }

  /** The content players get, or null when the asker already has it. */
  live(known: number): { version: number; content: Content } | null {
    const { version, content } = this.#live();
    return version === known ? null : { version, content };
  }

  /** What hosts can choose from before their room exists. */
  menu(): Menu {
    return menuOf(this.#live().content);
  }

  draft(): Content {
    const saved = this.ctx.storage.kv.get<Content>('draft');
    return saved ? upToDate(saved) : this.#live().content;
  }

  async signIn(password: string, visitor: string): Promise<{ token: string } | { problem: 'off' | 'wrong' | 'slow-down' }> {
    const expected = this.env.ADMIN_PASSWORD;
    if (!expected || expected.length < 12) return { problem: 'off' };
    if (this.#wrongPasswords.isOver(visitor, false) || this.#allWrongPasswords.isOver('everyone', false)) return { problem: 'slow-down' };
    // Comparing hashes gives nothing away about how close a guess was.
    const real = await digest(expected);
    if ((await digest(password)) !== real) {
      this.#wrongPasswords.isOver(visitor, true);
      this.#allWrongPasswords.isOver('everyone', true);
      return { problem: 'wrong' };
    }
    const token = crypto.randomUUID() + crypto.randomUUID();
    // The password is part of the session, so changing it signs everyone out.
    this.ctx.storage.kv.put('session', [...this.#sessions(), { token, until: Date.now() + SESSION_MS, password: real }].slice(-10));
    return { token };
  }

  async isSignedIn(token: string): Promise<boolean> {
    const password = await digest(this.env.ADMIN_PASSWORD ?? '');
    return this.#sessions().some((s) => s.token === token && s.password === password);
  }

  view(): StudioView {
    const draft = this.draft();
    const live = this.#live();
    return {
      draft, problems: contentProblems(draft), changed: JSON.stringify(draft) !== JSON.stringify(live.content), live: live.version,
      versions: this.#versions().map(({ version, at }) => ({ version, at })),
    };
  }

  saveDraft(content: unknown): StudioView | null {
    // Only the shape is checked here. A draft may have problems while it is being written.
    if (!sameShape(content, DEFAULTS)) return null;
    this.ctx.storage.kv.put('draft', content);
    return this.view();
  }

  /** Makes the draft live from the next cup. Refused while it has problems. */
  publish(): StudioView {
    const content = this.draft();
    if (contentProblems(content).length === 0) this.#release(content);
    return this.view();
  }

  /** Goes back to an older version by publishing it again, so nothing is lost. */
  restore(version: number): StudioView {
    const old = version === 0 ? DEFAULTS : this.ctx.storage.kv.get<Version>(`version:${version}`)?.content;
    if (old) this.#release(upToDate(old));
    return this.view();
  }

  addGif(name: string, data: ArrayBuffer): StudioView | null {
    const draft = this.draft();
    if (draft.gifs.length >= MAX_GIFS) return null;
    const id = crypto.randomUUID();
    this.ctx.storage.sql.exec('INSERT INTO gifs (id, data) VALUES (?, ?)', id, data);
    this.ctx.storage.kv.put('draft', { ...draft, gifs: [...draft.gifs, { id, name, theme: '' }] });
    return this.view();
  }

  gif(id: string): ArrayBuffer | null {
    return this.ctx.storage.sql.exec<{ data: ArrayBuffer }>('SELECT data FROM gifs WHERE id = ?', id).toArray()[0]?.data ?? null;
  }

  #release(content: Content): void {
    const version = this.#live().version + 1;
    this.ctx.storage.kv.put(`version:${version}`, { version, at: Date.now(), content } satisfies Version);
    this.ctx.storage.kv.put('live', version);
    this.ctx.storage.kv.delete('draft');
    const versions = this.#versions();
    for (const old of versions.slice(VERSIONS_KEPT)) this.ctx.storage.kv.delete(`version:${old.version}`);
    // GIFs that no kept version uses are gone for good.
    const kept = new Set(versions.slice(0, VERSIONS_KEPT).flatMap((v) => v.content.gifs.map((g) => g.id)));
    for (const { id } of this.ctx.storage.sql.exec<{ id: string }>('SELECT id FROM gifs').toArray()) {
      if (!kept.has(id)) this.ctx.storage.sql.exec('DELETE FROM gifs WHERE id = ?', id);
    }
  }

  #live(): { version: number; content: Content } {
    const version = this.ctx.storage.kv.get<number>('live') ?? 0;
    const saved = this.ctx.storage.kv.get<Version>(`version:${version}`);
    return saved ? { version, content: upToDate(saved.content) } : { version: 0, content: DEFAULTS };
  }

  /** Newest first. */
  #versions(): Version[] {
    return [...this.ctx.storage.kv.list<Version>({ prefix: 'version:' })].map(([, v]) => v).sort((a, b) => b.version - a.version);
  }

  #sessions(): { token: string; until: number; password: string }[] {
    const all = this.ctx.storage.kv.get<{ token: string; until: number; password: string }[]>('session') ?? [];
    return all.filter((s) => s.until > Date.now());
  }
}

async function digest(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
