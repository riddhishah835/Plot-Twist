import { CLOSE, type CupOptions } from '@plot-twist/shared';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createRoom, Phone, playAlong, sleep, startServer, until } from './live.ts';

let server: Awaited<ReturnType<typeof startServer>>;
let visitors = 0;
/** Each test acts as a new visitor, so limits in one do not leak into another. */
const open = (options: Partial<CupOptions> = {}) => createRoom(server.url, options, `10.0.0.${++visitors}`);
const GIF = new TextEncoder().encode('GIF89a and some pixels');
const ADMIN = 'only-for-these-tests';
const admin = async (action: string, session = '', body?: unknown, visitor = '10.1.0.1') => {
  const response = await fetch(`${server.url}/api/admin/${action}`, {
    method: body === undefined ? 'GET' : 'POST', headers: { Authorization: `Bearer ${session}`, 'CF-Connecting-IP': visitor },
    body: body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as any };
};
const join = (code: string, who: { name?: string; token?: string }) => Phone.join(server.url, code, who);

beforeAll(async () => {
  server = await startServer(8799, { HOST_GRACE_MS: '1200', EMPTY_ROOM_MS: '1500', SILENT_PHONE_MS: '2000', GAME_SPEED: '20', ADMIN_PASSWORD: ADMIN });
});
afterAll(() => server?.stop());

it('lets friends join with the code, in any capitals', async () => {
  const { code, token, status } = await open({ cup: 'short', mix: ['wrong'] });
  expect(status).toBe(201);
  const host = await join(code, { name: 'Zoya', token });
  const friend = await join(code.toLowerCase(), { name: 'Kabir' });
  const twin = await join(code, { name: 'zoya' });
  await until(() => host.names().length === 3);
  expect(host.names()).toEqual(['Zoya', 'Kabir', 'zoya 2']);
  expect(host.room).toMatchObject({ code, options: { cup: 'short', mix: ['wrong'], theme: 'house-party' }, phase: 'lobby', hostId: host.id });
  expect(friend.hostName()).toBe('Zoya');
  expect(twin.id).not.toBe(host.id);
  expect(JSON.stringify(friend.room)).not.toContain(host.token);
});

it('turns away wrong codes, blank names and bad requests', async () => {
  const lost = new Phone(server.url, 'QQQQQ');
  await until(() => lost.closed !== null);
  expect(lost.closed).toBe(CLOSE.noRoom);
  const { code } = await open();
  expect((await join(code, { name: '  ' })).refused).toBe('need-name');
  expect((await join(code, { token: 'old-token' })).refused).toBe('need-name');
  expect((await fetch(`${server.url}/api/rooms`, { method: 'POST', body: 'junk' })).status).toBe(400);
});

it('gives a dropped player the same seat back', async () => {
  const { code, token } = await open();
  const host = await join(code, { name: 'Zoya', token });
  const friend = await join(code, { name: 'Kabir' });
  friend.socket.terminate();
  await until(() => host.room?.players[1]?.online === false);
  const again = await join(code, { token: friend.token });
  await until(() => host.room?.players[1]?.online === true);
  expect(again.id).toBe(friend.id);
  expect(host.names()).toEqual(['Zoya', 'Kabir']);
});

it('moves a seat to the newest screen when it is opened twice', async () => {
  const { code, token } = await open();
  const first = await join(code, { name: 'Zoya', token });
  const second = await join(code, { token: first.token });
  await until(() => first.closed !== null);
  expect(first.closed).toBe(CLOSE.openedElsewhere);
  await sleep(200);
  expect(second.room?.players).toMatchObject([{ name: 'Zoya', online: true }]);
});

it('only obeys the host', async () => {
  const { code, token } = await open();
  const host = await join(code, { name: 'Zoya', token });
  const friend = await join(code, { name: 'Kabir' });
  friend.send({ t: 'lock', locked: true });
  friend.send({ t: 'remove', id: host.id });
  friend.send({ t: 'start' });
  host.send({ t: 'options', options: { cup: 'long', mix: [] } });
  await until(() => friend.room?.options.cup === 'long');
  expect(friend.room?.options.mix).toHaveLength(4);
  expect(friend.room).toMatchObject({ locked: false, phase: 'lobby' });
  expect(friend.names()).toEqual(['Zoya', 'Kabir']);
});

it('locks the room to newcomers but not to players already in', async () => {
  const { code, token } = await open();
  const host = await join(code, { name: 'Zoya', token });
  const friend = await join(code, { name: 'Kabir' });
  host.send({ t: 'lock', locked: true });
  await until(() => friend.room?.locked === true);
  expect((await join(code, { name: 'Stranger' })).refused).toBe('locked');
  friend.socket.terminate();
  expect((await join(code, { token: friend.token })).id).toBe(friend.id);
});

it('removes a player, who cannot use the old seat again', async () => {
  const { code, token } = await open();
  const host = await join(code, { name: 'Zoya', token });
  const friend = await join(code, { name: 'Kabir' });
  host.send({ t: 'remove', id: friend.id });
  await until(() => friend.closed !== null && host.names().length === 1);
  expect(friend.closed).toBe(CLOSE.removed);
  expect((await join(code, { token: friend.token, name: 'Kabir' })).closed).toBe(CLOSE.removed);
});

it('picks a new host at once when the host leaves', async () => {
  const { code, token } = await open();
  const host = await join(code, { name: 'Zoya', token });
  const friend = await join(code, { name: 'Kabir' });
  await join(code, { name: 'Meera' });
  host.send({ t: 'leave' });
  await until(() => friend.hostName() === 'Kabir');
  expect(friend.names()).toEqual(['Kabir', 'Meera']);
});

it('gives a dropped host time to return before replacing them', async () => {
  const { code, token } = await open();
  const host = await join(code, { name: 'Zoya', token });
  const friend = await join(code, { name: 'Kabir' });
  host.socket.terminate();
  await until(() => friend.room?.players[0]?.online === false);
  expect(friend.hostName()).toBe('Zoya');
  await until(() => friend.hostName() === 'Kabir');
});

it('notices a phone that lost signal without saying goodbye', async () => {
  const { code, token } = await open();
  const host = await join(code, { name: 'Zoya', token });
  const friend = await join(code, { name: 'Kabir' });
  friend.goSilent();
  await until(() => host.room?.players[1]?.online === false);
  expect(host.room?.players[0]?.online).toBe(true);
});

it('needs three players, starts for everyone at one moment, and late joiners watch', async () => {
  const { code, token } = await open();
  const host = await join(code, { name: 'Zoya', token });
  const friend = await join(code, { name: 'Kabir' });
  host.send({ t: 'start' });
  await sleep(150);
  expect(host.room?.phase).toBe('lobby');
  await join(code, { name: 'Meera' });
  host.send({ t: 'start' });
  await until(() => host.game?.at === 'intro' && friend.game?.at === 'intro');
  expect(friend.game?.endsAt).toBe(host.game?.endsAt);
  await until(() => host.game?.at === 'answer');
  const late = await join(code, { name: 'Late' });
  expect(late.room?.players.map((p) => p.watching)).toEqual([false, false, false, true]);
  await until(() => late.game?.at === 'waiting');
  host.send({ t: 'lobby' });
  await until(() => late.room?.phase === 'lobby' && late.game === null);
  expect(late.room?.players[3]?.watching).toBe(false);
});

it('plays a whole cup, with a player dropping out and one joining halfway', async () => {
  const { code, token } = await open({ cup: 'short', mix: ['wrong'] });
  const host = await join(code, { name: 'Zoya', token });
  const guests = await Promise.all(['Kabir', 'Meera', 'Farah', 'Dev', 'Tara', 'Nikhil'].map((name) => join(code, { name })));
  const seen = new Set<string>();
  for (const phone of [host, ...guests]) playAlong(phone);
  const hostPlays = host.onGame!;
  host.onGame = (game) => { seen.add(game.at); hostPlays(game); };
  host.send({ t: 'start' });
  // Pretend phones vote so fast that a check on the current moment could miss it.
  await until(() => seen.has('argue'));
  const dropped = guests.pop()!;
  dropped.socket.terminate();
  const late = await join(code, { name: 'Late' });
  playAlong(late);
  const back = await join(code, { token: dropped.token });
  playAlong(back);
  await until(() => host.game?.at === 'winner', 30_000);
  await until(() => [...guests, late, back].every((p) => p.game?.at === 'winner'));
  for (const at of ['intro', 'answer', 'reveal', 'standings', 'twist', 'ruling', 'final', 'alibi', 'reading', 'question', 'cross', 'jury', 'verdict']) expect(seen).toContain(at);
  const winners = [host, ...guests, late, back].map((p) => (p.game?.at === 'winner' ? p.game.winner : ''));
  expect(new Set(winners).size).toBe(1);
}, 40_000);

it('plays every party game, in teams, with a big screen watching', async () => {
  const { code, token } = await open({ cup: 'long', teams: true, theme: 'cricket' });
  const host = await join(code, { name: 'Zoya', token });
  const phones = [host, ...(await Promise.all(['Kabir', 'Meera', 'Farah', 'Dev', 'Tara', 'Nikhil', 'Rohan'].map((name) => join(code, { name }))))];
  const screen = new Phone(server.url, code);
  const secrets: string[] = [];
  screen.onScreen = (m) => { if (m.game?.at === 'answer' || JSON.stringify(m.game).includes('"smuggle":"')) secrets.push(m.game!.at); };
  await until(() => screen.socket.readyState === screen.socket.OPEN);
  screen.send({ t: 'tv' });
  await until(() => screen.room !== null);
  expect(screen.room?.players).toHaveLength(8);
  const seen = new Set<string>();
  for (const phone of phones) playAlong(phone);
  const hostPlays = host.onGame!;
  host.onGame = (game) => { seen.add(game.at); hostPlays(game); };
  host.send({ t: 'start' });
  await until(() => host.game?.at === 'winner', 60_000);
  for (const at of ['reveal', 'unmask', 'replay', 'show', 'sabotage', 'verdict']) expect(seen).toContain(at);
  await until(() => screen.game?.at === 'winner');
  expect(host.game).toMatchObject({ team: expect.any(Number) });
  expect(secrets).toEqual([]);
}, 80_000);

it('shares chat and GIFs, which only players can add and only their owner or the host can remove', async () => {
  const { code, token } = await open();
  const host = await join(code, { name: 'Zoya', token });
  const friend = await join(code, { name: 'Kabir' });
  const third = await join(code, { name: 'Meera' });
  friend.send({ t: 'say', text: ' You are all\n losing ', gif: 'duck' });
  await until(() => host.chat.length === 1);
  expect(host.chat[0]).toMatchObject({ from: friend.id, text: 'You are all losing', gif: 'duck' });

  const upload = (seat: string, body: BodyInit) => fetch(server.url + host.room!.uploadTo, { method: 'POST', body, headers: { 'X-Seat': seat } });
  expect((await upload('stranger', GIF)).status).toBe(403);
  expect((await upload(friend.token, '<script>')).status).toBe(400);
  const { id } = (await (await upload(friend.token, GIF)).json()) as { id: string };
  await until(() => host.room!.gifs.length === 1);
  const image = await fetch(server.url + host.room!.gifs[0]!.url);
  expect(image.headers.get('Content-Type')).toBe('image/gif');
  expect(new Uint8Array(await image.arrayBuffer())).toEqual(GIF);
  third.send({ t: 'remove-gif', id });
  host.send({ t: 'mute', id: friend.id });
  await until(() => friend.room?.players[1]?.muted === true);
  expect(host.room!.gifs).toHaveLength(1);
  expect((await upload(friend.token, GIF)).status).toBe(403);
  friend.send({ t: 'say', text: 'unfair', gif: null });
  host.send({ t: 'remove-gif', id });
  await until(() => host.room!.gifs.length === 0);
  expect(host.chat).toHaveLength(1);
});

it('throws a GIF at another phone, which can bounce it back', async () => {
  const { code, token } = await open();
  const host = await join(code, { name: 'Zoya', token });
  const friend = await join(code, { name: 'Kabir' });
  await join(code, { name: 'Meera' });
  host.send({ t: 'start' });
  await until(() => friend.game !== null);
  host.send({ t: 'attack', to: friend.id, gif: 'no-such-gif' });
  host.send({ t: 'attack', to: friend.id, gif: 'clown' });
  await until(() => !!friend.game?.fight?.hit);
  expect(friend.game!.fight!.hit).toMatchObject({ from: host.id, gif: 'clown' });
  friend.send({ t: 'shield', bounce: true });
  await until(() => host.game?.fight?.hit?.from === friend.id);
});

it('keeps the admin panel shut without the password', async () => {
  expect((await admin('')).status).toBe(401);
  expect((await admin('draft', 'made-up', { content: {} })).status).toBe(401);
  for (let i = 0; i < 5; i++) expect((await admin('sign-in', '', { password: 'guess' }, '10.1.0.9')).status).toBe(401);
  expect((await admin('sign-in', '', { password: ADMIN }, '10.1.0.9')).status).toBe(429);
  expect((await fetch(`${server.url}/api/rooms`, { method: 'POST', body: '{"draft":true}' })).status).toBe(401);
});

it('takes edits from draft to live and back again', async () => {
  const session = (await admin('sign-in', '', { password: ADMIN })).body.token as string;
  const { draft } = (await admin('', session)).body;
  draft.themes[0].name = 'Goat party';
  expect((await admin('draft', session, { content: { themes: 'no' } })).status).toBe(400);
  expect((await admin('draft', session, { content: draft })).body).toMatchObject({ changed: true, problems: [] });
  const menu = async () => ((await (await fetch(`${server.url}/api/menu`)).json()) as any).themes[0].name;
  expect(await menu()).toBe('House party');

  const test = await fetch(`${server.url}/api/rooms`, { method: 'POST', body: '{"draft":true}', headers: { Authorization: `Bearer ${session}` } });
  const { code, token } = (await test.json()) as { code: string; token: string };
  expect((await join(code, { name: 'Admin', token })).room?.menu.themes[0]?.name).toBe('Goat party');

  const { body } = await admin('gif?name=Goat', session, GIF);
  expect(body.draft.gifs).toMatchObject([{ name: 'Goat', theme: '' }]);
  expect((await admin('publish', session, {})).body).toMatchObject({ live: 1, changed: false });
  expect(await menu()).toBe('Goat party');
  const room = await open();
  expect((await join(room.code, { name: 'Zoya', token: room.token })).room?.gifs).toMatchObject([{ name: 'Goat', by: null }]);

  draft.themes[0].name = '';
  expect((await admin('draft', session, { content: draft })).body.problems).toHaveLength(1);
  expect((await admin('publish', session, {})).body.live).toBe(1);
  expect((await admin('restore', session, { version: 0 })).body).toMatchObject({ live: 2, changed: false });
  expect(await menu()).toBe('House party');
  expect((await admin('usage', session)).body.requests).toBeGreaterThanOrEqual(0);
});

it('holds the cup still while everyone is gone', async () => {
  const { code, token } = await open({ cup: 'short', mix: ['wrong'] });
  const phones = [await join(code, { name: 'Zoya', token }), await join(code, { name: 'Kabir' }), await join(code, { name: 'Meera' })];
  phones[0]!.send({ t: 'start' });
  await until(() => phones[0]!.game?.at === 'answer');
  for (const phone of phones) phone.socket.terminate();
  await sleep(1_000);
  const back = await join(code, { token });
  await until(() => back.game !== null);
  expect(['answer', 'argue']).toContain(back.game?.at);
});

it('closes an empty room and frees its code', async () => {
  const { code, token } = await open();
  const host = await join(code, { name: 'Zoya', token });
  host.socket.terminate();
  await sleep(2_500);
  const back = new Phone(server.url, code);
  await until(() => back.closed !== null);
  expect(back.closed).toBe(CLOSE.noRoom);
});

it('cuts off junk and floods without harming the room', async () => {
  const { code, token } = await open();
  const host = await join(code, { name: 'Zoya', token });
  const junk = await join(code, { name: 'Junk' });
  const flood = await join(code, { name: 'Flood' });
  junk.socket.send('{"t":"nonsense"}');
  for (let i = 0; i < 100; i++) flood.send({ t: 'clock', sent: i });
  await until(() => junk.closed !== null && flood.closed !== null);
  expect([junk.closed, flood.closed]).toEqual([CLOSE.badMessage, CLOSE.slowDown]);
  await until(() => host.room?.players.map((p) => p.online).join() === 'true,false,false');
});

// Keep this last: it uses up this machine's wrong tries for a minute.
it('slows down someone guessing codes, but still lets them host', async () => {
  let last = 0;
  for (let i = 0; i < 14; i++) {
    const guess = new Phone(server.url, 'QQQQQ');
    await until(() => guess.closed !== null);
    last = guess.closed!;
  }
  expect(last).toBe(CLOSE.slowDown);
  expect((await open()).status).toBe(201);
});
