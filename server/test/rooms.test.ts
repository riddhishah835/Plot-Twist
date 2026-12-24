import { CLOSE } from '@plot-twist/shared';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createRoom, Phone, playAlong, sleep, startServer, until } from './live.ts';

let server: Awaited<ReturnType<typeof startServer>>;
let visitors = 0;
/** Each test acts as a new visitor, so limits in one do not leak into another. */
const open = (cup = 5) => createRoom(server.url, cup, `10.0.0.${++visitors}`);
const join = (code: string, who: { name?: string; token?: string }) => Phone.join(server.url, code, who);

beforeAll(async () => {
  server = await startServer(8799, { HOST_GRACE_MS: '1200', EMPTY_ROOM_MS: '1500', SILENT_PHONE_MS: '2000', GAME_SPEED: '20' });
});
afterAll(() => server?.stop());

it('lets friends join with the code, in any capitals', async () => {
  const { code, token, status } = await open(3);
  expect(status).toBe(201);
  const host = await join(code, { name: 'Zoya', token });
  const friend = await join(code.toLowerCase(), { name: 'Kabir' });
  const twin = await join(code, { name: 'zoya' });
  await until(() => host.names().length === 3);
  expect(host.names()).toEqual(['Zoya', 'Kabir', 'zoya 2']);
  expect(host.room).toMatchObject({ code, cup: 3, phase: 'lobby', hostId: host.id });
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
  expect((await createRoom(server.url, 4, '10.9.9.9')).status).toBe(400);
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
  host.send({ t: 'cup', cup: 8 });
  await until(() => friend.room?.cup === 8);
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
  const { code, token } = await open(3);
  const host = await join(code, { name: 'Zoya', token });
  const guests = await Promise.all(['Kabir', 'Meera', 'Farah', 'Dev', 'Tara', 'Nikhil'].map((name) => join(code, { name })));
  const seen = new Set<string>();
  for (const phone of [host, ...guests]) playAlong(phone);
  const hostPlays = host.onGame!;
  host.onGame = (game) => { seen.add(game.at); hostPlays(game); };
  host.send({ t: 'start' });
  await until(() => host.game?.at === 'argue');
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

it('holds the cup still while everyone is gone', async () => {
  const { code, token } = await open(3);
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
  for (let i = 0; i < 60; i++) flood.send({ t: 'clock', sent: i });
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
