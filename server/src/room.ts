import { DurableObject } from 'cloudflare:workers';
import { CLOSE, parseClientMessage, type ClientMessage, type Content, type CupOptions, type PlayMessage, type ServerMessage } from '@plot-twist/shared';
import { DEFAULTS } from './defaults.ts';
import type { Env } from './index.ts';
import * as rules from './room-state.ts';

/** Remembered on each socket, so it survives the room sleeping. */
interface Seat {
  /** Null for a big screen, which watches without playing. */
  playerId: string | null;
  joinedAt: number;
}

/** More than this many messages in the window means something is wrong with the sender. */
const BURST = { messages: 80, windowMs: 10_000 };

/** The free plan counts 20 incoming messages as one request. */
const MESSAGES_PER_REQUEST = 20;
/** How much a room uses before it tells the directory. */
const REPORT_EVERY = 25;

/**
 * One live room. It sleeps between messages (hibernation), so an idle lobby
 * costs nothing. Anything that must survive sleep lives in storage or on the socket.
 */
export class Room extends DurableObject<Env> {
  #room: rules.RoomState | null;
  /** Fixed while a cup runs, even if something new is published. */
  #content: { version: number; draft: boolean; content: Content };
  #alarmAt = 0;
  /** Requests used and not yet reported. Losing a few when the room sleeps is fine. */
  #spent = 0;
  /** The last guest list each phone was sent. Lost when the room sleeps, which only costs a repeat. */
  #told = new WeakMap<WebSocket, string>();
  #recent = new WeakMap<WebSocket, { since: number; count: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#room = ctx.storage.kv.get<rules.RoomState>('room') ?? null;
    this.#content = ctx.storage.kv.get('content') ?? { version: 0, draft: false, content: DEFAULTS };
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS gifs (id TEXT PRIMARY KEY, data BLOB NOT NULL) WITHOUT ROWID');
    // Answers keep-alives without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async open(code: string, hostToken: string, options: Partial<CupOptions>, draft: boolean): Promise<void> {
    this.#content.draft = draft;
    await this.#loadContent();
    this.#room = rules.createRoom(code, this.ctx.id.toString(), hostToken, options, Date.now());
    await this.#settleAndSave();
  }

  async #loadContent(): Promise<void> {
    const studio = this.env.STUDIO.getByName('main');
    const { draft, version } = this.#content;
    const newer = draft ? { version, content: await studio.draft() } : await studio.live(version);
    if (!newer) return;
    this.#content = { ...newer, draft };
    this.ctx.storage.kv.put('content', this.#content);
  }

  /** Keeps a GIF for as long as the room lasts. Only its own players can add one. */
  async addGif(token: string, data: ArrayBuffer): Promise<string | null> {
    const room = this.#room;
    const player = room?.players.find((p) => p.token === token);
    if (!room || !player || player.muted || data.byteLength > this.#content.content.settings.attacks.uploadKb * 1024) return null;
    const id = crypto.randomUUID();
    if (!rules.addGif(room, { id, name: `${player.name}’s GIF`, url: `/api/gifs/${room.roomId}/${id}`, by: player.id })) return null;
    this.ctx.storage.sql.exec('INSERT INTO gifs (id, data) VALUES (?, ?)', id, data);
    await this.#changed();
    return id;
  }

  gif(id: string): ArrayBuffer | null {
    this.#spent++;
    return this.ctx.storage.sql.exec<{ data: ArrayBuffer }>('SELECT data FROM gifs WHERE id = ?', id).toArray()[0]?.data ?? null;
  }

  override async fetch(): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    this.#spent++;
    if (!this.#room) server.close(CLOSE.noRoom, 'no such room');
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (!this.#room) return ws.close(CLOSE.roomClosed, 'room closed');
    this.#spent += 1 / MESSAGES_PER_REQUEST;
    if (this.#isFlooding(ws)) return this.#drop(ws, CLOSE.slowDown, 'too many messages');
    const message = parseClientMessage(raw);
    if (!message) return this.#drop(ws, CLOSE.badMessage, 'unexpected message');

    if (message.t === 'clock') return this.#send(ws, { t: 'clock', sent: message.sent, now: Date.now() });
    if (message.t === 'join') return this.#join(ws, message);
    if (message.t === 'tv') return this.#watch(ws);

    const me = this.#playerOf(ws);
    if (!me || !this.#room.players.some((p) => p.id === me)) return;
    if (message.t === 'leave') {
      rules.removePlayer(this.#room, me);
      this.#closeAll(me, CLOSE.left, 'left');
      return this.#changed();
    }
    if (message.t === 'say') return this.#say(me, message.text, message.gif);
    const content = this.#content.content;
    const now = Date.now();
    let changed: boolean;
    if ('step' in message) changed = rules.play(this.#room, content, me, message, now, Number(this.env.GAME_SPEED));
    else if (message.t === 'attack') changed = rules.attack(this.#room, content, me, message.to, message.gif, now);
    else if (message.t === 'shield') changed = rules.shield(this.#room, content, me, message.bounce, now);
    else if (message.t === 'remove-gif') changed = this.#removeGif(me, message.id);
    else changed = me === this.#room.hostId && (await this.#hostAction(message));
    if (changed) await this.#changed();
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    if (this.#room && this.#seatOf(ws)?.playerId) await this.#changed(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  override async alarm(): Promise<void> {
    if (!this.#room) return;
    this.#alarmAt = 0;
    this.#spent++;
    // Mostly a routine check that finds nothing new, so stay quiet unless something moved.
    const before = JSON.stringify(this.#room);
    if ((await this.#settleAndSave()) && JSON.stringify(this.#room) !== before) this.#tellEveryone();
  }

  async #join(ws: WebSocket, request: { name?: string; token?: string }): Promise<void> {
    const room = this.#room!;
    if (this.#seatOf(ws)) return;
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
    this.#send(ws, { t: 'chat', lines: room.chat, all: true });
    await this.#changed();
  }

  /** A big screen joins without a name. A locked room keeps new ones out too. */
  #watch(ws: WebSocket): void {
    if (this.#seatOf(ws)) return;
    if (this.#room!.locked) return this.#send(ws, { t: 'refused', reason: 'locked' });
    ws.serializeAttachment({ playerId: null, joinedAt: Date.now() } satisfies Seat);
    this.#tell(ws);
  }

  #say(me: string, text: string, gif: string | null): void {
    const line = rules.say(this.#room!, this.#content.content, me, text, gif);
    if (!line) return;
    // The clock and the scores stay as they were, so there is no need to work everything out again.
    this.ctx.storage.kv.put('room', this.#room!);
    const message = JSON.stringify({ t: 'chat', lines: [line], all: false } satisfies ServerMessage);
    for (const ws of this.ctx.getWebSockets()) if (this.#playerOf(ws)) this.#sendText(ws, message);
  }

  /** The host can remove any uploaded GIF, and players their own. */
  #removeGif(me: string, id: string): boolean {
    const room = this.#room!;
    const gif = room.gifs.find((g) => g.id === id);
    if (!gif || (gif.by !== me && room.hostId !== me)) return false;
    rules.removeGif(room, id);
    this.ctx.storage.sql.exec('DELETE FROM gifs WHERE id = ?', id);
    for (const ws of this.ctx.getWebSockets()) if (this.#playerOf(ws)) this.#send(ws, { t: 'chat', lines: room.chat, all: true });
    return true;
  }

  async #hostAction(message: Exclude<ClientMessage, PlayMessage | { t: 'join' | 'tv' | 'leave' | 'clock' | 'say' | 'attack' | 'shield' | 'remove-gif' }>): Promise<boolean> {
    const room = this.#room!;
    switch (message.t) {
      case 'options':
        rules.setOptions(room, message.options);
        return true;
      case 'lock':
        room.locked = message.locked;
        return true;
      case 'mute': {
        const player = room.players.find((p) => p.id === message.id);
        if (!player) return false;
        player.muted = !player.muted;
        return true;
      }
      case 'remove': {
        if (message.id === room.hostId) return false;
        const gone = rules.removePlayer(room, message.id);
        if (!gone) return false;
        room.removedTokens.push(gone.token);
        this.#closeAll(gone.id, CLOSE.removed, 'removed by the host');
        return true;
      }
      case 'start':
        if (room.phase === 'lobby') await this.#loadContent();
        return rules.startGame(room, this.#content.content, Date.now(), Number(this.env.GAME_SPEED));
      case 'lobby':
        rules.backToLobby(room);
        return true;
    }
  }

  async #changed(leaving?: WebSocket): Promise<void> {
    if (await this.#settleAndSave(leaving)) this.#tellEveryone();
  }

  #tellEveryone(): void {
    const guests = JSON.stringify({ t: 'room', room: rules.view(this.#room!, this.#content.content) } satisfies ServerMessage);
    for (const ws of this.ctx.getWebSockets()) if (ws.readyState === WebSocket.OPEN) this.#tell(ws, guests);
  }

  /** The guest list goes out only when it changes. Everyone's view of the game is their own. */
  #tell(ws: WebSocket, guests = JSON.stringify({ t: 'room', room: rules.view(this.#room!, this.#content.content) } satisfies ServerMessage)): void {
    const seat = this.#seatOf(ws);
    if (!seat) return;
    if (this.#told.get(ws) !== guests) {
      this.#sendText(ws, guests);
      this.#told.set(ws, guests);
    }
    const game = rules.gameView(this.#room!, this.#content.content, seat.playerId ?? '');
    this.#send(ws, seat.playerId ? { t: 'game', game } : { t: 'tv', game, ...rules.scoreboard(this.#room!) });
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
    const { close, checkAt } = rules.settle(room, this.#content.content, this.#online(leaving), Date.now(), timing);
    if (close) {
      // Free the code first: if this fails, the alarm runs again and nothing is lost.
      const directory = this.env.DIRECTORY.getByName('main');
      await directory.release(room.code, room.roomId);
      await directory.spend(this.#spent);
      for (const ws of this.ctx.getWebSockets()) this.#drop(ws, CLOSE.roomClosed, 'room closed');
      this.#room = null;
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      return false;
    }
    this.ctx.storage.kv.put('room', room);
    // Setting an alarm counts as a write, so one that comes early enough is left alone.
    const wanted = room.online.length > 0 ? Math.min(checkAt, Date.now() + timing.silentPhoneMs) : checkAt;
    if (wanted < this.#alarmAt || this.#alarmAt <= Date.now()) {
      this.#alarmAt = wanted;
      await this.ctx.storage.setAlarm(wanted);
    }
    if (this.#spent >= REPORT_EVERY) {
      const spent = this.#spent;
      this.#spent = 0;
      await this.env.DIRECTORY.getByName('main').spend(spent);
    }
    return true;
  }

  /** Players with a working connection. A phone that lost signal stops pinging and counts as gone. */
  #online(leaving?: WebSocket): Set<string> {
    const ids = new Set<string>();
    const oldest = Date.now() - Number(this.env.SILENT_PHONE_MS);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === leaving || ws.readyState !== WebSocket.OPEN) continue;
      const seat = this.#seatOf(ws);
      if (!seat?.playerId) continue;
      const lastPing = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
      if (Math.max(lastPing, seat.joinedAt) >= oldest) ids.add(seat.playerId);
    }
    return ids;
  }

  #seatOf(ws: WebSocket): Seat | null {
    return ws.deserializeAttachment() as Seat | null;
  }

  #playerOf(ws: WebSocket): string | null {
    return this.#seatOf(ws)?.playerId ?? null;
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
