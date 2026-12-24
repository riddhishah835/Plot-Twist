import { isTwistId, type GameView, type TwistId } from './game.ts';

/** Everything phones and rooms say to each other. */

export const CUP_SIZES = [3, 5, 8] as const;
export type CupSize = (typeof CUP_SIZES)[number];

export const MIN_PLAYERS = 3;
/** A safety limit against floods, not a design limit. Tested with 50. */
export const MAX_PLAYERS = 200;
export const MAX_MESSAGE_LENGTH = 4_096;

export interface PlayerView {
  id: string;
  name: string;
  /** Picks the face and colour. */
  avatar: number;
  online: boolean;
  /** Joined while a game was running, so they play from the next one. */
  watching: boolean;
}

export interface RoomView {
  code: string;
  phase: 'lobby' | 'game';
  cup: CupSize;
  locked: boolean;
  hostId: string | null;
  players: PlayerView[];
}

export type ClientMessage =
  | { t: 'join'; name?: string; token?: string }
  | { t: 'leave' }
  | { t: 'cup'; cup: CupSize }
  | { t: 'lock'; locked: boolean }
  | { t: 'remove'; id: string }
  | { t: 'start' }
  | { t: 'lobby' }
  | { t: 'clock'; sent: number }
  | PlayMessage;

/** Moves in a game. `step` names the moment they belong to, so late ones can't leak into the next. */
export type PlayMessage =
  | { t: 'answer'; step: number; text: string }
  | { t: 'say'; step: number; text: string }
  | { t: 'vote'; step: number; choice: string }
  | { t: 'twist'; step: number; twist: TwistId }
  | { t: 'next'; step: number };

export type JoinProblem = 'need-name' | 'locked' | 'full';

export type ServerMessage =
  | { t: 'welcome'; id: string; token: string }
  | { t: 'room'; room: RoomView }
  | { t: 'game'; game: GameView | null }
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

export function isCupSize(value: unknown): value is CupSize {
  return CUP_SIZES.includes(value as CupSize);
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
  switch (m.t) {
    case 'join':
      return { t: 'join', name: text(m.name), token: text(m.token) };
    case 'cup':
      return isCupSize(m.cup) ? { t: 'cup', cup: m.cup } : null;
    case 'lock':
      return typeof m.locked === 'boolean' ? { t: 'lock', locked: m.locked } : null;
    case 'remove':
      return typeof m.id === 'string' ? { t: 'remove', id: m.id } : null;
    case 'clock':
      return typeof m.sent === 'number' ? { t: 'clock', sent: m.sent } : null;
    case 'answer':
    case 'say':
      return typeof m.step === 'number' && typeof m.text === 'string' ? { t: m.t, step: m.step, text: m.text } : null;
    case 'vote':
      return typeof m.step === 'number' && typeof m.choice === 'string' ? { t: 'vote', step: m.step, choice: m.choice } : null;
    case 'twist':
      return typeof m.step === 'number' && isTwistId(m.twist) ? { t: 'twist', step: m.step, twist: m.twist } : null;
    case 'next':
      return typeof m.step === 'number' ? { t: 'next', step: m.step } : null;
    case 'leave':
    case 'start':
    case 'lobby':
      return { t: m.t };
    default:
      return null;
  }
}
