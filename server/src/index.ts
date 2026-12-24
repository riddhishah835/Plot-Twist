import { CLOSE, isCupSize, parseRoomCode } from '@plot-twist/shared';
import type { Directory } from './directory.ts';
import type { Room } from './room.ts';

export { Directory } from './directory.ts';
export { Room } from './room.ts';

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  DIRECTORY: DurableObjectNamespace<Directory>;
  HOST_GRACE_MS: string;
  EMPTY_ROOM_MS: string;
  SILENT_PHONE_MS: string;
  GAME_SPEED: string;
}

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);
    const visitor = request.headers.get('CF-Connecting-IP') ?? 'local';

    if (pathname === '/api/rooms' && request.method === 'POST') return createRoom(request, env, visitor);

    const socket = /^\/api\/rooms\/([^/]+)\/live$/.exec(pathname);
    if (socket && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      return enterRoom(socket[1]!, request, env, visitor);
    }
    return Response.json({ error: 'not-found' }, { status: 404 });
  },
} satisfies ExportedHandler<Env>;

async function createRoom(request: Request, env: Env, visitor: string): Promise<Response> {
  const body = await request.json<{ cup?: unknown }>().catch(() => null);
  if (!body || !isCupSize(body.cup)) return Response.json({ error: 'bad-request' }, { status: 400 });

  const id = env.ROOMS.newUniqueId();
  const directory = env.DIRECTORY.getByName('main');
  const claimed = await directory.claim(id.toString(), visitor);
  if ('problem' in claimed) {
    return Response.json({ error: claimed.problem }, { status: claimed.problem === 'busy' ? 503 : 429 });
  }
  const token = crypto.randomUUID();
  try {
    await env.ROOMS.get(id).open(claimed.code, token, body.cup);
  } catch (error) {
    await directory.release(claimed.code, id.toString());
    throw error;
  }
  return Response.json({ code: claimed.code, token }, { status: 201 });
}

async function enterRoom(rawCode: string, request: Request, env: Env, visitor: string): Promise<Response> {
  const code = parseRoomCode(rawCode);
  const found = code
    ? await env.DIRECTORY.getByName('main').find(code, visitor)
    : ({ problem: 'no-room' } as const);
  if ('roomId' in found) return env.ROOMS.get(env.ROOMS.idFromString(found.roomId)).fetch(request);

  // Browsers hide failed upgrades from the page, so connect and close with a reason instead.
  const { 0: client, 1: server } = new WebSocketPair();
  server.accept();
  if (found.problem === 'slow-down') server.close(CLOSE.slowDown, 'slow down');
  else server.close(CLOSE.noRoom, 'no such room');
  return new Response(null, { status: 101, webSocket: client });
}
