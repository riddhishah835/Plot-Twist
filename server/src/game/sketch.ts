import { isDrawing, LIMITS, type SketchStep } from '@plot-twist/shared';
import { chooseSecret, draw, mostVoted, progress, shuffle, split, spotted, tableOf, voteFor, written, type PartyGame } from './state.ts';

/** Draw, say, draw, say. Ending on words makes it easy to see what survived. */
const STEPS = 4;
/** Playing back every story would take longer than drawing them. */
const STORIES_SHOWN = 4;

interface Story {
  prompt: string;
  steps: SketchStep[];
}

export interface Group {
  members: string[];
  saboteurs: string[];
  thing: string;
  spot: string[];
  /** Story `s` is with member `(s + round) % members` in each round. */
  stories: Story[];
  handed: Record<string, string>;
  /** Which stories are played back, by number. */
  shown: number[];
  votes: Record<string, string>;
}
type M = { at: 'draw' | 'describe' | 'show' | 'blame' | 'sabotage'; round: number; turn: number; groups: Group[] };

const storyOf = (g: Group, me: string, round: number): Story | undefined => {
  const seat = g.members.indexOf(me);
  return seat < 0 ? undefined : g.stories[(seat + g.members.length - (round % g.members.length)) % g.members.length];
};

const lastText = (s: Story) => s.steps.findLast((step) => step.text)?.text ?? s.prompt;

/** Ignores part-words, so a "ducking boxer" is not a duck but "ducks" are. */
export function survived(text: string, spot: readonly string[]): boolean {
  const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u);
  return spot.some((s) => {
    const word = s.toLowerCase().trim();
    if (!word) return false;
    return /^[\p{L}\p{N}]+$/u.test(word) ? words.some((w) => w === word || w === `${word}s` || w === `${word}es`) : text.toLowerCase().includes(word);
  });
}
const kept = (g: Group) => g.stories.map((s, i) => (survived(s.steps.at(-1)?.text ?? '', g.spot) ? i : -1)).filter((i) => i >= 0);

export const sketch: PartyGame<M> = {
  begin(table, cup) {
    const seats = split(table, 6, 5);
    const things = draw(table, seats.length, (theme) => theme.smuggle, (s) => s.thing);
    return {
      at: 'draw', round: 0, turn: 0,
      groups: seats.map((members, i) => ({
        members, saboteurs: chooseSecret(members, 1, cup, table), ...things[i % things.length]!,
        stories: draw(table, members.length, (theme) => theme.sketches).map((prompt) => ({ prompt, steps: [] })),
        handed: {}, shown: [], votes: {},
      })),
    };
  },

  next(m, table) {
    if (m.at === 'draw' || m.at === 'describe') {
      for (const g of m.groups) {
        for (const id of g.members) {
          const text = g.handed[id] ?? null;
          storyOf(g, id, m.round)?.steps.push({ id, drawing: m.at === 'draw' ? text : null, text: m.at === 'draw' ? null : text });
        }
        g.handed = {};
      }
      if (m.round + 1 < STEPS) return { ...m, at: m.at === 'draw' ? 'describe' : 'draw', round: m.round + 1 };
      for (const g of m.groups) {
        // The sabotaged ones are the funniest, so they are never left out.
        const good = kept(g);
        const others = g.stories.map((_, i) => i).filter((i) => !good.includes(i));
        g.shown = shuffle([...shuffle(good, table.random), ...shuffle(others, table.random)].slice(0, STORIES_SHOWN), table.random);
      }
      return { ...m, at: 'show' };
    }
    if (m.at === 'show') {
      const turns = Math.max(...m.groups.map((g) => g.shown.length));
      return m.turn + 1 < turns ? { ...m, turn: m.turn + 1 } : { ...m, at: 'blame' };
    }
    return m.at === 'blame' ? { ...m, at: 'sabotage' } : null;
  },

  /** A saboteur gets three for escaping and up to three for what survived. A right vote is worth two. */
  points({ groups }) {
    const points: Record<string, number> = {};
    for (const g of groups) {
      const caught = mostVoted(g.votes);
      for (const id of g.members) {
        if (g.saboteurs.includes(id)) points[id] = (caught.includes(id) ? 0 : 3) + Math.min(3, kept(g).length);
        else points[id] = spotted(g.votes[id], g.saboteurs) ? 2 : 0;
      }
    }
    return points;
  },

  waiting(m) {
    if (m.at === 'blame') return m.groups.map((g) => ({ who: g.members, done: g.votes }));
    return m.at === 'draw' || m.at === 'describe' ? m.groups.map((g) => ({ who: g.members, done: g.handed })) : null;
  },

  move(m, _table, cup, me, move) {
    const g = m.groups.find((group) => group.members.includes(me));
    if (!g) return false;
    if (m.at === 'blame' && move.t === 'vote') return voteFor(g.votes, g.members, cup, me, move.choice);
    if (move.t !== 'answer') return false;
    const good = m.at === 'draw' ? (isDrawing(move.text) ? move.text : '') : m.at === 'describe' ? written(cup, move.text, LIMITS.sketch) : '';
    if (good) g.handed[me] = good;
    return good !== '';
  },

  view(m, table, _cup, me) {
    const g = tableOf(m.groups, me);
    if (!g) return { at: 'waiting' };
    switch (m.at) {
      case 'draw':
      case 'describe': {
        const story = storyOf(g, me, m.round);
        const drawing = m.at === 'describe' ? (story?.steps.at(-1)?.drawing ?? null) : null;
        return {
          at: m.at, drawing,
          // Words stand in when the last artist handed in nothing, so the story carries on.
          prompt: story && drawing === null ? lastText(story) : null,
          smuggle: g.saboteurs.includes(me) ? g.thing : null,
          mine: g.handed[me] ?? null, progress: progress({ who: g.members, done: g.handed }, table),
        };
      }
      case 'show': {
        const turn = m.turn % g.shown.length;
        const story = g.stories[g.shown[turn]!]!;
        return { at: 'show', prompt: story.prompt, steps: story.steps, turn: turn + 1, turns: g.shown.length };
      }
      case 'blame':
        return {
          at: 'blame', thing: g.thing, members: g.members,
          mine: g.votes[me] ?? null, progress: progress({ who: g.members, done: g.votes }, table),
        };
      case 'sabotage': {
        const caught = mostVoted(g.votes);
        return {
          at: 'sabotage', thing: g.thing, stories: g.stories.length, blamed: caught.filter((id) => g.members.includes(id)),
          saboteurs: g.saboteurs.map((id) => ({ id, escaped: !caught.includes(id), survived: kept(g).length })),
        };
      }
    }
  },
};
