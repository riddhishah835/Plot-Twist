import { chooseSecret, mostVoted, pickOne, progress, shuffle, split, tableOf, voteFor, type PartyGame, type Table } from './state.ts';

interface Theft {
  night: number;
  thief: string;
  victim: string;
  /** Set when the thief was searched and had to give it back. */
  returned: boolean;
  said: string | null;
}

export interface Group {
  members: string[];
  thieves: string[];
  thefts: Theft[];
  /** This morning's clue for each player. */
  clues: Record<string, string>;
  votes: Record<string, string>;
  searched: { id: string; guilty: boolean }[];
  /** The search that just happened. */
  result: { id: string | null; guilty: boolean; returnedTo: string | null };
  /** Mornings on which each player voted for a thief. */
  hunches: Record<string, number>;
}
type M = { at: 'night' | 'morning' | 'search' | 'replay'; night: number; groups: Group[] };

const COLOURS = ['violet', 'red', 'yellow', 'green', 'orange', 'lime', 'blue', 'brown'];

/** Slices that are gone for good unless their thief is found. */
const missing = (g: Group) => new Set(g.thefts.filter((t) => !t.returned).map((t) => t.victim));

/**
 * Three clues go round each morning and one is a lie. A true clue fits at least
 * one thief but not the whole table, and a lie fits somebody, but no thief.
 */
export function makeClues(g: Group, table: Table): string[] {
  const { thief } = table.theme.heist;
  const people = g.members.map((id, seat) => ({ id, seat, ...table.person(id) }));
  type Person = (typeof people)[number];
  const rules: [string, (p: Person) => boolean][] = [];
  const holds = (letter: string) => (p: Person) => p.name.toUpperCase().includes(letter);
  for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    rules.push([`One ${thief} has the letter ${letter} in their name.`, holds(letter)]);
    rules.push([`One ${thief} has no letter ${letter} in their name.`, (p) => !holds(letter)(p)]);
  }
  for (const length of [3, 4, 5, 6, 7]) rules.push([`One ${thief} has a name longer than ${length} letters.`, (p) => p.name.length > length]);
  COLOURS.forEach((colour, i) => rules.push([`One ${thief} is ${colour}.`, (p) => p.avatar % COLOURS.length === i]));
  for (const other of people) {
    rules.push([`One ${thief} joined before ${other.name}.`, (p) => p.seat < other.seat]);
    rules.push([`One ${thief} joined after ${other.name}.`, (p) => p.seat > other.seat]);
  }
  const fits = (rule: (typeof rules)[number], who: Person[]) => who.some(rule[1]);
  const thieves = people.filter((p) => g.thieves.includes(p.id));
  const guests = people.filter((p) => !g.thieves.includes(p.id));
  const truths = shuffle(rules.filter((r) => fits(r, thieves) && !people.every(r[1])), table.random);
  const lies = shuffle(rules.filter((r) => fits(r, guests) && !fits(r, thieves)), table.random);
  const truthCount = Math.min(2, truths.length);
  return shuffle([...truths.slice(0, truthCount), ...lies.slice(0, 3 - truthCount)].map(([text]) => text), table.random);
}

export const cake: PartyGame<M> = {
  begin(table, cup) {
    return {
      at: 'night', night: 1,
      groups: split(table, 7, 5).map((members) => ({
        members, thieves: chooseSecret(members, Math.max(1, Math.round(members.length / table.settings.heist.playersPerThief)), cup, table),
        thefts: [], clues: {}, votes: {}, searched: [], hunches: {}, result: { id: null, guilty: false, returnedTo: null },
      })),
    };
  },

  next(m, table, cup) {
    switch (m.at) {
      case 'night':
        for (const g of m.groups) {
          const clues = makeClues(g, table);
          g.votes = {};
          g.clues = Object.fromEntries(shuffle(g.members, table.random).map((id, i) => [id, clues[i % clues.length]!]));
          // Being robbed earns revenge.
          for (const t of g.thefts) if (t.night === m.night && cup.fights[t.victim]) cup.fights[t.victim]!.ammo++;
        }
        return { ...m, at: 'morning' };
      case 'morning':
        for (const g of m.groups) search(g, m.night, table, cup.said);
        return { ...m, at: 'search' };
      case 'search':
        return m.night < table.settings.heist.nights ? { ...m, at: 'night', night: m.night + 1 } : { ...m, at: 'replay' };
      case 'replay':
        return null;
    }
  },

  /** Guests want their own slice safe and a nose for thieves. Thieves want slices they got to keep. */
  points({ groups }) {
    const points: Record<string, number> = {};
    for (const g of groups) {
      const gone = missing(g);
      for (const id of g.members) {
        points[id] = g.thieves.includes(id)
          ? 2 * g.thefts.filter((t) => t.thief === id && !t.returned).length
          : (gone.has(id) ? 0 : 2) + (g.hunches[id] ?? 0);
      }
    }
    return points;
  },

  waiting(m) {
    // Nights always run their full time. Ending early would show that a thief had finished.
    return m.at === 'morning' ? m.groups.map((g) => ({ who: g.members, done: g.votes })) : null;
  },

  move(m, _table, cup, me, move) {
    const g = m.groups.find((group) => group.members.includes(me));
    if (!g || move.t !== 'vote') return false;
    if (m.at === 'morning') {
      if (g.searched.some((s) => s.id === move.choice)) return false;
      return voteFor(g.votes, g.members, cup, me, move.choice);
    }
    // Every phone sends every tap. Only a thief's first tap on a slice they can take means anything.
    if (m.at !== 'night' || !g.thieves.includes(me) || !g.members.includes(move.choice)) return false;
    if (g.thefts.some((t) => t.thief === me && t.night === m.night)) return false;
    if (g.thieves.includes(move.choice) || missing(g).has(move.choice)) return false;
    g.thefts.push({ night: m.night, thief: me, victim: move.choice, returned: false, said: null });
    return true;
  },

  view(m, table, _cup, me) {
    const g = tableOf(m.groups, me);
    if (!g) return { at: 'waiting' };
    const { heist } = table.theme;
    const nights = table.settings.heist.nights;
    switch (m.at) {
      case 'night':
        return {
          at: 'night', night: m.night, nights, owners: g.members, line: heist.night, art: heist.art,
          partners: g.thieves.includes(me) ? g.thieves.filter((id) => id !== me) : null,
        };
      case 'morning':
        return {
          at: 'morning', night: m.night, nights, thing: heist.thing, members: g.members, searched: g.searched,
          robbed: g.thefts.filter((t) => t.night === m.night).map((t) => t.victim),
          clue: me === '' ? '' : (g.clues[me] ?? ''),
          mine: g.votes[me] ?? null, progress: progress({ who: g.members, done: g.votes }, table),
        };
      case 'search':
        return { at: 'search', ...g.result, thing: heist.thing, thief: heist.thief };
      case 'replay':
        return { at: 'replay', thieves: g.thieves, thief: heist.thief, thing: heist.thing, thefts: g.thefts, searched: g.searched };
    }
  },
};

function search(g: Group, night: number, table: Table, said: Record<string, string>): void {
  for (const t of g.thefts) if (t.night === night) t.said = said[t.thief] ?? null;
  for (const [id, choice] of Object.entries(g.votes)) if (g.thieves.includes(choice)) g.hunches[id] = (g.hunches[id] ?? 0) + 1;
  const id = pickOne(mostVoted(g.votes).filter((choice) => g.members.includes(choice)), table.random) ?? null;
  const guilty = id !== null && g.thieves.includes(id);
  const loot = g.thefts.findLast((t) => t.thief === id && !t.returned);
  if (loot) loot.returned = true;
  if (id) g.searched.push({ id, guilty });
  g.result = { id, guilty, returnedTo: loot?.victim ?? null };
}
