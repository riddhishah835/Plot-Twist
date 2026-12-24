import { DurableObject } from 'cloudflare:workers';
import { CLOSE, parseClientMessage, type ClientMessage, type CupSize, type PlayMessage, type ServerMessage } from '@plot-twist/shared';
import type { Env } from './index.ts';
import * as rules from './room-state.ts';

/** Remembered on each socket, so it survives the room sleeping. */
interface Seat {
  playerId: string;
  joinedAt: number;
}

/** More than this many messages in the window means something is wrong with the sender. */
const BURST = { messages: 40, windowMs: 10_000 };

/**
 * One live room. It sleeps between messages (hibernation), so an idle lobby
 * costs nothing. Anything that must survive sleep lives in storage or on the socket.
 */
export class Room extends DurableObject<Env> {
  #room: rules.RoomState | null;
  /** The last guest list each phone was sent. Lost when the room sleeps, which only costs a repeat. */
  #told = new WeakMap<WebSocket, string>();
  #recent = new WeakMap<WebSocket, { since: number; count: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#room = ctx.storage.kv.get<rules.RoomState>('room') ?? null;
    // Answers keep-alives without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async open(code: string, hostToken: string, cup: CupSize): Promise<void> {
    this.#room = rules.createRoom(code, this.ctx.id.toString(), hostToken, cup, Date.now());
    await this.#settleAndSave();
  }

  override async fetch(): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    if (!this.#room) server.close(CLOSE.noRoom, 'no such room');
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (!this.#room) return ws.close(CLOSE.roomClosed, 'room closed');
    if (this.#isFlooding(ws)) return this.#drop(ws, CLOSE.slowDown, 'too many messages');
    const message = parseClientMessage(raw);
    if (!message) return this.#drop(ws, CLOSE.badMessage, 'unexpected message');

    if (message.t === 'clock') return this.#send(ws, { t: 'clock', sent: message.sent, now: Date.now() });
    if (message.t === 'join') return this.#join(ws, message);

    const me = this.#playerOf(ws);
    if (!me || !this.#room.players.some((p) => p.id === me)) return;
    if (message.t === 'leave') {
      rules.removePlayer(this.#room, me);
      this.#closeAll(me, CLOSE.left, 'left');
      return this.#changed();
    }
    if ('step' in message) {
      if (rules.play(this.#room, me, message, Date.now(), Number(this.env.GAME_SPEED))) await this.#changed();
      return;
    }
    if (me === this.#room.hostId) await this.#hostAction(message);
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    if (this.#room && this.#playerOf(ws)) await this.#changed(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  override async alarm(): Promise<void> {
    if (!this.#room) return;
    // Mostly a routine check that finds nothing new, so stay quiet unless something moved.
    const before = JSON.stringify(this.#room);
    if ((await this.#settleAndSave()) && JSON.stringify(this.#room) !== before) this.#tellEveryone();
  }

  async #join(ws: WebSocket, request: { name?: string; token?: string }): Promise<void> {
    const room = this.#room!;
    if (this.#playerOf(ws)) return;
    const result = rules.join(room, request, () => crypto.randomUUID());
    if (!result.ok) {
      if (result.reason === 'removed') ws.close(CLOSE.removed, 'removed by the host');
      else this.#send(ws, { t: 'refused', reason: result.reason });
      return;
    }
    const { player } = result;
    // The same seat opened twice: the newest screen wins.
    this.#closeAll(player.id, CLOSE.openedElsewhere, 'opened elsewhere');
    ws.serializeAttachment({ playerId: player.id, joinedAt: Date.now() } satisfies Seat);
    this.#send(ws, { t: 'welcome', id: player.id, token: player.token });
    await this.#changed();
  }

  async #hostAction(message: Exclude<ClientMessage, PlayMessage | { t: 'join' | 'leave' | 'clock' }>): Promise<void> {
    const room = this.#room!;
    switch (message.t) {
      case 'cup':
        if (room.phase === 'lobby') room.cup = message.cup;
        break;
      case 'lock':
        room.locked = message.locked;
        break;
      case 'remove': {
        if (message.id === room.hostId) return;
        const gone = rules.removePlayer(room, message.id);
        if (!gone) return;
        room.removedTokens.push(gone.token);
        this.#closeAll(gone.id, CLOSE.removed, 'removed by the host');
        break;
      }
      case 'start':
        if (!rules.startGame(room, Date.now(), Number(this.env.GAME_SPEED))) return;
        break;
      case 'lobby':
        rules.backToLobby(room);
        break;
    }
    await this.#changed();
  }

  async #changed(leaving?: WebSocket): Promise<void> {
    if (await this.#settleAndSave(leaving)) this.#tellEveryone();
  }

  /** The guest list goes out only when it changes. Everyone's view of the game is their own. */
  #tellEveryone(): void {
    const room = this.#room!;
    const guests = JSON.stringify({ t: 'room', room: rules.view(room) } satisfies ServerMessage);
    for (const ws of this.ctx.getWebSockets()) {
      const me = ws.readyState === WebSocket.OPEN ? this.#playerOf(ws) : null;
      if (!me) continue;
      if (this.#told.get(ws) !== guests) {
        this.#sendText(ws, guests);
        this.#told.set(ws, guests);
      }
      this.#send(ws, { t: 'game', game: rules.gameView(room, me) });
    }
  }

  /**
   * Returns false when the room is over and has been cleared.
   * `leaving` is a socket that is closing but may still be listed.
   */
  async #settleAndSave(leaving?: WebSocket): Promise<boolean> {
    const room = this.#room!;
    const timing = {
      hostGraceMs: Number(this.env.HOST_GRACE_MS),
      emptyRoomMs: Number(this.env.EMPTY_ROOM_MS),
      speed: Number(this.env.GAME_SPEED),
      silentPhoneMs: Number(this.env.SILENT_PHONE_MS),
    };
    const { close, checkAt } = rules.settle(room, this.#online(leaving), Date.now(), timing);
    if (close) {
      // Free the code first: if this fails, the alarm runs again and nothing is lost.
      await this.env.DIRECTORY.getByName('main').release(room.code, room.roomId);
      for (const ws of this.ctx.getWebSockets()) this.#drop(ws, CLOSE.roomClosed, 'room closed');
      this.#room = null;
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      return false;
    }
    this.ctx.storage.kv.put('room', room);
    await this.ctx.storage.setAlarm(
      room.online.length > 0 ? Math.min(checkAt, Date.now() + timing.silentPhoneMs) : checkAt,
    );
    return true;
  }

  /** Players with a working connection. A phone that lost signal stops pinging and counts as gone. */
  #online(leaving?: WebSocket): Set<string> {
    const ids = new Set<string>();
    const oldest = Date.now() - Number(this.env.SILENT_PHONE_MS);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === leaving || ws.readyState !== WebSocket.OPEN) continue;
      const seat = ws.deserializeAttachment() as Seat | null;
      if (!seat) continue;
      const lastPing = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
      if (Math.max(lastPing, seat.joinedAt) >= oldest) ids.add(seat.playerId);
    }
    return ids;
  }

  #playerOf(ws: WebSocket): string | null {
    return (ws.deserializeAttachment() as Seat | null)?.playerId ?? null;
  }

  #closeAll(playerId: string, code: number, reason: string): void {
    for (const ws of this.ctx.getWebSockets()) {
      if (this.#playerOf(ws) === playerId) this.#drop(ws, code, reason);
    }
  }

  #drop(ws: WebSocket, code: number, reason: string): void {
    try {
      ws.close(code, reason);
    } catch {
      // Already closed.
    }
  }

  #isFlooding(ws: WebSocket): boolean {
    const now = Date.now();
    const seen = this.#recent.get(ws);
    if (!seen || now - seen.since > BURST.windowMs) {
      this.#recent.set(ws, { since: now, count: 1 });
      return false;
    }
    return ++seen.count > BURST.messages;
  }

  #send(ws: WebSocket, message: ServerMessage): void {
    this.#sendText(ws, JSON.stringify(message));
  }

  #sendText(ws: WebSocket, text: string): void {
    try {
      ws.send(text);
    } catch {
      // The phone has gone. Its close event will follow.
    }
  }
}
