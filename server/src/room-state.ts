/**
 * The rules of a room, kept free of networking so they are easy to test.
 * Each function changes the state it is given.
 */
import {
  cleanName,
  LIMITS,
  MAX_GIFS_PER_ROOM,
  MAX_PLAYERS,
  menuOf,
  MIN_PLAYERS,
  PARTY_IDS,
  STICKERS,
  tidy,
  uniqueName,
  type ChatLine,
  type Content,
  type CupOptions,
  type GameView,
  type JoinProblem,
  type PlayMessage,
  type RoomGif,
  type RoomView,
  type Row,
} from '@plot-twist/shared';
import * as flow from './game/cup.ts';
import * as fight from './game/fight.ts';
import { standings, type CupState, type Table } from './game/state.ts';

export interface Player {
  id: string;
  /** Known only to this player's phone. It lets them back into their seat. */
  token: string;
  name: string;
  avatar: number;
  watching: boolean;
  muted: boolean;
}

export interface RoomState {
  code: string;
  roomId: string;
  createdAt: number;
  options: CupOptions;
  locked: boolean;
  phase: 'lobby' | 'game';
  game: CupState | null;
  /** Prompts this room has already seen. */
  used: string[];
  /** Whoever created the room claims the host seat with this. */
  hostToken: string;
  hostId: string | null;
  hostAwaySince: number | null;
  emptySince: number | null;
  /** In joining order, which is also the seating order. */
  players: Player[];
  /** Ids of players whose phones are connected, as of the last check. */
  online: string[];
  removedTokens: string[];
  nextAvatar: number;
  gifs: RoomGif[];
  chat: ChatLine[];
  nextLine: number;
}

export interface Timing {
  hostGraceMs: number;
  emptyRoomMs: number;
  /** 1 is normal. Tests run faster. */
  speed: number;
}

const CHAT_KEPT = 60;

/** No party lasts this long. Stops forgotten rooms holding a code forever. */
export const MAX_ROOM_AGE_MS = 24 * 60 * 60 * 1000;

export function createRoom(code: string, roomId: string, hostToken: string, options: Partial<CupOptions>, now: number): RoomState {
  return {
    code, roomId, hostToken,
    options: { cup: 'medium', theme: '', teams: false, mix: PARTY_IDS, ...options },
    createdAt: now,
    locked: false,
    phase: 'lobby',
    game: null,
    used: [],
    hostId: null,
    hostAwaySince: now,
    emptySince: now,
    players: [],
    online: [],
    removedTokens: [],
    nextAvatar: 0,
    gifs: [],
    chat: [],
    nextLine: 1,
  };
}

export type JoinResult =
  | { ok: true; player: Player }
  | { ok: false; reason: JoinProblem | 'removed' };

export function join(
  room: RoomState,
  request: { name?: string; token?: string },
  newId: () => string,
): JoinResult {
  if (request.token && room.removedTokens.includes(request.token)) return { ok: false, reason: 'removed' };

  const returning = request.token ? room.players.find((p) => p.token === request.token) : undefined;
  if (returning) return { ok: true, player: returning };

  const isCreator = request.token === room.hostToken;
  if (room.locked && !isCreator) return { ok: false, reason: 'locked' };
  if (room.players.length >= MAX_PLAYERS) return { ok: false, reason: 'full' };
  const name = cleanName(request.name ?? '');
  if (!name) return { ok: false, reason: 'need-name' };

  const player: Player = {
    id: newId(),
    token: isCreator ? room.hostToken : newId(),
    name: uniqueName(name, room.players.map((p) => p.name)),
    avatar: room.nextAvatar++,
    watching: room.phase === 'game',
    muted: false,
  };
  room.players.push(player);
  if (isCreator && room.hostId === null) room.hostId = player.id;
  return { ok: true, player };
}

export function removePlayer(room: RoomState, id: string): Player | null {
  const at = room.players.findIndex((p) => p.id === id);
  if (at < 0) return null;
  const [player] = room.players.splice(at, 1);
  return player ?? null;
}

/** The room as a game sees it. */
function tableFor(room: RoomState, content: Content): Table {
  const base = content.themes[0]!;
  return {
    players: room.players.filter((p) => !p.watching).map((p) => p.id),
    online: new Set(room.online),
    person: (id) => room.players.find((p) => p.id === id) ?? { name: 'someone', avatar: 0 },
    theme: content.themes.find((t) => t.id === room.options.theme) ?? base,
    base,
    settings: content.settings,
    twists: content.twists,
    used: room.used,
    random: Math.random,
  };
}

/** Runs something on the current cup, and keeps track of the prompts it used. */
function atTable<T>(room: RoomState, content: Content, run: (cup: CupState, table: Table) => T): T | null {
  if (!room.game) return null;
  const table = tableFor(room, content);
  const result = run(room.game, table);
  room.used = table.used;
  return result;
}

/** Newcomers join in when a game is about to start, or go on the jury as the final opens. */
function seatNewcomers(room: RoomState, content: Content): void {
  const at = room.game?.moment.at;
  if (at !== 'intro' && at !== 'final') return;
  seatWatchers(room);
  atTable(room, content, flow.seatTeams);
}

function seatWatchers(room: RoomState): void {
  for (const player of room.players) player.watching = false;
}

export function setOptions(room: RoomState, options: Partial<CupOptions>): void {
  if (room.phase !== 'lobby') return;
  // An empty mix would leave nothing to play.
  if (options.mix?.length === 0) delete options.mix;
  Object.assign(room.options, options);
}

export function startGame(room: RoomState, content: Content, now: number, speed: number): boolean {
  if (room.phase !== 'lobby' || room.online.length < MIN_PLAYERS) return false;
  const table = tableFor(room, content);
  room.phase = 'game';
  room.game = flow.startCup(content.settings.cups[room.options.cup], room.options.teams, room.options.mix, table, now, speed);
  room.used = table.used;
  return true;
}

export function play(room: RoomState, content: Content, me: string, message: PlayMessage, now: number, speed: number): boolean {
  return atTable(room, content, (cup, table) => flow.play(cup, table, room.options.mix, me, me === room.hostId, message, now, speed)) ?? false;
}

export function gameView(room: RoomState, content: Content, me: string): GameView | null {
  return atTable(room, content, (cup, table) => flow.view(cup, table, me));
}

/** What a big screen always shows: the scores, and who is being hit. */
export function scoreboard(room: RoomState): { rows: Row[]; hits: { from: string; to: string; gif: string; until: number }[] } {
  const { game } = room;
  if (!game) return { rows: [], hits: [] };
  return {
    rows: standings(game, room.players.filter((p) => !p.watching).map((p) => p.id)),
    hits: Object.entries(game.hits).map(([to, hit]) => ({ to, ...hit })),
  };
}

const gifExists = (room: RoomState, content: Content, id: string) =>
  (STICKERS as readonly string[]).includes(id) || room.gifs.some((g) => g.id === id) || content.gifs.some((g) => g.id === id);

/** Adds a chat message. Returns it, or null if it isn't allowed. */
export function say(room: RoomState, content: Content, me: string, text: string, gif: string | null): ChatLine | null {
  const player = room.players.find((p) => p.id === me);
  const clean = tidy(text, LIMITS.line);
  if (!player || player.muted || (!clean && !gif) || (gif && !gifExists(room, content, gif))) return null;
  const line = { n: room.nextLine++, from: me, text: clean, gif };
  room.chat.push(line);
  if (room.chat.length > CHAT_KEPT) room.chat.shift();
  // Reveals quote what guilty players said at the time.
  if (room.game && clean) room.game.said[me] = clean;
  return line;
}

export function attack(room: RoomState, content: Content, me: string, to: string, gif: string, now: number): boolean {
  if (room.players.find((p) => p.id === me)?.muted || !gifExists(room, content, gif)) return false;
  return atTable(room, content, (cup, table) => fight.attack(cup, table, me, to, gif, now)) ?? false;
}

export function shield(room: RoomState, content: Content, me: string, bounce: boolean, now: number): boolean {
  return atTable(room, content, (cup, table) => fight.shield(cup, table, me, bounce, now)) ?? false;
}

export function addGif(room: RoomState, gif: RoomGif): boolean {
  if (room.gifs.length >= MAX_GIFS_PER_ROOM) return false;
  room.gifs.push(gif);
  return true;
}

/** Takes an uploaded GIF out of the room, the chat and anyone's screen. */
export function removeGif(room: RoomState, id: string): boolean {
  const at = room.gifs.findIndex((g) => g.id === id);
  if (at < 0) return false;
  room.gifs.splice(at, 1);
  room.chat = room.chat.filter((line) => line.gif !== id);
  if (room.game) for (const [to, hit] of Object.entries(room.game.hits)) if (hit.gif === id) delete room.game.hits[to];
  return true;
}

export function backToLobby(room: RoomState): void {
  room.phase = 'lobby';
  room.game = null;
  seatWatchers(room);
}

/**
 * Updates host and empty-room timers after anyone comes or goes, or when time passes.
 * Returns when to check again, and whether the room is finished.
 */
export function settle(
  room: RoomState,
  content: Content,
  online: ReadonlySet<string>,
  now: number,
  timing: Timing,
): { close: boolean; checkAt: number } {
  const present = room.players.filter((p) => online.has(p.id));
  room.online = present.map((p) => p.id);
  room.emptySince = present.length > 0 ? null : (room.emptySince ?? now);

  const host = room.players.find((p) => p.id === room.hostId);
  if (host && online.has(host.id)) {
    room.hostAwaySince = null;
  } else {
    // A host who left on purpose is replaced at once. One who dropped gets some time to return.
    const leftForGood = room.hostId !== null && !host;
    room.hostAwaySince ??= now;
    const successor = present[0];
    if (successor && (leftForGood || now >= room.hostAwaySince + timing.hostGraceMs)) {
      room.hostId = successor.id;
      room.hostAwaySince = null;
    }
  }

  // With nobody here the cup stands still, so a room that all dropped at once picks up where it was.
  const playing = present.length > 0;
  if (playing) {
    seatNewcomers(room, content);
    atTable(room, content, (cup, table) => {
      // Someone leaving can complete a moment, and so can time running out.
      if (now >= flow.deadline(cup, table, timing.speed) || flow.everyoneDone(cup, table)) {
        flow.advance(cup, table, room.options.mix, now, timing.speed);
      }
    });
    seatNewcomers(room, content);
  }

  const expiresAt = room.createdAt + MAX_ROOM_AGE_MS;
  const emptyAt = room.emptySince === null ? Infinity : room.emptySince + timing.emptyRoomMs;
  if (now >= expiresAt || now >= emptyAt) return { close: true, checkAt: now };
  const hostAt = present.length > 0 && room.hostAwaySince !== null ? room.hostAwaySince + timing.hostGraceMs : Infinity;
  const gameAt = (playing && atTable(room, content, (cup, table) => flow.deadline(cup, table, timing.speed))) || Infinity;
  return { close: false, checkAt: Math.min(expiresAt, emptyAt, hostAt, gameAt) };
}

/** What phones may see. Tokens never leave the server except to their owner. */
export function view(room: RoomState, content: Content): RoomView {
  const online = new Set(room.online);
  const theme = content.themes.find((t) => t.id === room.options.theme) ?? content.themes[0]!;
  return {
    code: room.code,
    phase: room.phase,
    options: { ...room.options, theme: theme.id },
    menu: menuOf(content),
    uploadTo: `/api/gifs/${room.roomId}`,
    uploadKb: content.settings.attacks.uploadKb,
    gifs: [
      ...content.gifs.filter((g) => !g.theme || g.theme === theme.id).map((g) => ({ id: g.id, name: g.name, url: `/api/gifs/${g.id}`, by: null })),
      ...room.gifs,
    ],
    locked: room.locked,
    hostId: room.hostId,
    players: room.players.map((p) => ({
      id: p.id, name: p.name, avatar: p.avatar, watching: p.watching, online: online.has(p.id),
      team: room.game?.teams?.[p.id] ?? null, muted: p.muted,
    })),
  };
}
