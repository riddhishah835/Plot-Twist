import {
  NOBODY, onlyEmojis, teamId, tidy,
  type Base, type EffectId, type PartyId, type PlayMessage, type Progress, type Row, type Screen, type Settings, type Theme, type TimedMoment, type TwistCard,
} from '@plot-twist/shared';

export interface CupState {
  size: number;
  number: number;
  /** Goes up at every change of moment. */
  step: number;
  endsAt: number | null;
  /** By player, or by team when there are teams. */
  scores: Record<string, number>;
  gains: Record<string, number>;
  /** What each player has won by themselves. Picks a team's finalists. */
  form: Record<string, number>;
  teams: Record<string, number> | null;
  twists: TwistCard[];
  played: PartyId[];
  moment: Moment;
  /** The last thing each player said in the chat during this moment. */
  said: Record<string, string>;
  fights: Record<string, { ammo: number; shields: number; readyAt: number }>;
  hits: Record<string, { from: string; gif: string; until: number }>;
}

/** One stretch of a cup with its own screen and clock. Each game defines its own. */
export interface Moment {
  at: TimedMoment | 'winner';
}

/** Everything a game needs from outside itself, so tests can control it. */
export interface Table {
  /** Playing this game, in seating order. */
  players: string[];
  online: ReadonlySet<string>;
  person(id: string): { name: string; avatar: number };
  theme: Theme;
  /** The complete theme that others borrow from. */
  base: Theme;
  settings: Settings;
  /** Every twist card, on or off. */
  twists: TwistCard[];
  /** Prompts already seen in this room. Shared by every cup played in it. */
  used: string[];
  random(): number;
}

/** Who a moment is waiting for, and what they have handed in. */
export interface Waiting {
  who: string[];
  done: Record<string, unknown>;
}

type Without<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
/** What a game shows. The cup adds the parts that every screen shares. */
export type Shown = Without<Screen, keyof Base>;
export type Move = Extract<PlayMessage, { t: 'answer' | 'vote' }>;

/** A party game: its moments, in order, and what players can do in each. */
export interface PartyGame<M extends Moment> {
  begin(table: Table, cup: CupState): M;
  /** The moment after this one, or null when the game is over. */
  next(moment: M, table: Table, cup: CupState): M | null;
  /** Points inside this game. Only the order matters: the cup turns it into cup points. */
  points(moment: M): Record<string, number>;
  /** Null when there is nothing to hand in. */
  waiting(moment: M, table: Table, cup: CupState): Waiting[] | null;
  /** Returns whether the move counted. */
  move(moment: M, table: Table, cup: CupState, me: string, move: Move): boolean;
  view(moment: M, table: Table, cup: CupState, me: string): Shown;
}

export const has = (cup: CupState, effect: EffectId): boolean => cup.twists.some((t) => t.effects.includes(effect));

/** Who a player's results count for: themselves, or their team. */
export const sideOf = (cup: CupState, player: string): string => (cup.teams ? teamId(cup.teams[player] ?? 0) : player);

export function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

export const pickOne = <T>(items: readonly T[], random: () => number): T | undefined => items[Math.floor(random() * items.length)];

/**
 * Draws prompts nobody in this room has seen: the theme's own first, then house
 * party ones. When everything has been seen, the pile starts again.
 */
export function draw<T>(table: Table, count: number, pile: (theme: Theme) => readonly T[], key: (item: T) => string = String): T[] {
  const own = pile(table.theme);
  const rest = table.theme.id === table.base.id ? [] : pile(table.base).filter((item) => !own.some((o) => key(o) === key(item)));
  const take = (from: readonly T[], skip: ReadonlySet<string>, many: number) =>
    shuffle(from.filter((item) => !skip.has(key(item))), table.random).slice(0, many);
  const used = new Set(table.used);
  const drawn = take(own, used, count);
  drawn.push(...take(rest, used, count - drawn.length));
  if (drawn.length < count) {
    const everything = [...own, ...rest];
    const seen = new Set(everything.map(key));
    table.used = table.used.filter((k) => !seen.has(k));
    drawn.push(...take(everything, new Set(drawn.map(key)), count - drawn.length));
  }
  table.used.push(...drawn.map(key));
  return drawn;
}

/** Splits a big room into tables that play side by side, each at least `least` strong. */
export function split(table: Table, ideal: number, least: number): string[][] {
  const count = Math.max(1, Math.min(Math.round(table.players.length / ideal), Math.floor(table.players.length / least)));
  const seats: string[][] = Array.from({ length: count }, () => []);
  shuffle(table.players, table.random).forEach((id, i) => seats[i % count]!.push(id));
  // Back to seating order, so the list gives nothing away.
  return seats.map((members) => table.players.filter((id) => members.includes(id)));
}

/** Picks the secret players. Maybe nobody can make it two, or none. */
export function chooseSecret(members: readonly string[], usual: number, cup: CupState, table: Table): string[] {
  const count = has(cup, 'nobody') ? pickOne([0, 1, 2, 2], table.random)! : usual;
  return shuffle(members.filter((id) => table.online.has(id)), table.random).slice(0, count);
}

export function countVotes(votes: Record<string, string>): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const choice of Object.values(votes)) counts[choice] = (counts[choice] ?? 0) + 1;
  return counts;
}

/** Whoever has the most votes. Everyone sharing the top is included. */
export function mostVoted(votes: Record<string, string>): string[] {
  const counts = countVotes(votes);
  const most = Math.max(0, ...Object.values(counts));
  return Object.keys(counts).filter((id) => counts[id] === most);
}

/** Whether a vote found a secret player, or rightly said there was none. */
export const spotted = (choice: string | undefined, secret: readonly string[]): boolean =>
  choice !== undefined && (secret.length === 0 ? choice === NOBODY : secret.includes(choice));

/** Accepts a vote for someone else at the table, or for nobody when that is allowed. */
export function voteFor(votes: Record<string, string>, members: readonly string[], cup: CupState, me: string, choice: string): boolean {
  if (choice === me || !members.includes(me)) return false;
  if (!members.includes(choice) && !(choice === NOBODY && has(cup, 'nobody'))) return false;
  votes[me] = choice;
  return true;
}

/** Players who left or lost signal are not waited for, unless they had already finished. */
export function progress(list: Waiting, table: Table): Progress {
  const present = list.who.filter((id) => table.players.includes(id) && (table.online.has(id) || id in list.done));
  return { done: present.filter((id) => id in list.done).length, of: present.length };
}

/** The table a player sits at. The big screen, which sits nowhere, follows the first one. */
export function tableOf<G extends { members: string[] }>(groups: G[], me: string): G | undefined {
  return me === '' ? groups[0] : groups.find((g) => g.members.includes(me));
}

/** A typed answer, tidied, with everything but emojis removed when that twist is on. Blank means it doesn't count. */
export const written = (cup: CupState, text: string, max: number): string => tidy(has(cup, 'emojis') ? onlyEmojis(text) : text, max);

/** Players, or teams, best first. Under Lowest score wins, that means the fewest points. */
export function standings(cup: CupState, players: readonly string[]): Row[] {
  const direction = has(cup, 'lowest') ? -1 : 1;
  return [...new Set(players.map((id) => sideOf(cup, id)))]
    .map((id) => ({ id, score: cup.scores[id] ?? 0, gain: cup.gains[id] ?? 0 }))
    .sort((a, b) => direction * (b.score - a.score || b.gain - a.gain));
}
