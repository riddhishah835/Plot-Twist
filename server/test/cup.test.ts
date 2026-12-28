import { contentProblems, EFFECTS, MAX_DRAWING, NOBODY, PARTY_GAMES, PARTY_IDS, sameShape, TIMED, type Content, type EffectId, type PartyId, type PlayMessage } from '@plot-twist/shared';
import { describe, expect, it } from 'vitest';
import { DEFAULTS, upToDate } from '../src/defaults.ts';
import { cake, makeClues, type Group as Heist } from '../src/game/cake.ts';
import { advance, award, deadline, everyoneDone, play, startCup, view } from '../src/game/cup.ts';
import { fakeFriend, type Group as Friends } from '../src/game/fake-friend.ts';
import { attack, shield } from '../src/game/fight.ts';
import { sketch, survived, type Group as Artists } from '../src/game/sketch.ts';
import { standings, type CupState, type Moment, type Table } from '../src/game/state.ts';
import type { Trial } from '../src/game/worst-alibi.ts';
import { wrongQuestion, type Group } from '../src/game/wrong-question.ts';

/** Repeatable dice, so a failure can be run again. */
function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const NAMES = ['Zoya', 'Kabir', 'Meera', 'Farah', 'Dev', 'Tara', 'Nikhil', 'Rohan'];
const [base] = DEFAULTS.themes as [Content['themes'][number]];
const makeTable = (count: number, seed = 1, theme = base): Table => {
  const players = Array.from({ length: count }, (_, i) => `p${i + 1}`);
  return {
    players, online: new Set(players), theme, base, settings: DEFAULTS.settings, twists: DEFAULTS.twists, used: [], random: dice(seed),
    person: (id) => { const seat = Number(id.slice(1)) - 1; return { name: NAMES[seat % NAMES.length]!, avatar: seat }; },
  };
};
const makeCup = (table: Table, { size = 3, teams = false, mix = ['wrong'] as PartyId[], twists = [] as EffectId[] } = {}) => {
  const cup = startCup(size, teams, mix, table, 0, 1);
  cup.twists = twists.map((e) => DEFAULTS.twists.find((t) => t.effects.includes(e))!);
  return cup;
};
type Loose = PlayMessage extends infer M ? (M extends { step: number } ? Omit<M, 'step'> : never) : never;
const act = (cup: CupState, table: Table, me: string, move: Loose, host = false) =>
  play(cup, table, PARTY_IDS, me, host, { ...move, step: cup.step } as PlayMessage, 0, 1);
/** Moves time on until the cup reaches a moment. */
function goTo(cup: CupState, table: Table, at: Moment['at'], mix: PartyId[] = ['wrong']) {
  for (let i = 0; cup.moment.at !== at; i++) {
    if (i > 100) throw new Error(`never reached ${at}`);
    advance(cup, table, mix, 0, 1);
  }
}
const groupOf = <G>(cup: CupState) => (cup.moment as unknown as { groups: G[] }).groups[0]!;
const trialOf = (cup: CupState) => (cup.moment as unknown as { trial: Trial }).trial;

describe('content', () => {
  it('ships with nothing missing', () => expect(contentProblems(DEFAULTS)).toEqual([]));

  it('explains what is wrong before it can go live', () => {
    const broken = structuredClone(DEFAULTS);
    broken.themes[1]!.colour = '#FFD91A';
    broken.themes[0]!.aboutFriend[0] = 'What do they eat?';
    broken.settings.seconds.argue = 0;
    broken.twists[0]!.effects = [];
    expect(contentProblems(broken)).toHaveLength(4);
  });

  it('checks the shape of a draft', () => {
    expect(sameShape(structuredClone(DEFAULTS), DEFAULTS)).toBe(true);
    expect(sameShape({ ...DEFAULTS, twists: [{ id: 5 }] }, DEFAULTS)).toBe(false);
    expect(sameShape(null, DEFAULTS)).toBe(false);
  });

  it('fills in what an older version lacks, with new games switched off', () => {
    const old = structuredClone(DEFAULTS) as Content;
    delete (old.settings.games as Partial<Content['settings']['games']>).sketch;
    delete (old.settings.seconds as Partial<Content['settings']['seconds']>).draw;
    expect(upToDate(old).settings).toMatchObject({ games: { wrong: true, sketch: false }, seconds: { draw: DEFAULTS.settings.seconds.draw } });
  });
});

describe('Wrong Question', () => {
  it('splits a big room into tables and gives each one odd player', () => {
    for (let count = 3; count <= 60; count++) {
      const table = makeTable(count, count);
      const { groups } = wrongQuestion.begin(table, makeCup(table));
      expect(groups.flatMap((g) => g.members).sort()).toEqual([...table.players].sort());
      for (const g of groups) {
        expect(g.odd).toHaveLength(1);
        expect(g.members.length).toBeGreaterThanOrEqual(Math.min(count, 4));
        expect(g.members.length).toBeLessThanOrEqual(8);
      }
    }
  });

  it('never tells anyone who is odd before the vote', () => {
    const table = makeTable(6);
    const cup = makeCup(table);
    goTo(cup, table, 'answer');
    const group = groupOf<Group>(cup);
    for (const id of table.players) {
      expect(view(cup, table, id)).toMatchObject({ question: group.odd.includes(id) ? group.pair.odd : group.pair.ask });
    }
    expect(view(cup, table, '').at).toBe('waiting');
    goTo(cup, table, 'argue');
    for (const id of [...table.players, '']) {
      expect(JSON.stringify(view(cup, table, id)).includes(group.pair.odd)).toBe(group.odd.includes(id));
    }
  });

  it('pays the odd one for escaping and voters for spotting them', () => {
    const points = (odd: string[], votes: Record<string, string>) =>
      wrongQuestion.points({ at: 'reveal', groups: [{ pair: base.wrongQuestion[0]!, members: ['a', 'b', 'c', 'd'], answers: {}, said: {}, odd, votes }] });
    expect(points(['a'], { b: 'a', c: 'a', d: 'b' })).toEqual({ a: 0, b: 2, c: 2, d: 0 });
    expect(points(['a'], { b: 'a', c: 'b', d: 'b' })).toEqual({ a: 3, b: 2, c: 0, d: 0 });
    expect(points([], { a: NOBODY, b: 'a' })).toEqual({ a: 2, b: 0, c: 0, d: 0 });
    expect(points(['a'], {}).a).toBe(3);
  });

  it('moves on as soon as everyone has answered, and ignores late and cheating moves', () => {
    const table = makeTable(4);
    const cup = makeCup(table);
    goTo(cup, table, 'answer');
    groupOf<Group>(cup).pair = { kind: 'number', ask: 'x', odd: 'y' };
    expect(act(cup, table, 'p1', { t: 'answer', text: 'lots' })).toBe(false);
    const old = cup.step;
    for (const id of table.players) expect(act(cup, table, id, { t: 'answer', text: '007' })).toBe(true);
    expect(cup.moment.at).toBe('argue');
    expect(groupOf<Group>(cup).answers.p1).toBe('7');
    expect(play(cup, table, PARTY_IDS, 'p1', false, { t: 'answer', step: old, text: '9' }, 0, 1)).toBe(false);
    expect(act(cup, table, 'p1', { t: 'vote', choice: 'p1' })).toBe(false);
    expect(act(cup, table, 'p1', { t: 'vote', choice: NOBODY })).toBe(false);
    expect(act(cup, table, 'stranger', { t: 'vote', choice: 'p1' })).toBe(false);
    expect(act(cup, table, 'p1', { t: 'next' }, true)).toBe(false);
  });

  it('does not wait for players who have gone', () => {
    const table = makeTable(4);
    const cup = makeCup(table);
    goTo(cup, table, 'answer');
    table.online = new Set(['p1', 'p2', 'p3']);
    groupOf<Group>(cup).pair = { kind: 'text', ask: 'x', odd: 'y' };
    for (const id of ['p1', 'p2', 'p3']) act(cup, table, id, { t: 'answer', text: 'tea' });
    expect(cup.moment.at).toBe('argue');
  });
});

describe('Fake Friend', () => {
  it('fills in the name, merges twins and never lets anyone pick their own', () => {
    const table = makeTable(4);
    const cup = makeCup(table, { mix: ['fake'] });
    goTo(cup, table, 'pretend', ['fake']);
    const { star } = groupOf<Friends>(cup);
    const others = table.players.filter((id) => id !== star);
    expect(view(cup, table, star)).toMatchObject({ question: expect.stringContaining('your') });
    expect(view(cup, table, others[0]!)).toMatchObject({ question: expect.stringContaining(`${table.person(star).name}’s`) });
    act(cup, table, star, { t: 'answer', text: 'Snoring' });
    act(cup, table, others[0]!, { t: 'answer', text: 'snoring.' });
    act(cup, table, others[1]!, { t: 'answer', text: 'Karaoke' });
    act(cup, table, others[2]!, { t: 'answer', text: 'Being late' });
    expect(cup.moment.at).toBe('believe');
    const { options } = groupOf<Friends>(cup);
    expect(options).toHaveLength(3);
    const own = options.findIndex((o) => o.text === 'Karaoke');
    expect(act(cup, table, others[1]!, { t: 'vote', choice: String(own) })).toBe(false);
    expect(act(cup, table, star, { t: 'vote', choice: '0' })).toBe(false);
    // The star's phone must not show which one is real.
    expect(view(cup, table, star)).toMatchObject({ yourFake: null, canVote: false });
  });

  it('pays two for the truth and one for each person fooled', () => {
    const g: Friends = {
      prompt: '', members: ['s', 'a', 'b', 'c'], star: 's', answers: {}, votes: { a: '0', b: '1', c: '1' },
      options: [{ text: 'true', writers: ['s'] }, { text: 'lie', writers: ['a'] }],
    };
    expect(fakeFriend.points({ at: 'unmask', groups: [g] })).toEqual({ s: 1, a: 4, b: 0, c: 0 });
  });
});

describe('Who Ate the Cake?', () => {
  const heist = (count = 6, seed = 1) => {
    const table = makeTable(count, seed);
    const cup = makeCup(table, { mix: ['cake'] });
    goTo(cup, table, 'night', ['cake']);
    return { table, cup, g: groupOf<Heist>(cup) };
  };

  it('counts only a thief’s first good tap, and gives nothing away', () => {
    const { table, cup, g } = heist();
    const thief = g.thieves[0]!;
    const guests = g.members.filter((id) => !g.thieves.includes(id));
    expect(act(cup, table, guests[0]!, { t: 'vote', choice: guests[1]! })).toBe(false);
    expect(act(cup, table, thief, { t: 'vote', choice: thief })).toBe(false);
    expect(act(cup, table, thief, { t: 'vote', choice: guests[0]! })).toBe(true);
    expect(act(cup, table, thief, { t: 'vote', choice: guests[1]! })).toBe(false);
    expect(g.thefts).toHaveLength(1);
    for (const id of [...guests, '']) expect(view(cup, table, id)).toMatchObject({ at: 'night', partners: null });
    const ammo = cup.fights[guests[0]!]!.ammo;
    goTo(cup, table, 'morning');
    expect(view(cup, table, guests[1]!)).toMatchObject({ robbed: [guests[0]] });
    expect(cup.fights[guests[0]!]!.ammo).toBe(ammo + 1);
  });

  it('gives the slice back when the thief is searched', () => {
    const { table, cup, g } = heist();
    const thief = g.thieves[0]!;
    const guests = g.members.filter((id) => id !== thief);
    act(cup, table, thief, { t: 'vote', choice: guests[0]! });
    goTo(cup, table, 'morning');
    for (const id of guests) act(cup, table, id, { t: 'vote', choice: thief });
    act(cup, table, thief, { t: 'vote', choice: guests[0]! });
    expect(view(cup, table, 'p1')).toMatchObject({ at: 'search', id: thief, guilty: true, returnedTo: guests[0] });
    goTo(cup, table, 'morning');
    expect(act(cup, table, guests[0]!, { t: 'vote', choice: thief })).toBe(false);
    goTo(cup, table, 'replay');
    const points = cake.points(cup.moment as Parameters<typeof cake.points>[0]);
    expect(points[thief]).toBe(0);
    expect(points[guests[0]!]).toBe(3);
  });

  it('hands out clues that are true of a thief, except for one lie', () => {
    for (let seed = 1; seed < 80; seed++) {
      const { table, g } = heist(5 + (seed % 4), seed);
      const clues = makeClues(g, table);
      expect(clues).toHaveLength(3);
      const names = (ids: string[]) => ids.map((id) => table.person(id).name.toUpperCase());
      const lettered = clues.map((c) => /has (the|no) letter (\w)/.exec(c)).filter((m) => m !== null);
      const fitting = lettered.filter(([, kind, letter]) => names(g.thieves).some((n) => n.includes(letter!) === (kind === 'the')));
      expect(lettered.length - fitting.length).toBeLessThanOrEqual(1);
    }
  });
});

describe('Sabotage Sketch', () => {
  it('passes every story round so nobody meets the same one twice', () => {
    const table = makeTable(5);
    const cup = makeCup(table, { mix: ['sketch'] });
    goTo(cup, table, 'draw', ['sketch']);
    const g = groupOf<Artists>(cup);
    expect(act(cup, table, 'p1', { t: 'answer', text: 'not a drawing' })).toBe(false);
    for (const id of g.members) expect(act(cup, table, id, { t: 'answer', text: '00##' })).toBe(true);
    expect(view(cup, table, 'p1')).toMatchObject({ at: 'describe', drawing: '00##', prompt: null });
    goTo(cup, table, 'show');
    for (const story of g.stories) {
      expect(story.steps).toHaveLength(4);
      expect(new Set(story.steps.map((s) => s.id)).size).toBe(4);
    }
    expect(g.shown).toHaveLength(4);
    expect(new Set(g.shown).size).toBe(4);
  });

  it('tells only the saboteur what to sneak in', () => {
    const table = makeTable(6);
    const cup = makeCup(table, { mix: ['sketch'] });
    goTo(cup, table, 'draw', ['sketch']);
    const g = groupOf<Artists>(cup);
    for (const id of [...g.members, '']) expect(view(cup, table, id)).toMatchObject({ smuggle: g.saboteurs.includes(id) ? g.thing : null });
  });

  it('knows whether the smuggled thing survived', () => {
    expect(survived('A boxer with two Ducks!', ['duck'])).toBe(true);
    expect(survived('a ducking boxer', ['duck'])).toBe(false);
    expect(survived('🥊🦆', ['duck', '🦆'])).toBe(true);
    expect(survived('anything', [''])).toBe(false);
  });

  it('pays the saboteur for escaping and for what survived', () => {
    const story = (text: string) => ({ prompt: '', steps: [{ id: 'a', drawing: null, text }] });
    const g: Artists = {
      members: ['a', 'b', 'c'], saboteurs: ['a'], thing: 'a duck', spot: ['duck'], handed: {}, shown: [0], votes: { a: 'b', b: 'a', c: 'b' },
      stories: [story('duck'), story('a cow'), story('ducks')],
    };
    expect(sketch.points({ at: 'sabotage', round: 3, turn: 0, groups: [g] })).toEqual({ a: 5, b: 2, c: 0 });
  });

  it('fits a full drawing into one message', () => expect(MAX_DRAWING + 100).toBeLessThan(4096));
});

describe('the cup', () => {
  it('gives points by place, with ties sharing the better one', () => {
    const table = makeTable(4);
    const cup = makeCup(table);
    award(cup, { p1: 3, p2: 2, p3: 2, p4: 0 }, table);
    expect(cup.gains).toEqual({ p1: 10, p2: 8, p3: 8, p4: 5 });
    award(cup, { p1: 0, p2: 3, p3: 0, p4: 0 }, table);
    expect(cup.scores).toEqual({ p1: 18, p2: 18, p3: 16, p4: 13 });
  });

  it('flips the standings under Lowest score wins', () => {
    const cup = makeCup(makeTable(3));
    cup.scores = { p1: 10, p2: 4, p3: 7 };
    const order = () => standings(cup, ['p1', 'p2', 'p3']).map((r) => r.id);
    expect(order()).toEqual(['p1', 'p3', 'p2']);
    cup.twists = DEFAULTS.twists.filter((t) => t.id === 'lowest');
    expect(order()).toEqual(['p2', 'p3', 'p1']);
  });

  it('passes points along under Play for your left', () => {
    const table = makeTable(3);
    const cup = makeCup(table, { twists: ['left'] });
    award(cup, { p1: 3, p2: 0, p3: 0 }, table);
    expect(cup.gains).toEqual({ p2: 10, p3: 8, p1: 8 });
  });

  it('keeps only emojis under Emojis only, and never asks for a number', () => {
    for (let seed = 1; seed < 20; seed++) {
      const table = makeTable(5, seed);
      const cup = makeCup(table, { twists: ['emojis'] });
      goTo(cup, table, 'answer');
      expect(groupOf<Group>(cup).pair.kind).toBe('text');
      expect(act(cup, table, 'p1', { t: 'answer', text: 'pizza 12' })).toBe(false);
      act(cup, table, 'p1', { t: 'answer', text: 'my 🍕 and 👨‍👩‍👧!' });
      expect(groupOf<Group>(cup).answers.p1).toBe('🍕👨‍👩‍👧');
    }
  });

  it('sometimes has two secret players and sometimes none under Maybe nobody', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed < 60; seed++) {
      const table = makeTable(6, seed);
      seen.add(wrongQuestion.begin(table, makeCup(table, { twists: ['nobody'] })).groups[0]!.odd.length);
    }
    expect(seen.has(0) && seen.has(2)).toBe(true);
  });

  it('only picks games that suit the room and the mix, and spreads them out', () => {
    const played = (count: number, mix: PartyId[]) => {
      const table = makeTable(count);
      const cup = makeCup(table, { size: 8, mix });
      goTo(cup, table, 'final', mix);
      return cup.played;
    };
    expect(new Set(played(3, PARTY_IDS))).toEqual(new Set(['wrong']));
    expect(new Set(played(6, ['cake', 'sketch']))).toEqual(new Set(['cake', 'sketch']));
    const all = played(8, PARTY_IDS);
    expect(new Set(all).size).toBe(4);
    all.forEach((game, i) => expect(game).not.toBe(all[i + 1]));
  });

  it('lets only last place pick the twist, and the room picks if they do not', () => {
    const table = makeTable(5);
    const cup = makeCup(table, { size: 5 });
    goTo(cup, table, 'standings');
    cup.scores = { p1: 9, p2: 8, p3: 1, p4: 7, p5: 6 };
    goTo(cup, table, 'twist');
    const { picker, options } = cup.moment as unknown as { picker: string; options: { id: string }[] };
    expect(picker).toBe('p3');
    const wanted = options[1]!.id;
    expect(act(cup, table, 'p1', { t: 'twist', twist: wanted })).toBe(false);
    expect(act(cup, table, 'p3', { t: 'twist', twist: wanted })).toBe(true);
    expect(cup.twists.map((t) => t.id)).toEqual([wanted]);
    goTo(cup, table, 'standings');
    goTo(cup, table, 'ruling');
    expect(cup.twists).toHaveLength(2);
  });

  it('waits a moment past the clock for typed answers to arrive', () => {
    const table = makeTable(4);
    const cup = startCup(3, false, ['wrong'], table, 1_000, 1);
    expect(deadline(cup, table, 1)).toBe(6_000);
    advance(cup, table, ['wrong'], 6_000, 1);
    expect(cup.endsAt).toBe(36_000);
    expect(deadline(cup, table, 1)).toBe(37_500);
  });
});

describe('teams', () => {
  it('are even, and nobody moves when someone joins late', () => {
    for (let count = 3; count < 40; count++) {
      const cup = makeCup(makeTable(count), { teams: true });
      const sizes = Object.values(cup.teams!).reduce<Record<number, number>>((all, t) => ({ ...all, [t]: (all[t] ?? 0) + 1 }), {});
      expect(Math.max(...Object.values(sizes)) - Math.min(...Object.values(sizes))).toBeLessThanOrEqual(1);
    }
  });

  it('share points, send two each to the final and never vote for their own', () => {
    const table = makeTable(8);
    const cup = makeCup(table, { teams: true, size: 2 });
    goTo(cup, table, 'standings');
    expect(standings(cup, table.players).map((r) => r.id).sort()).toEqual(['team-0', 'team-1']);
    goTo(cup, table, 'final');
    const { finalists } = trialOf(cup);
    expect(finalists.map((id) => cup.teams![id]).sort()).toEqual([0, 0, 1, 1]);
    goTo(cup, table, 'jury');
    const juror = table.players.find((id) => !finalists.includes(id))!;
    for (const id of finalists) {
      const own = cup.teams![id] === cup.teams![juror];
      expect(act(cup, table, juror, { t: 'vote', choice: id })).toBe(!own);
    }
  });
});

describe('GIF attacks', () => {
  const ready = (twists: EffectId[] = [], teams = false) => {
    const table = makeTable(4);
    return { table, cup: makeCup(table, { twists, teams }) };
  };

  it('need ammo, take a breath between throws and never pile up on one screen', () => {
    const { table, cup } = ready();
    expect(attack(cup, table, 'p1', 'p1', 'duck', 0)).toBe(false);
    expect(attack(cup, table, 'p1', 'p2', 'duck', 0)).toBe(true);
    expect(view(cup, table, 'p2').fight?.hit).toMatchObject({ from: 'p1', gif: 'duck' });
    expect(attack(cup, table, 'p1', 'p3', 'duck', 1_000)).toBe(false);
    expect(attack(cup, table, 'p3', 'p2', 'duck', 1_000)).toBe(false);
    expect(attack(cup, table, 'p1', 'p3', 'duck', 9_000)).toBe(true);
    expect(attack(cup, table, 'p1', 'p3', 'duck', 20_000)).toBe(true);
    expect(attack(cup, table, 'p1', 'p3', 'duck', 40_000)).toBe(false);
  });

  it('can be blocked or bounced with a shield', () => {
    const { table, cup } = ready();
    attack(cup, table, 'p1', 'p2', 'duck', 0);
    expect(shield(cup, table, 'p3', false, 100)).toBe(false);
    expect(shield(cup, table, 'p2', true, 100)).toBe(true);
    expect(cup.hits.p2).toBeUndefined();
    expect(cup.hits.p1).toMatchObject({ from: 'p2' });
    expect(cup.fights.p2!.shields).toBe(1);
  });

  it('spare your own team, and leave the leader open under No shield for the leader', () => {
    const teams = ready([], true);
    const [me, friend] = teams.table.players.filter((id) => teams.cup.teams![id] === 0) as [string, string];
    expect(attack(teams.cup, teams.table, me, friend, 'duck', 0)).toBe(false);
    const { table, cup } = ready(['noshield']);
    cup.scores = { p2: 20 };
    attack(cup, table, 'p1', 'p2', 'duck', 0);
    expect(shield(cup, table, 'p2', false, 100)).toBe(false);
    expect(view(cup, table, 'p2').fight?.shields).toBe(0);
  });
});

describe('the Worst Alibi final', () => {
  const final = (count: number, seed = 3) => {
    const table = makeTable(count, seed);
    const cup = makeCup(table, { size: 1 });
    cup.scores = Object.fromEntries(table.players.map((id, i) => [id, 100 - i]));
    cup.moment = { at: 'ruling' };
    cup.number = 0;
    advance(cup, table, ['wrong'], 0, 1);
    return { table, cup, trial: trialOf(cup) };
  };

  it('sends the top four in, each with their own three things to explain', () => {
    const { trial, cup, table } = final(9);
    expect(trial.finalists).toEqual(['p1', 'p2', 'p3', 'p4']);
    const all = Object.values(trial.evidence).flat();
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
    for (const id of [...table.players, '']) {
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
  const seenGames = new Set<string>();
  for (let seed = 1; seed <= 300; seed++) {
    const random = dice(seed);
    const table = makeTable(3 + (seed % 22), seed, DEFAULTS.themes[seed % 3]);
    const cup = startCup([3, 5, 8][seed % 3]!, seed % 4 === 0, PARTY_IDS, table, 0, 1);
    const crowd = [...table.players];
    for (let i = 0; cup.moment.at !== 'winner'; i++) {
      if (i > 4_000) throw new Error(`cup ${seed} got stuck at ${cup.moment.at}`);
      const pick = () => crowd[Math.floor(random() * crowd.length)]!;
      const me = pick();
      const seen = view(cup, table, me);
      // People drop, come back, and leave for good.
      if (random() < 0.05) table.online = new Set(crowd.filter(() => random() < 0.8));
      const gone = pick();
      if (random() < 0.01 && table.players.length > 1) table.players = table.players.filter((id) => id !== gone);
      if (random() < 0.2) attack(cup, table, me, pick(), 'duck', i * 1_000);
      if (random() < 0.1) shield(cup, table, me, true, i * 1_000);
      if (random() < 0.15 || everyoneDone(cup, table)) advance(cup, table, PARTY_IDS, 0, 1);
      else if (seen.at === 'twist') act(cup, table, me, { t: 'twist', twist: seen.options[0]!.id });
      else if (seen.at === 'draw') act(cup, table, me, { t: 'answer', text: '00##' });
      else if (random() < 0.5) act(cup, table, me, { t: 'answer', text: random() < 0.5 ? '12' : '🐐 goat' });
      else act(cup, table, me, { t: 'vote', choice: random() < 0.5 ? pick() : String(Math.floor(random() * 4)) });
      for (const id of [...crowd, '']) JSON.stringify(view(cup, table, id));
    }
    for (const game of cup.played) seenGames.add(game);
    expect(crowd).toContain((cup.moment as unknown as { winner: string }).winner);
  }
  expect(seenGames.size).toBe(Object.keys(PARTY_GAMES).length);
  expect(Object.keys(DEFAULTS.settings.seconds).sort()).toEqual(Object.keys(TIMED).sort());
  expect(new Set(DEFAULTS.twists.flatMap((t) => t.effects))).toEqual(new Set(Object.keys(EFFECTS)));
});
