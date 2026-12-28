import { LIMITS } from '@plot-twist/shared';
import { draw, pickOne, progress, shuffle, split, tableOf, written, type PartyGame, type Table } from './state.ts';

export interface Group {
  /** Holds {whose}, which each phone gets filled in for its own player. */
  prompt: string;
  members: string[];
  star: string;
  answers: Record<string, string>;
  /** What voters choose from. The same answer written twice is one option with two writers. */
  options: { text: string; writers: string[] }[];
  votes: Record<string, string>;
}
type M = { at: 'pretend' | 'believe' | 'unmask'; groups: Group[] };

const isReal = (g: Group, option: Group['options'][number]) => option.writers.includes(g.star);

function collect(g: Group, table: Table): Group['options'] {
  const byText = new Map<string, { text: string; writers: string[] }>();
  for (const [id, text] of Object.entries(g.answers)) {
    const key = text.toLowerCase().replace(/[\s.!?]+$/, '');
    const same = byText.get(key);
    if (same) same.writers.push(id);
    else byText.set(key, { text, writers: [id] });
  }
  return shuffle([...byText.values()], table.random);
}

const votersOf = (g: Group) => g.members.filter((id) => id !== g.star && g.options.some((o) => !o.writers.includes(id)));

function questionFor(g: Group, table: Table, me: string): string {
  return g.prompt.replaceAll('{whose}', () => (me === g.star ? 'your' : `${table.person(g.star).name}’s`));
}

export const fakeFriend: PartyGame<M> = {
  begin(table) {
    const seats = split(table, 6, 4);
    const prompts = draw(table, seats.length, (theme) => theme.aboutFriend);
    return {
      at: 'pretend',
      groups: seats.map((members, i) => ({
        prompt: prompts[i % prompts.length]!, members, answers: {}, options: [], votes: {},
        star: pickOne(members.filter((id) => table.online.has(id)), table.random) ?? members[0]!,
      })),
    };
  },

  next(m, table) {
    if (m.at === 'believe') return { at: 'unmask', groups: m.groups };
    if (m.at === 'unmask') return null;
    for (const g of m.groups) g.options = collect(g, table);
    return { at: 'believe', groups: m.groups };
  },

  /** Two for finding the truth or writing it by accident, and one for each person your fake fools. */
  points({ groups }) {
    const points: Record<string, number> = {};
    for (const g of groups) {
      for (const id of g.members) points[id] = 0;
      for (const [i, option] of g.options.entries()) {
        const believers = Object.keys(g.votes).filter((id) => g.votes[id] === String(i));
        const real = isReal(g, option);
        for (const id of believers) if (real && id in points) points[id]! += 2;
        for (const id of option.writers) {
          if (!(id in points)) continue;
          points[id]! += believers.length + (real && id !== g.star ? 2 : 0);
        }
      }
    }
    return points;
  },

  waiting(m) {
    if (m.at === 'unmask') return null;
    return m.groups.map((g) => (m.at === 'pretend' ? { who: g.members, done: g.answers } : { who: votersOf(g), done: g.votes }));
  },

  move(m, _table, cup, me, move) {
    const g = m.groups.find((group) => group.members.includes(me));
    if (!g) return false;
    if (m.at === 'pretend' && move.t === 'answer') {
      const text = written(cup, move.text, LIMITS.sketch);
      if (text) g.answers[me] = text;
      return text !== '';
    }
    if (m.at !== 'believe' || move.t !== 'vote' || !votersOf(g).includes(me)) return false;
    const option = g.options.find((_, i) => String(i) === move.choice);
    if (!option || option.writers.includes(me)) return false;
    g.votes[me] = move.choice;
    return true;
  },

  view(m, table, _cup, me) {
    const g = tableOf(m.groups, me);
    if (!g) return { at: 'waiting' };
    const shared = { star: g.star, question: questionFor(g, table, me) };
    if (m.at === 'pretend') {
      return { at: 'pretend', ...shared, mine: g.answers[me] ?? null, progress: progress({ who: g.members, done: g.answers }, table) };
    }
    if (m.at === 'believe') {
      const mine = g.options.findIndex((o) => o.writers.includes(me));
      const voters = votersOf(g);
      return {
        at: 'believe', ...shared, options: g.options.map((o) => o.text),
        // The star's own answer is the real one, which would be giving it away on a shared sofa.
        yourFake: mine < 0 || me === g.star ? null : mine,
        canVote: voters.includes(me), mine: g.votes[me] ?? null, progress: progress({ who: voters, done: g.votes }, table),
      };
    }
    const options = g.options.map((o, i) => ({
      text: o.text, writers: o.writers, real: isReal(g, o), fooled: g.members.filter((id) => g.votes[id] === String(i)),
    }));
    // The truth comes last.
    return { at: 'unmask', ...shared, options: options.sort((a, b) => Number(a.real) - Number(b.real) || a.fooled.length - b.fooled.length) };
  },
};
