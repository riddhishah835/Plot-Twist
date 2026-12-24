import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ClientMessage, RoomView, ServerMessage } from '@plot-twist/shared';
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

export async function createRoom(url: string, cup = 5, ip?: string) {
  const response = await fetch(`${url}/api/rooms`, {
    method: 'POST', body: JSON.stringify({ cup }), headers: ip ? { 'CF-Connecting-IP': ip } : {},
  });
  return { status: response.status, ...((await response.json()) as { code: string; token: string }) };
}

/** A pretend phone. */
export class Phone {
  room: RoomView | null = null;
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
