import { NOBODY, themeProblems, type PlayMessage, type Theme, type TwistId } from '@plot-twist/shared';
import { describe, expect, it } from 'vitest';
import houseParty from '../../themes/house-party.json';
import { advance, award, deadline, everyoneDone, play, standings, startCup, view } from '../src/game/cup.ts';
import type { CupState, Group, Table } from '../src/game/state.ts';
import { deal, results } from '../src/game/wrong-question.ts';

/** Repeatable dice, so a failure can be run again. */
function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const makeTable = (count: number, seed = 1): Table => {
  const players = Array.from({ length: count }, (_, i) => `p${i + 1}`);
  return { players, online: new Set(players), nameOf: (id) => id.toUpperCase(), theme: houseParty as Theme, used: [], random: dice(seed) };
};
type Loose = PlayMessage extends infer M ? (M extends { step: number } ? Omit<M, 'step'> : never) : never;
const act = (cup: CupState, table: Table, me: string, move: Loose, host = false) =>
  play(cup, table, me, host, { ...move, step: cup.step } as PlayMessage, 0, 1);
/** Moves time on until the cup reaches a moment. */
function goTo(cup: CupState, table: Table, at: CupState['moment']['at']) {
  for (let i = 0; cup.moment.at !== at; i++) {
    if (i > 100) throw new Error(`never reached ${at}`);
    advance(cup, table, 0, 1);
  }
}
const groupsOf = (cup: CupState): Group[] => ('groups' in cup.moment ? cup.moment.groups : []);
const trialOf = (cup: CupState) => {
  if (!('trial' in cup.moment)) throw new Error('not in the final');
  return cup.moment.trial;
};

it('has a house party theme with nothing missing', () => {
  expect(themeProblems(houseParty as Theme)).toEqual([]);
});

describe('Wrong Question', () => {
  it('splits a big room into tables of 4 to 8 and gives each one odd player', () => {
    for (let count = 3; count <= 60; count++) {
      const table = makeTable(count, count);
      const groups = deal(table, []);
      expect(groups.flatMap((g) => g.members).sort()).toEqual([...table.players].sort());
      for (const g of groups) {
        expect(g.odd).toHaveLength(1);
        if (count >= 4) expect(g.members.length).toBeGreaterThanOrEqual(4);
        expect(g.members.length).toBeLessThanOrEqual(8);
      }
    }
  });

  it('never tells anyone who is odd before the vote', () => {
    const table = makeTable(6);
    const cup = startCup(3, 0, 1);
    goTo(cup, table, 'answer');
    const group = groupsOf(cup)[0]!;
    for (const id of table.players) {
      const seen = view(cup, table, id);
      expect(JSON.stringify(seen)).not.toContain('odd');
      expect(seen).toMatchObject({ question: group.odd.includes(id) ? group.pair.odd : group.pair.ask });
    }
    goTo(cup, table, 'argue');
    for (const id of table.players) {
      expect(JSON.stringify(view(cup, table, id)).includes(group.pair.odd)).toBe(group.odd.includes(id));
    }
  });

  it('pays the odd one for escaping and voters for spotting them', () => {
    const base = { pair: houseParty.wrongQuestion[0] as Group['pair'], members: ['a', 'b', 'c', 'd'], answers: {}, lines: [] };
    expect(results([{ ...base, odd: ['a'], votes: { b: 'a', c: 'a', d: 'b' } }])).toEqual({ a: 0, b: 2, c: 2, d: 0 });
    expect(results([{ ...base, odd: ['a'], votes: { b: 'a', c: 'b', d: 'b' } }])).toEqual({ a: 3, b: 2, c: 0, d: 0 });
    expect(results([{ ...base, odd: [], votes: { a: NOBODY, b: 'a' } }])).toEqual({ a: 2, b: 0, c: 0, d: 0 });
    expect(results([{ ...base, odd: ['a'], votes: {} }]).a).toBe(3);
  });

  it('moves on as soon as everyone has answered, and ignores late and cheating moves', () => {
    const table = makeTable(4);
    const cup = startCup(3, 0, 1);
    goTo(cup, table, 'answer');
    groupsOf(cup)[0]!.pair = { kind: 'number', ask: 'x', odd: 'y' };
    expect(act(cup, table, 'p1', { t: 'answer', text: 'lots' })).toBe(false);
    const old = cup.step;
    for (const id of table.players) expect(act(cup, table, id, { t: 'answer', text: '007' })).toBe(true);
    expect(cup.moment.at).toBe('argue');
    expect(groupsOf(cup)[0]!.answers.p1).toBe('7');
    expect(play(cup, table, 'p1', false, { t: 'answer', step: old, text: '9' }, 0, 1)).toBe(false);
    expect(act(cup, table, 'p1', { t: 'vote', choice: 'p1' })).toBe(false);
    expect(act(cup, table, 'p1', { t: 'vote', choice: NOBODY })).toBe(false);
    expect(act(cup, table, 'stranger', { t: 'vote', choice: 'p1' })).toBe(false);
    expect(act(cup, table, 'p1', { t: 'next' }, true)).toBe(false);
  });

  it('does not wait for players who have gone', () => {
    const table = makeTable(4);
    const cup = startCup(3, 0, 1);
    goTo(cup, table, 'answer');
    table.online = new Set(['p1', 'p2', 'p3']);
    groupsOf(cup)[0]!.pair = { kind: 'text', ask: 'x', odd: 'y' };
    for (const id of ['p1', 'p2', 'p3']) act(cup, table, id, { t: 'answer', text: 'tea' });
    expect(cup.moment.at).toBe('argue');
  });
});

describe('the cup', () => {
  it('gives points by place, with ties sharing the better one', () => {
    const cup = startCup(5, 0, 1);
    award(cup, { a: 3, b: 2, c: 2, d: 0 }, ['a', 'b', 'c', 'd']);
    expect(cup.gains).toEqual({ a: 10, b: 8, c: 8, d: 5 });
    award(cup, { a: 0, b: 3, c: 0, d: 0 }, ['a', 'b', 'c', 'd']);
    expect(cup.scores).toEqual({ a: 18, b: 18, c: 16, d: 13 });
  });

  it('flips the standings under Lowest score wins', () => {
    const cup = startCup(5, 0, 1);
    cup.scores = { a: 10, b: 4, c: 7 };
    expect(standings(cup, ['a', 'b', 'c']).map((r) => r.id)).toEqual(['a', 'c', 'b']);
    cup.twists = ['lowest'];
    expect(standings(cup, ['a', 'b', 'c']).map((r) => r.id)).toEqual(['b', 'c', 'a']);
  });

  it('passes points along under Play for your left', () => {
    const cup = startCup(5, 0, 1);
    cup.twists = ['left'];
    award(cup, { a: 3, b: 0, c: 0 }, ['a', 'b', 'c']);
    expect(cup.gains).toEqual({ b: 10, c: 8, a: 8 });
  });

  it('keeps only emojis under Emojis only, and never asks for a number', () => {
    for (let seed = 1; seed < 20; seed++) {
      const table = makeTable(5, seed);
      const cup = startCup(5, 0, 1);
      cup.twists = ['emojis'];
      goTo(cup, table, 'answer');
      expect(groupsOf(cup)[0]!.pair.kind).toBe('text');
      expect(act(cup, table, 'p1', { t: 'answer', text: 'pizza 12' })).toBe(false);
      act(cup, table, 'p1', { t: 'answer', text: 'my 🍕 and 👨‍👩‍👧!' });
      expect(groupsOf(cup)[0]!.answers.p1).toBe('🍕👨‍👩‍👧');
    }
  });

  it('sometimes has two odd players and sometimes none under Maybe nobody', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed < 60; seed++) seen.add(deal(makeTable(6, seed), ['nobody'])[0]!.odd.length);
    expect([...seen].sort()).toEqual([0, 1, 2].filter((n) => seen.has(n)));
    expect(seen.has(0) && seen.has(2)).toBe(true);
  });

  it('lets only last place pick the twist, and the room picks if they do not', () => {
    const table = makeTable(5);
    const cup = startCup(5, 0, 1);
    goTo(cup, table, 'standings');
    cup.scores = { p1: 9, p2: 8, p3: 1, p4: 7, p5: 6 };
    goTo(cup, table, 'twist');
    if (cup.moment.at !== 'twist') throw new Error();
    expect(cup.moment.picker).toBe('p3');
    const wanted = cup.moment.options[1] as TwistId;
    expect(act(cup, table, 'p1', { t: 'twist', twist: wanted })).toBe(false);
    expect(act(cup, table, 'p3', { t: 'twist', twist: wanted })).toBe(true);
    expect(cup.twists).toEqual([wanted]);
    goTo(cup, table, 'standings');
    goTo(cup, table, 'ruling');
    expect(cup.twists).toHaveLength(2);
  });

  it('waits a moment past the clock for typed answers to arrive', () => {
    const cup = startCup(3, 1_000, 1);
    expect(deadline(cup, 1)).toBe(5_000);
    advance(cup, makeTable(4), 5_000, 1);
    expect(cup.endsAt).toBe(35_000);
    expect(deadline(cup, 1)).toBe(36_500);
  });
});

describe('the Worst Alibi final', () => {
  const final = (count: number, seed = 3) => {
    const table = makeTable(count, seed);
    const cup = startCup(3, 0, 1);
    cup.number = 2;
    goTo(cup, table, 'standings');
    cup.scores = Object.fromEntries(table.players.map((id, i) => [id, 100 - i]));
    cup.twists = [];
    goTo(cup, table, 'ruling');
    cup.twists = [];
    goTo(cup, table, 'final');
    return { table, cup, trial: trialOf(cup) };
  };

  it('sends the top four in, each with their own three things to explain', () => {
    const { trial, cup, table } = final(9);
    expect(trial.finalists).toEqual(['p1', 'p2', 'p3', 'p4']);
    const all = Object.values(trial.evidence).flat();
    expect(all).toHaveLength(12);
    expect(new Set(all).size).toBe(12);
    expect(all.join()).not.toContain('{friend}');
    goTo(cup, table, 'alibi');
    expect(view(cup, table, 'p9')).toMatchObject({ evidence: null });
  });

  it('bribes one juror in secret', () => {
    const { trial, cup, table } = final(9);
    const [juror] = Object.keys(trial.bribes);
    expect(trial.finalists).not.toContain(juror);
    goTo(cup, table, 'jury');
    for (const id of table.players) {
      const seen = view(cup, table, id);
      expect(seen.at === 'jury' && seen.bribe).toBe(id === juror ? trial.bribes[id] : null);
    }
  });

  it('lets everyone vote for someone else in a small room', () => {
    const { cup, table, trial } = final(4);
    expect(trial.bribes).toEqual({});
    goTo(cup, table, 'jury');
    expect(act(cup, table, 'p1', { t: 'vote', choice: 'p1' })).toBe(false);
    act(cup, table, 'p1', { t: 'vote', choice: 'p2' });
    act(cup, table, 'p2', { t: 'vote', choice: 'p3' });
    act(cup, table, 'p3', { t: 'vote', choice: 'p2' });
    act(cup, table, 'p4', { t: 'vote', choice: 'p2' });
    expect(cup.moment.at).toBe('verdict');
    goTo(cup, table, 'winner');
    expect(view(cup, table, 'p1')).toMatchObject({ winner: 'p2' });
  });

  it('settles a tie with one more question, for the tied players only', () => {
    const { cup, table, trial } = final(9);
    goTo(cup, table, 'jury');
    const votes: Record<string, string> = { p5: 'p2', p6: 'p2', p7: 'p3', p8: 'p3', p9: 'p1' };
    for (const [id, choice] of Object.entries(votes)) act(cup, table, id, { t: 'vote', choice });
    expect(cup.moment.at).toBe('question');
    expect(trial.contenders).toEqual(['p2', 'p3']);
    expect(trial.guilty).toBe('p4');
    goTo(cup, table, 'jury');
    expect(act(cup, table, 'p5', { t: 'vote', choice: 'p1' })).toBe(false);
    goTo(cup, table, 'verdict');
    expect(trial.contenders).toEqual(['p2']);
  });

  it('never finds the winner guilty', () => {
    for (let seed = 1; seed < 40; seed++) {
      const { cup, table, trial } = final(6, seed);
      goTo(cup, table, 'verdict');
      expect(trial.guilty).not.toBe(trial.contenders[0]);
    }
  });
});

it('reaches a winner whatever players do, in rooms of every size', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const random = dice(seed);
    const table = makeTable(3 + (seed % 22), seed);
    const cup = startCup(([3, 5, 8] as const)[seed % 3]!, 0, 1);
    const crowd = [...table.players];
    for (let i = 0; cup.moment.at !== 'winner'; i++) {
      if (i > 2_000) throw new Error(`cup ${seed} got stuck at ${cup.moment.at}`);
      const me = crowd[Math.floor(random() * crowd.length)]!;
      const seen = view(cup, table, me);
      const other = crowd[Math.floor(random() * crowd.length)]!;
      // People drop, come back, and leave for good.
      if (random() < 0.05) table.online = new Set(crowd.filter(() => random() < 0.8));
      if (random() < 0.01 && table.players.length > 1) table.players = table.players.filter((id) => id !== other);
      if (random() < 0.15 || everyoneDone(cup, table)) advance(cup, table, 0, 1);
      else if (seen.at === 'twist') act(cup, table, me, { t: 'twist', twist: seen.options[0]! });
      else if (seen.at === 'question') act(cup, table, me, { t: 'vote', choice: String(Math.floor(random() * 4)) });
      else if (seen.at === 'argue' || seen.at === 'jury') act(cup, table, me, { t: 'vote', choice: other });
      else act(cup, table, me, { t: 'answer', text: random() < 0.5 ? '12' : '🐐 goat' });
      for (const id of crowd) JSON.stringify(view(cup, table, id));
    }
    expect(crowd).toContain((cup.moment as { winner: string }).winner);
  }
});
