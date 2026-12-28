import { CLOSE, type ChatLine, type ClientMessage, type GameView, type JoinProblem, type RoomView, type ServerMessage } from '@plot-twist/shared';
import { liveUrl, SITE } from './site.ts';

export type Ending = 'left' | 'elsewhere' | 'removed' | 'no-room' | 'closed' | 'slow-down' | 'error';

export type ScreenView = Extract<ServerMessage, { t: 'tv' }>;
/** A player with a name or a saved seat, or a big screen that only watches. */
export type Who = { name?: string; token?: string } | 'screen';

export interface Handlers {
  onRoom(room: RoomView): void;
  onGame?(game: GameView | null): void;
  onScreen?(view: ScreenView): void;
  onChat?(lines: ChatLine[], all: boolean): void;
  onWelcome?(id: string, token: string): void;
  onRefused(reason: JoinProblem): void;
  onEnd(why: Ending): void;
  onOnline(online: boolean): void;
}

const ENDINGS: Record<number, Ending> = {
  [CLOSE.left]: 'left',
  [CLOSE.openedElsewhere]: 'elsewhere',
  [CLOSE.removed]: 'removed',
  [CLOSE.noRoom]: 'no-room',
  [CLOSE.roomClosed]: 'closed',
  [CLOSE.slowDown]: 'slow-down',
  [CLOSE.badMessage]: 'error',
};

const PING_MS = 15_000;
const PONG_WAIT_MS = 6_000;

/** Keeps a phone in its room, reconnecting by itself when the signal drops. */
export class RoomConnection {
  /** Add this to the phone's clock to get the room's clock. */
  clockOffset = 0;
  #socket: WebSocket | null = null;
  #stopped = false;
  #tries = 0;
  #retry = 0;
  #pinger = 0;
  #pongTimer = 0;
  #bestTrip = Infinity;
  readonly #code: string;
  #who: Who;
  readonly #on: Handlers;

  constructor(code: string, who: Who, handlers: Handlers) {
    this.#code = code;
    this.#who = who;
    this.#on = handlers;
    addEventListener('online', this.#wake);
    document.addEventListener('visibilitychange', this.#wake);
    this.#connect();
  }

  send(message: ClientMessage): void {
    if (this.#socket?.readyState === WebSocket.OPEN) this.#socket.send(JSON.stringify(message));
  }

  /** Adds a GIF to the room, and returns its id there. */
  async upload(to: string, data: ArrayBuffer): Promise<string | null> {
    const seat = this.#who === 'screen' ? undefined : this.#who.token;
    try {
      const response = await fetch(SITE + to, { method: 'POST', body: data, headers: { 'X-Seat': seat ?? '' } });
      return response.ok ? ((await response.json()) as { id: string }).id : null;
    } catch {
      return null;
    }
  }

  stop(): void {
    this.#stopped = true;
    removeEventListener('online', this.#wake);
    document.removeEventListener('visibilitychange', this.#wake);
    clearTimeout(this.#retry);
    this.#detach();
  }

  #detach(): void {
    clearInterval(this.#pinger);
    clearTimeout(this.#pongTimer);
    const socket = this.#socket;
    this.#socket = null;
    socket?.close();
  }

  #connect(): void {
    clearTimeout(this.#retry);
    this.#detach();
    const socket = new WebSocket(liveUrl(this.#code));
    this.#socket = socket;
    // Events from an older socket are ignored once a newer one has taken over.
    const current = (run: (event: never) => void) => (event: Event) => {
      if (this.#socket === socket) run(event as never);
    };
    socket.onopen = current(() => {
      this.send(this.#who === 'screen' ? { t: 'tv' } : { t: 'join', ...this.#who });
      this.#bestTrip = Infinity;
      for (let i = 0; i < 4; i++) setTimeout(() => this.send({ t: 'clock', sent: performance.now() }), i * 250);
      this.#pinger = window.setInterval(() => this.#ping(), PING_MS);
      this.#ping();
    });
    socket.onmessage = current((event: MessageEvent<string>) => this.#receive(event.data));
    socket.onclose = current((event: CloseEvent) => {
      this.#detach();
      const ending = ENDINGS[event.code];
      if (ending) {
        this.stop();
        this.#on.onEnd(ending);
      } else if (!this.#stopped) {
        this.#on.onOnline(false);
        this.#retryLater();
      }
    });
  }

  #receive(data: string): void {
    if (data === 'pong') {
      clearTimeout(this.#pongTimer);
      return;
    }
    const message = JSON.parse(data) as ServerMessage;
    switch (message.t) {
      case 'welcome':
        this.#who = { token: message.token };
        this.#on.onWelcome?.(message.id, message.token);
        break;
      case 'room':
        this.#tries = 0;
        this.#on.onOnline(true);
        this.#on.onRoom(message.room);
        break;
      case 'game':
        this.#on.onGame?.(message.game);
        break;
      case 'tv':
        this.#on.onScreen?.(message);
        break;
      case 'chat':
        this.#on.onChat?.(message.lines, message.all);
        break;
      case 'refused':
        this.stop();
        this.#on.onRefused(message.reason);
        break;
      case 'clock': {
        // The quickest round trip gives the most accurate clock.
        const back = performance.now();
        const trip = back - message.sent;
        if (trip < this.#bestTrip) {
          this.#bestTrip = trip;
          this.clockOffset = message.now + trip / 2 - (performance.timeOrigin + back);
        }
        break;
      }
    }
  }

  #ping(): void {
    if (this.#socket?.readyState !== WebSocket.OPEN) return;
    this.#socket.send('ping');
    clearTimeout(this.#pongTimer);
    this.#pongTimer = window.setTimeout(() => {
      this.#on.onOnline(false);
      this.#connect();
    }, PONG_WAIT_MS);
  }

  #retryLater(): void {
    const wait = Math.min(8_000, 400 * 2 ** this.#tries++) * (0.7 + Math.random() * 0.6);
    this.#retry = window.setTimeout(() => this.#connect(), wait);
  }

  /** Back from a locked screen or a dead spot: check now instead of waiting. */
  #wake = (): void => {
    if (this.#stopped || document.visibilityState !== 'visible') return;
    if (this.#socket?.readyState === WebSocket.OPEN) this.#ping();
    else if (this.#socket?.readyState !== WebSocket.CONNECTING) this.#connect();
  };

  /** The room's clock, in milliseconds. */
  now(): number {
    return performance.timeOrigin + performance.now() + this.clockOffset;
  }
}
