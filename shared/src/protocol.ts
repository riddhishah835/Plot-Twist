import { CUP_LENGTHS, PARTY_IDS, type CupLength, type Menu, type PartyId } from './content.ts';
import type { GameView, Row } from './game.ts';

/** Everything phones and rooms say to each other. */

export const MIN_PLAYERS = 3;
/** A safety limit against floods, not a design limit. Tested with 50. */
export const MAX_PLAYERS = 200;
export const MAX_MESSAGE_LENGTH = 4_096;
export const MAX_GIFS_PER_ROOM = 40;

/** Animated stickers that come with the game, so there is always something to throw. */
export const STICKERS = ['laugh', 'duck', 'snail', 'clown', 'fire', 'bat'] as const;

export interface PlayerView {
  id: string;
  name: string;
  /** Picks the face and colour. */
  avatar: number;
  online: boolean;
  /** Joined while a game was running, so they play from the next one. */
  watching: boolean;
  team: number | null;
  /** The host has stopped this player chatting and attacking. */
  muted: boolean;
}

/** What the host chooses in the lobby. */
export interface CupOptions {
  cup: CupLength;
  theme: string;
  teams: boolean;
  /** Which party games may come up. */
  mix: PartyId[];
}

export interface RoomGif {
  id: string;
  name: string;
  /** Path on the game's own site. */
  url: string;
  /** Who added it to this room, or null if it came with the game. */
  by: string | null;
}

export interface ChatLine {
  n: number;
  from: string;
  text: string;
  gif: string | null;
}

export interface RoomView {
  code: string;
  phase: 'lobby' | 'game';
  options: CupOptions;
  menu: Menu;
  /** Where this room's players send their own GIFs. */
  uploadTo: string;
  uploadKb: number;
  gifs: RoomGif[];
  locked: boolean;
  hostId: string | null;
  players: PlayerView[];
}

export type ClientMessage =
  | { t: 'join'; name?: string; token?: string }
  | { t: 'leave' }
  /** A big screen that shows the game without playing. */
  | { t: 'tv' }
  | { t: 'options'; options: Partial<CupOptions> }
  | { t: 'lock'; locked: boolean }
  | { t: 'remove'; id: string }
  | { t: 'mute'; id: string }
  | { t: 'remove-gif'; id: string }
  | { t: 'say'; text: string; gif: string | null }
  | { t: 'attack'; to: string; gif: string }
  | { t: 'shield'; bounce: boolean }
  | { t: 'start' }
  | { t: 'lobby' }
  | { t: 'clock'; sent: number }
  | PlayMessage;

/** Moves in a game. `step` names the moment they belong to, so late ones can't leak into the next. */
export type PlayMessage =
  | { t: 'answer'; step: number; text: string }
  | { t: 'vote'; step: number; choice: string }
  | { t: 'twist'; step: number; twist: string }
  | { t: 'next'; step: number };

export type JoinProblem = 'need-name' | 'locked' | 'full';

export type ServerMessage =
  | { t: 'welcome'; id: string; token: string }
  | { t: 'room'; room: RoomView }
  | { t: 'game'; game: GameView | null }
  /** The big screen's version, with the scores always at hand. */
  | { t: 'tv'; game: GameView | null; rows: Row[]; hits: { from: string; to: string; gif: string; until: number }[] }
  /** All of the chat, or just what was added. */
  | { t: 'chat'; lines: ChatLine[]; all: boolean }
  | { t: 'refused'; reason: JoinProblem }
  | { t: 'clock'; sent: number; now: number };

/** Reasons a room ends a connection. Phones only retry on other codes. */
export const CLOSE = {
  left: 4000,
  openedElsewhere: 4001,
  removed: 4003,
  noRoom: 4004,
  badMessage: 4008,
  roomClosed: 4010,
  slowDown: 4029,
} as const;

export function parseOptions(value: unknown): Partial<CupOptions> {
  const o = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const options: Partial<CupOptions> = {};
  if (CUP_LENGTHS.includes(o.cup as CupLength)) options.cup = o.cup as CupLength;
  if (typeof o.theme === 'string') options.theme = o.theme;
  if (typeof o.teams === 'boolean') options.teams = o.teams;
  if (Array.isArray(o.mix)) options.mix = PARTY_IDS.filter((id) => (o.mix as unknown[]).includes(id));
  return options;
}

/** Checks a raw message from a phone. Anything unexpected becomes null. */
export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (typeof raw !== 'string' || raw.length > MAX_MESSAGE_LENGTH) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const m = data as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === 'string' ? value : undefined);
  const id = text(m.id);
  switch (m.t) {
    case 'join':
      return { t: 'join', name: text(m.name), token: text(m.token) };
    case 'options':
      return { t: 'options', options: parseOptions(m.options) };
    case 'lock':
      return typeof m.locked === 'boolean' ? { t: 'lock', locked: m.locked } : null;
    case 'remove':
    case 'mute':
    case 'remove-gif':
      return id === undefined ? null : { t: m.t, id };
    case 'say':
      return typeof m.text === 'string' ? { t: 'say', text: m.text, gif: text(m.gif) ?? null } : null;
    case 'attack':
      return typeof m.to === 'string' && typeof m.gif === 'string' ? { t: 'attack', to: m.to, gif: m.gif } : null;
    case 'shield':
      return { t: 'shield', bounce: m.bounce === true };
    case 'clock':
      return typeof m.sent === 'number' ? { t: 'clock', sent: m.sent } : null;
    case 'tv':
    case 'leave':
    case 'start':
    case 'lobby':
      return { t: m.t };
  }
  if (typeof m.step !== 'number') return null;
  const { step } = m as { step: number };
  switch (m.t) {
    case 'answer':
      return typeof m.text === 'string' ? { t: 'answer', step, text: m.text } : null;
    case 'vote':
      return typeof m.choice === 'string' ? { t: 'vote', step, choice: m.choice } : null;
    case 'twist':
      return typeof m.twist === 'string' ? { t: 'twist', step, twist: m.twist } : null;
    case 'next':
      return { t: 'next', step };
    default:
      return null;
  }
}
