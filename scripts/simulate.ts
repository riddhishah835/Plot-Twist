/**
 * Fills one room with pretend players and checks that all of them see the same thing.
 * Start the game first (npm run dev), then: npm run simulate -- 50
 * A cup takes minutes at normal speed. To hurry it: npx wrangler dev --var GAME_SPEED:10
 */
import { createRoom, Phone, playAlong, until } from '../server/test/live.ts';

const players = Number(process.argv[2] ?? 50);
const url = process.argv[3] ?? 'http://localhost:8787';

const took = async (label: string, work: () => Promise<unknown>) => {
  const start = performance.now();
  await work();
  console.log(`${label}: ${Math.round(performance.now() - start)} ms`);
};

const { code, token } = await createRoom(url, { cup: 'medium' });
console.log(`Room ${code}, ${players} players`);
const host = await Phone.join(url, code, { name: 'Host', token });
const phones = [host];

await took('Everyone joined and sees the full list', async () => {
  phones.push(...(await Promise.all(Array.from({ length: players - 1 }, (_, i) => Phone.join(url, code, { name: `Player ${i + 1}` })))));
  await until(() => phones.every((p) => p.room?.players.length === players), 20_000);
});
await took('Half dropped and came back to the same seats', async () => {
  const dropped = phones.splice(Math.ceil(players / 2));
  for (const phone of dropped) phone.socket.terminate();
  const back = await Promise.all(dropped.map((p) => Phone.join(url, code, { token: p.token })));
  if (back.some((p, i) => p.id !== dropped[i]!.id)) throw new Error('someone lost their seat');
  phones.push(...back);
  await until(() => phones.every((p) => p.room?.players.length === players && p.room.players.every((x) => x.online)), 20_000);
});
await took('Start reached every phone', async () => {
  host.send({ t: 'start' });
  await until(() => phones.every((p) => p.game?.at === 'intro'), 20_000);
});
if (new Set(phones.map((p) => p.game?.endsAt)).size !== 1) throw new Error('phones disagree about when the game starts');

/** How far apart the first and last phone hear about each new moment. */
const heard = new Map<number, number[]>();
for (const phone of phones) {
  playAlong(phone);
  const play = phone.onGame!;
  let step = -1;
  phone.onGame = (game) => {
    if (game.step !== step) heard.set((step = game.step), [...(heard.get(step) ?? []), performance.now()]);
    play(game);
  };
}
await took('A whole cup', () => until(() => phones.every((p) => p.game?.at === 'winner'), 900_000));
if (phones.some((p) => p.closed !== null)) throw new Error('a phone was cut off');
const spreads = [...heard.values()].map((times) => Math.max(...times) - Math.min(...times));
console.log(`Slowest moment to reach every phone: ${Math.round(Math.max(...spreads))} ms after the first`);
for (const phone of phones) phone.socket.close();
process.exit(0);
