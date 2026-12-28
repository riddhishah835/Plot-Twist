import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ChatLine, ClientMessage, CupOptions, GameView, RoomView, ServerMessage } from '@plot-twist/shared';
import WebSocket from 'ws';

/** Runs the real server locally, with short timers so tests stay quick. */
export async function startServer(port: number, vars: Record<string, string>) {
  const data = mkdtempSync(join(tmpdir(), 'plot-twist-'));
  const child: ChildProcess = spawn(
    'npx',
    ['wrangler', 'dev', '--port', String(port), '--inspector-port', '0', '--persist-to', data,
      ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`])],
    { cwd: new URL('../..', import.meta.url), detached: true, stdio: 'pipe', env: { ...process.env, CI: '1' } },
  );
  let log = '';
  child.stdout?.on('data', (d) => (log += d));
  child.stderr?.on('data', (d) => (log += d));
  const url = `http://127.0.0.1:${port}`;
  const stop = async () => {
    if (child.exitCode === null && child.pid) {
      const exited = new Promise((done) => child.once('exit', done));
      process.kill(-child.pid, 'SIGTERM');
      await exited;
    }
    rmSync(data, { recursive: true, force: true });
  };
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${url}/api/health`).then(() => true, () => false)) return { url, stop, log: () => log };
    await sleep(300);
  }
  await stop();
  throw new Error(`server did not start:\n${log}`);
}

export const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

export async function createRoom(url: string, options: Partial<CupOptions> = {}, ip?: string) {
  const response = await fetch(`${url}/api/rooms`, {
    method: 'POST', body: JSON.stringify({ options }), headers: ip ? { 'CF-Connecting-IP': ip } : {},
  });
  return { status: response.status, ...((await response.json()) as { code: string; token: string }) };
}

/** A pretend phone. */
export class Phone {
  room: RoomView | null = null;
  game: GameView | null = null;
  chat: ChatLine[] = [];
  /** Called with everything a big screen is sent. */
  onScreen: ((view: Extract<ServerMessage, { t: 'tv' }>) => void) | null = null;
  /** Called with every new view of the game. */
  onGame: ((game: GameView) => void) | null = null;
  id = '';
  token = '';
  refused: string | null = null;
  closed: number | null = null;
  received = 0;
  readonly socket: WebSocket;
  #pings: NodeJS.Timeout;

  constructor(url: string, code: string, pingMs = 500) {
    this.socket = new WebSocket(`${url.replace('http', 'ws')}/api/rooms/${code}/live`);
    this.socket.on('message', (raw) => {
      if (String(raw) === 'pong') return;
      this.received++;
      const m = JSON.parse(String(raw)) as ServerMessage;
      if (m.t === 'room') this.room = m.room;
      if (m.t === 'tv') {
        this.game = m.game;
        this.onScreen?.(m);
      }
      if (m.t === 'game') {
        this.game = m.game;
        if (m.game) this.onGame?.(m.game);
      }
      if (m.t === 'chat') this.chat = m.all ? m.lines : [...this.chat, ...m.lines];
      if (m.t === 'refused') this.refused = m.reason;
      if (m.t === 'welcome') ({ id: this.id, token: this.token } = m);
    });
    this.socket.on('close', (code) => { this.closed = code; clearInterval(this.#pings); });
    this.socket.on('error', () => {});
    this.#pings = setInterval(() => this.socket.readyState === WebSocket.OPEN && this.socket.send('ping'), pingMs);
  }

  static async join(url: string, code: string, who: { name?: string; token?: string }): Promise<Phone> {
    const phone = new Phone(url, code);
    await until(() => phone.socket.readyState === WebSocket.OPEN || phone.closed !== null);
    phone.send({ t: 'join', ...who });
    await until(() => phone.room !== null || phone.refused !== null || phone.closed !== null);
    return phone;
  }

  send(message: ClientMessage): void {
    this.socket.send(JSON.stringify(message));
  }

  goSilent(): void {
    clearInterval(this.#pings);
  }

  names(): string[] {
    return this.room?.players.map((p) => p.name) ?? [];
  }

  hostName(): string | undefined {
    return this.room?.players.find((p) => p.id === this.room?.hostId)?.name;
  }
}

export async function until(check: () => boolean, ms = 8_000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out waiting for: ${check}`);
    await sleep(15);
  }
}

/** Makes a pretend phone take its turn in every moment of a cup, once each. */
export function playAlong(phone: Phone): void {
  let acted = -1;
  const others = (ids: string[]) => ids.filter((id) => id !== phone.id);
  const any = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];
  const vote = (step: number, choice: string | undefined) => choice && phone.send({ t: 'vote', step, choice });
  phone.onGame = (game) => {
    if (game.step === acted) return;
    acted = game.step;
    const { step } = game;
    if (game.at === 'answer') phone.send({ t: 'answer', step, text: game.kind === 'number' ? '7' : 'a goat 🐐' });
    if (game.at === 'argue') vote(step, any(others(game.answers.map((a) => a.id))));
    if (game.at === 'pretend') phone.send({ t: 'answer', step, text: `${any(['goats', 'karaoke', 'naps'])} 🐐` });
    if (game.at === 'believe' && game.canVote) vote(step, any(game.options.map((_, i) => String(i)).filter((i) => i !== String(game.yourFake))));
    if (game.at === 'night') vote(step, any(others(game.owners)));
    if (game.at === 'morning') vote(step, any(others(game.members).filter((id) => !game.searched.some((s) => s.id === id))));
    if (game.at === 'draw') phone.send({ t: 'answer', step, text: '00##zz' });
    if (game.at === 'describe') phone.send({ t: 'answer', step, text: 'a duck, probably 🦆' });
    if (game.at === 'blame') vote(step, any(others(game.members)));
    if (game.at === 'twist' && game.picker === phone.id) phone.send({ t: 'twist', step, twist: any(game.options)!.id });
    if (game.at === 'alibi' && game.evidence) phone.send({ t: 'answer', step, text: `It was ${game.evidence.join(' and ')} 🐐` });
    if (game.at === 'question' && game.canVote) vote(step, '0');
    if (game.at === 'cross' && game.youAnswer) phone.send({ t: 'answer', step, text: 'No comment 🤐' });
    if (game.at === 'jury' && game.canVote) vote(step, any(others(game.statements.map((s) => s.id).filter((id) => !game.barred.includes(id)))));
  };
  if (phone.game) phone.onGame(phone.game);
}
