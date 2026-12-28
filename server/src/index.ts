import { CLOSE, parseOptions, parseRoomCode, tidy } from '@plot-twist/shared';
import type { Directory } from './directory.ts';
import type { Room } from './room.ts';
import type { Studio } from './studio.ts';

export { Directory } from './directory.ts';
export { Room } from './room.ts';
export { Studio } from './studio.ts';

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  DIRECTORY: DurableObjectNamespace<Directory>;
  STUDIO: DurableObjectNamespace<Studio>;
  /** A secret set in the Cloudflare dashboard. The admin panel stays shut without it. */
  ADMIN_PASSWORD?: string;
  HOST_GRACE_MS: string;
  EMPTY_ROOM_MS: string;
  SILENT_PHONE_MS: string;
  GAME_SPEED: string;
}

/** The Android app is served from inside the phone, so it calls from another address. No cookies are used. */
const OPEN = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, X-Seat', 'Access-Control-Allow-Methods': 'GET, POST' };
const MAX_UPLOAD = 1_500_000;

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: OPEN });
const NOT_FOUND = () => reply({ error: 'not-found' }, 404);

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);
    const visitor = request.headers.get('CF-Connecting-IP') ?? 'local';
    const { method } = request;
    const [, , area = '', a, b] = pathname.split('/');

    if (area === 'admin') return admin(request, env, visitor, a ?? '');
    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: OPEN });
    if (area === 'health') return reply({ ok: true });
    if (area === 'menu') return reply(await env.STUDIO.getByName('main').menu());
    if (area === 'rooms' && !a && method === 'POST') return createRoom(request, env, visitor);
    if (area === 'rooms' && a && b === 'live' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      return enterRoom(a, request, env, visitor);
    }
    // Game GIFs are /api/gifs/<gif>. A room's own are /api/gifs/<room>/<gif>, and are uploaded to /api/gifs/<room>.
    if (area === 'gifs' && a) {
      if (method === 'POST') return uploadToRoom(request, env, a);
      const data = b ? await roomById(env, a)?.gif(b) : await env.STUDIO.getByName('main').gif(a);
      return data ? gifResponse(data) : NOT_FOUND();
    }
    return NOT_FOUND();
  },
} satisfies ExportedHandler<Env>;

function gifResponse(data: ArrayBuffer): Response {
  return new Response(data, {
    headers: { ...OPEN, 'Content-Type': 'image/gif', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=31536000, immutable' },
  });
}

/** Null unless the id is one this server could have made. */
function roomById(env: Env, id: string): DurableObjectStub<Room> | null {
  try {
    return env.ROOMS.get(env.ROOMS.idFromString(id));
  } catch {
    return null;
  }
}

/** The body, if it really is a GIF and not too big. */
async function readGif(request: Request): Promise<ArrayBuffer | null> {
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_UPLOAD) return null;
  const data = await request.arrayBuffer();
  const start = new TextDecoder().decode(data.slice(0, 6));
  return data.byteLength <= MAX_UPLOAD && (start === 'GIF89a' || start === 'GIF87a') ? data : null;
}

async function uploadToRoom(request: Request, env: Env, roomId: string): Promise<Response> {
  const room = roomById(env, roomId);
  const data = room && (await readGif(request));
  if (!data) return reply({ error: 'bad-request' }, 400);
  const id = await room.addGif(request.headers.get('X-Seat') ?? '', data);
  return id ? reply({ id }, 201) : reply({ error: 'refused' }, 403);
}

async function createRoom(request: Request, env: Env, visitor: string): Promise<Response> {
  const body = await request.json<{ options?: unknown; draft?: unknown }>().catch(() => null);
  if (!body) return reply({ error: 'bad-request' }, 400);
  // Rooms that try out unpublished content are only for the admin.
  const draft = body.draft === true;
  if (draft && !(await env.STUDIO.getByName('main').isSignedIn(bearer(request)))) return reply({ error: 'signed-out' }, 401);

  const id = env.ROOMS.newUniqueId();
  const directory = env.DIRECTORY.getByName('main');
  const claimed = await directory.claim(id.toString(), visitor);
  if ('problem' in claimed) return reply({ error: claimed.problem }, claimed.problem === 'busy' ? 503 : 429);
  const token = crypto.randomUUID();
  try {
    await env.ROOMS.get(id).open(claimed.code, token, parseOptions(body.options), draft);
  } catch (error) {
    await directory.release(claimed.code, id.toString());
    throw error;
  }
  return reply({ code: claimed.code, token }, 201);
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

const bearer = (request: Request) => request.headers.get('Authorization')?.replace(/^Bearer /, '') ?? '';

/** The admin panel. It is on the same site as the game, so other sites get no permission to call it. */
async function admin(request: Request, env: Env, visitor: string, action: string): Promise<Response> {
  const studio = env.STUDIO.getByName('main');
  const body = () => request.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>);
  if (action === 'sign-in' && request.method === 'POST') {
    const result = await studio.signIn(String((await body()).password ?? ''), visitor);
    if ('token' in result) return Response.json(result);
    return Response.json({ error: result.problem }, { status: result.problem === 'slow-down' ? 429 : 401 });
  }
  if (!(await studio.isSignedIn(bearer(request)))) return Response.json({ error: 'signed-out' }, { status: 401 });

  switch (`${request.method} ${action}`) {
    case 'GET ':
      return Response.json(await studio.view());
    case 'GET usage':
      return Response.json(await env.DIRECTORY.getByName('main').usage());
    case 'POST draft': {
      const view = await studio.saveDraft((await body()).content);
      return view ? Response.json(view) : Response.json({ error: 'bad-request' }, { status: 400 });
    }
    case 'POST publish':
      return Response.json(await studio.publish());
    case 'POST restore':
      return Response.json(await studio.restore(Number((await body()).version)));
    case 'POST gif': {
      const name = tidy(new URL(request.url).searchParams.get('name') ?? '', 30) || 'GIF';
      const data = await readGif(request);
      const view = data && (await studio.addGif(name, data));
      return view ? Response.json(view) : Response.json({ error: 'bad-request' }, { status: 400 });
    }
    default:
      return Response.json({ error: 'not-found' }, { status: 404 });
  }
}
