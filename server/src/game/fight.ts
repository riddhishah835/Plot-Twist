/** GIF attacks: who can throw at whom, waiting times and shields. */
import { has, pickOne, sideOf, standings, type CupState, type Table } from './state.ts';

/** Each game tops everyone up. Whoever is last gets one more. */
export function freshFights(cup: CupState, table: Table): CupState['fights'] {
  const { perGame, shields } = table.settings.attacks;
  const last = cup.number > 1 ? standings(cup, table.players).at(-1)?.id : undefined;
  const fights: CupState['fights'] = {};
  for (const id of table.players) {
    const before = cup.fights[id];
    const extra = sideOf(cup, id) === last ? 1 : 0;
    fights[id] = {
      ammo: Math.min(perGame * 4, (before?.ammo ?? 0) + (perGame + extra) * (has(cup, 'ammo') ? 2 : 1)),
      shields: before?.shields ?? shields,
      readyAt: 0,
    };
  }
  return fights;
}

const beingHit = (cup: CupState, id: string, now: number) => (cup.hits[id]?.until ?? 0) > now;

/** Only rivals who are here, and never two GIFs on one screen. */
const canHit = (cup: CupState, table: Table, me: string, id: string, now: number) =>
  id !== me && table.players.includes(id) && table.online.has(id) && sideOf(cup, id) !== sideOf(cup, me) && !beingHit(cup, id, now);

export function attack(cup: CupState, table: Table, me: string, wanted: string, gif: string, now: number): boolean {
  const mine = cup.fights[me];
  if (!mine || mine.ammo < 1 || now < mine.readyAt || cup.moment.at === 'winner') return false;
  const target = has(cup, 'random') ? pickOne(table.players.filter((id) => canHit(cup, table, me, id, now)), table.random) : wanted;
  if (!target || !canHit(cup, table, me, target, now)) return false;
  const { seconds, wait } = table.settings.attacks;
  mine.ammo--;
  mine.readyAt = now + wait * 1000;
  cup.hits[target] = { from: me, gif, until: now + seconds * 1000 };
  return true;
}

/** Uses a shield on the GIF that is on screen: clear it, or send it back to whoever threw it. */
export function shield(cup: CupState, table: Table, me: string, bounce: boolean, now: number): boolean {
  const mine = cup.fights[me];
  const hit = cup.hits[me];
  if (!mine || !hit || mine.shields < 1 || !beingHit(cup, me, now) || !mayShield(cup, table, me)) return false;
  mine.shields--;
  delete cup.hits[me];
  if (bounce && canHit(cup, table, me, hit.from, now)) {
    cup.hits[hit.from] = { from: me, gif: hit.gif, until: now + table.settings.attacks.seconds * 1000 };
  }
  return true;
}

export const mayShield = (cup: CupState, table: Table, me: string): boolean =>
  !has(cup, 'noshield') || standings(cup, table.players)[0]?.id !== sideOf(cup, me);
