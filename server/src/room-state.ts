/**
 * The rules of a room, kept free of networking so they are easy to test.
 * Each function changes the state it is given.
 */
import {
  cleanName,
  COUNTDOWN_MS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  uniqueName,
  type CupSize,
  type JoinProblem,
  type RoomView,
} from '@plot-twist/shared';

export interface Player {
  id: string;
  /** Known only to this player's phone. It lets them back into their seat. */
  token: string;
  name: string;
  avatar: number;
  watching: boolean;
}

export interface RoomState {
  code: string;
  roomId: string;
  createdAt: number;
  cup: CupSize;
  locked: boolean;
  phase: 'lobby' | 'game';
  startsAt: number | null;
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
}

export interface Timing {
  hostGraceMs: number;
  emptyRoomMs: number;
}

/** No party lasts this long. Stops forgotten rooms holding a code forever. */
export const MAX_ROOM_AGE_MS = 24 * 60 * 60 * 1000;

export function createRoom(code: string, roomId: string, hostToken: string, cup: CupSize, now: number): RoomState {
  return {
    code, roomId, hostToken, cup,
    createdAt: now,
    locked: false,
    phase: 'lobby',
    startsAt: null,
    hostId: null,
    hostAwaySince: now,
    emptySince: now,
    players: [],
    online: [],
    removedTokens: [],
    nextAvatar: 0,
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

export function startGame(room: RoomState, now: number): boolean {
  if (room.phase !== 'lobby' || room.online.length < MIN_PLAYERS) return false;
  room.phase = 'game';
  room.startsAt = now + COUNTDOWN_MS;
  return true;
}

export function backToLobby(room: RoomState): void {
  room.phase = 'lobby';
  room.startsAt = null;
  for (const player of room.players) player.watching = false;
}

/**
 * Updates host and empty-room timers after anyone comes or goes, or when time passes.
 * Returns when to check again, and whether the room is finished.
 */
export function settle(
  room: RoomState,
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

  const expiresAt = room.createdAt + MAX_ROOM_AGE_MS;
  const emptyAt = room.emptySince === null ? Infinity : room.emptySince + timing.emptyRoomMs;
  if (now >= expiresAt || now >= emptyAt) return { close: true, checkAt: now };
  const hostAt = present.length > 0 && room.hostAwaySince !== null ? room.hostAwaySince + timing.hostGraceMs : Infinity;
  return { close: false, checkAt: Math.min(expiresAt, emptyAt, hostAt) };
}

/** What phones may see. Tokens never leave the server except to their owner. */
export function view(room: RoomState): RoomView {
  const online = new Set(room.online);
  return {
    code: room.code,
    phase: room.phase,
    cup: room.cup,
    locked: room.locked,
    hostId: room.hostId,
    startsAt: room.startsAt,
    players: room.players.map((p) => ({
      id: p.id, name: p.name, avatar: p.avatar, watching: p.watching, online: online.has(p.id),
    })),
  };
}
