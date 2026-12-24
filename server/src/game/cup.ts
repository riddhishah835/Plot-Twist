/**
 * How a cup runs: which moment comes after which, how long each lasts,
 * and what a player's move does. No networking and no clock of its own.
 */
import {
  LIMITS, NOBODY, onlyEmojis, tidy, TWISTS,
  type CupSize, type GameView, type PlayMessage, type Progress, type Row, type TwistId,
} from '@plot-twist/shared';
import { shuffle, type CupState, type Moment, type Table } from './state.ts';
import * as alibi from './worst-alibi.ts';
import * as wrong from './wrong-question.ts';

export const PLACE_POINTS = [10, 8, 6, 5, 4, 3, 2];
const FINALISTS = 4;
const BRIBE_POINTS = 5;

const SECONDS: Record<Moment['at'], number | null> = {
  intro: 4, answer: 30, argue: 60, reveal: 12, standings: 8, twist: 15, ruling: 5,
  final: 8, alibi: 60, reading: 14, question: 15, cross: 25, jury: 40, verdict: 12, winner: null,
};

/** Phones send what is typed when time runs out. This is how long the room waits for it. */
const LATE_MS = 1_500;
const TYPED: ReadonlySet<Moment['at']> = new Set(['answer', 'alibi', 'cross', 'argue', 'jury', 'question', 'twist']);
/** Moments with nothing to do but watch, which the host may cut short. */
const SKIPPABLE: ReadonlySet<Moment['at']> = new Set(['reveal', 'standings', 'ruling', 'final', 'reading', 'verdict']);

export function startCup(size: CupSize, now: number, speed: number): CupState {
  const cup: CupState = { size, number: 1, step: 0, endsAt: null, scores: {}, gains: {}, twists: [], moment: { at: 'intro' } };
  go(cup, { at: 'intro' }, now, speed);
  return cup;
}

function go(cup: CupState, moment: Moment, now: number, speed: number): void {
  cup.moment = moment;
  cup.step++;
  const seconds = SECONDS[moment.at];
  cup.endsAt = seconds === null ? null : now + (seconds * 1000) / speed;
}

export function deadline(cup: CupState, speed: number): number {
  if (cup.endsAt === null) return Infinity;
  return cup.endsAt + (TYPED.has(cup.moment.at) ? LATE_MS / speed : 0);
}

/** Best first. Under Lowest score wins, that means the fewest points. */
export function standings(cup: CupState, players: readonly string[]): Row[] {
  const direction = cup.twists.includes('lowest') ? -1 : 1;
  return players
    .map((id) => ({ id, score: cup.scores[id] ?? 0, gain: cup.gains[id] ?? 0 }))
    .sort((a, b) => direction * (b.score - a.score || b.gain - a.gain));
}

/** Turns a game's own points into cup points by finishing place. Ties share the better place. */
export function award(cup: CupState, points: Record<string, number>, players: readonly string[]): void {
  const playing = players.filter((id) => id in points);
  cup.gains = {};
  playing.forEach((id, seat) => {
    const place = playing.filter((other) => points[other]! > points[id]!).length;
    const receiver = cup.twists.includes('left') ? playing[(seat + 1) % playing.length]! : id;
    cup.gains[receiver] = PLACE_POINTS[place] ?? 1;
  });
  for (const [id, gain] of Object.entries(cup.gains)) cup.scores[id] = (cup.scores[id] ?? 0) + gain;
}

/** Who the room is waiting for, and which of them have finished. Null when nobody has a move. */
function waitingFor(cup: CupState, table: Table): { who: string[]; done: Record<string, unknown> }[] | null {
  const m = cup.moment;
  switch (m.at) {
    case 'answer': return m.groups.map((g) => ({ who: g.members, done: g.answers }));
    case 'argue': return m.groups.map((g) => ({ who: g.members, done: g.votes }));
    case 'alibi': return [{ who: m.trial.finalists, done: m.trial.alibis }];
    case 'question': return [{ who: alibi.voters(m.trial, table), done: m.trial.picks }];
    case 'cross': return [{ who: m.trial.contenders, done: m.trial.answers }];
    case 'jury': return [{ who: juryVoters(cup, table), done: m.trial.votes }];
    default: return null;
  }
}

/** A finalist who is the only one left to vote for can't vote, so don't wait for them. */
function juryVoters(cup: CupState, table: Table): string[] {
  if (!('trial' in cup.moment)) return [];
  const { trial } = cup.moment;
  return alibi.voters(trial, table).filter((id) => trial.contenders.some((c) => c !== id));
}

function progress(list: { who: string[]; done: Record<string, unknown> }, table: Table): Progress {
  const present = list.who.filter((id) => table.players.includes(id) && (table.online.has(id) || id in list.done));
  return { done: present.filter((id) => id in list.done).length, of: present.length };
}

/** True when everyone who can still move has done so. */
export function everyoneDone(cup: CupState, table: Table): boolean {
  if (cup.moment.at === 'twist') return !table.players.includes(cup.moment.picker);
  return waitingFor(cup, table)?.every((list) => {
    const { done, of } = progress(list, table);
    return done === of;
  }) ?? false;
}

/** Applies one player's move. Returns whether anything changed. */
export function play(cup: CupState, table: Table, me: string, isHost: boolean, message: PlayMessage, now: number, speed: number): boolean {
  if (message.step !== cup.step) return false;
  if (message.t === 'next') {
    if (!isHost || !SKIPPABLE.has(cup.moment.at)) return false;
    advance(cup, table, now, speed);
    return true;
  }
  if (!table.players.includes(me) || !move(cup, table, me, message)) return false;
  // A picked twist takes effect at once. Other moves wait until everyone has finished.
  if (cup.moment.at === 'twist' || everyoneDone(cup, table)) advance(cup, table, now, speed);
  return true;
}

function move(cup: CupState, table: Table, me: string, message: Exclude<PlayMessage, { t: 'next' }>): boolean {
  const m = cup.moment;
  const written = (text: string, max: number) => tidy(cup.twists.includes('emojis') ? onlyEmojis(text) : text, max);
  switch (message.t) {
    case 'answer': {
      if (m.at === 'answer') {
        const group = m.groups.find((g) => g.members.includes(me));
        const text = group?.pair.kind === 'number' ? (/^\s*\d{1,6}\s*$/.test(message.text) ? String(Number(message.text)) : '') : written(message.text, LIMITS.answer);
        if (!group || !text) return false;
        group.answers[me] = text;
        return true;
      }
      if (m.at === 'alibi' && m.trial.finalists.includes(me)) {
        const text = written(message.text, LIMITS.alibi);
        if (text) m.trial.alibis[me] = text;
        return text !== '';
      }
      if (m.at === 'cross' && m.trial.contenders.includes(me)) {
        const text = written(message.text, LIMITS.juryAnswer);
        if (text) m.trial.answers[me] = text;
        return text !== '';
      }
      return false;
    }
    case 'say': {
      const group = m.at === 'argue' ? m.groups.find((g) => g.members.includes(me)) : undefined;
      const text = tidy(message.text, LIMITS.line);
      if (!group || !text) return false;
      group.lines.push({ id: me, text });
      if (group.lines.length > 40) group.lines.shift();
      return true;
    }
    case 'vote': {
      if (message.choice === me) return false;
      if (m.at === 'argue') {
        const group = m.groups.find((g) => g.members.includes(me));
        const allowed = group?.members.includes(message.choice) || (message.choice === NOBODY && cup.twists.includes('nobody'));
        if (!group || !allowed) return false;
        group.votes[me] = message.choice;
        return true;
      }
      if (m.at === 'question' && alibi.voters(m.trial, table).includes(me)) {
        const pick = Number(message.choice);
        if (!(pick in m.trial.options)) return false;
        m.trial.picks[me] = pick;
        return true;
      }
      if (m.at === 'jury' && juryVoters(cup, table).includes(me) && m.trial.contenders.includes(message.choice)) {
        m.trial.votes[me] = message.choice;
        return true;
      }
      return false;
    }
    case 'twist':
      if (m.at !== 'twist' || m.picker !== me || !m.options.includes(message.twist)) return false;
      m.options = [message.twist];
      return true;
  }
}

/** Moves the cup on to its next moment. */
export function advance(cup: CupState, table: Table, now: number, speed: number): void {
  const to = (moment: Moment) => go(cup, moment, now, speed);
  const m = cup.moment;
  switch (m.at) {
    case 'intro':
      return to({ at: 'answer', groups: wrong.deal(table, cup.twists) });
    case 'answer':
      return to({ at: 'argue', groups: m.groups });
    case 'argue':
      award(cup, wrong.results(m.groups), table.players);
      return to({ at: 'reveal', groups: m.groups });
    case 'reveal':
      return to({ at: 'standings' });
    case 'standings': {
      const present = table.players.filter((id) => table.online.has(id));
      const rows = standings(cup, present);
      const last = rows.at(-1);
      if (!last) return nextGame(cup, table, now, speed);
      const tied = rows.filter((row) => row.score === last.score && row.gain === last.gain);
      const picker = tied[Math.floor(table.random() * tied.length)]!.id;
      const unused = (Object.keys(TWISTS) as TwistId[]).filter((id) => !cup.twists.includes(id));
      const scrapping = unused.length === 0;
      return to({ at: 'twist', picker, scrapping, options: shuffle(scrapping ? cup.twists : unused, table.random).slice(0, 3) });
    }
    case 'twist': {
      // The room chooses when time runs out. A picked twist is the only option left.
      const twist = m.options[Math.floor(table.random() * m.options.length)]!;
      cup.twists = m.scrapping ? cup.twists.filter((id) => id !== twist) : [...cup.twists, twist];
      return to({ at: 'ruling', picker: m.picker, twist, scrapped: m.scrapping });
    }
    case 'ruling':
      return nextGame(cup, table, now, speed);
    case 'final':
      return to({ at: 'alibi', trial: m.trial });
    case 'alibi':
      return to({ at: 'reading', trial: m.trial });
    case 'reading':
      if (m.trial.reading < m.trial.finalists.length - 1) {
        m.trial.reading++;
        return to({ at: 'reading', trial: m.trial });
      }
      alibi.offerQuestions(m.trial, table);
      return to({ at: 'question', trial: m.trial });
    case 'question':
      alibi.askFavourite(m.trial, table);
      return to({ at: 'cross', trial: m.trial });
    case 'cross':
      return to({ at: 'jury', trial: m.trial });
    case 'jury': {
      if (alibi.count(m.trial, table, cup.twists) === null) {
        alibi.offerQuestions(m.trial, table);
        return to({ at: 'question', trial: m.trial });
      }
      cup.gains = {};
      for (const [juror, finalist] of Object.entries(m.trial.bribes)) {
        if (finalist !== m.trial.contenders[0]) continue;
        cup.gains[juror] = cup.twists.includes('lowest') ? -BRIBE_POINTS : BRIBE_POINTS;
        cup.scores[juror] = (cup.scores[juror] ?? 0) + cup.gains[juror]!;
      }
      return to({ at: 'verdict', trial: m.trial });
    }
    case 'verdict':
      return to({ at: 'winner', winner: m.trial.contenders[0]! });
    case 'winner':
      return;
  }
}

function nextGame(cup: CupState, table: Table, now: number, speed: number): void {
  cup.number++;
  if (cup.number < cup.size) return go(cup, { at: 'intro' }, now, speed);
  const ranked = standings(cup, table.players);
  // Prefer players who are here. Someone whose phone died can't write an alibi.
  const here = ranked.filter((row) => table.online.has(row.id));
  const finalists = (here.length >= 2 ? here : ranked).slice(0, FINALISTS).map((row) => row.id);
  go(cup, { at: 'final', trial: alibi.open(table, finalists, cup.twists) }, now, speed);
}

/** What one player's phone may know right now. */
export function view(cup: CupState, table: Table, me: string): GameView {
  const base = { step: cup.step, number: cup.number, size: cup.size, twists: cup.twists, endsAt: cup.endsAt };
  const m = cup.moment;
  const mine = <T>(record: Record<string, T>): T | null => record[me] ?? null;
  const totals = () => progress(waitingFor(cup, table)![0]!, table);
  switch (m.at) {
    case 'intro':
      return { ...base, at: 'intro' };
    case 'answer':
    case 'argue':
    case 'reveal': {
      const group = m.groups.find((g) => g.members.includes(me));
      if (!group) return { ...base, at: 'waiting' };
      const { pair } = group;
      const isOdd = group.odd.includes(me);
      if (m.at === 'answer') {
        return {
          ...base, at: 'answer', question: isOdd ? pair.odd : pair.ask, kind: pair.kind,
          mine: mine(group.answers), progress: progress({ who: group.members, done: group.answers }, table),
        };
      }
      if (m.at === 'argue') {
        return {
          ...base, at: 'argue', question: pair.ask, yours: isOdd ? pair.odd : null, lines: group.lines,
          answers: group.members.map((id) => ({ id, text: group.answers[id] ?? '' })),
          mine: mine(group.votes), progress: progress({ who: group.members, done: group.votes }, table),
        };
      }
      const found = wrong.caught(group);
      const judges = group.members.filter((id) => !group.odd.includes(id) && id in group.votes);
      return {
        ...base, at: 'reveal', question: pair.ask,
        odd: group.odd.map((id) => ({
          id, question: pair.odd, answer: group.answers[id] ?? '', escaped: !found.has(id),
          said: group.lines.findLast((line) => line.id === id)?.text ?? null,
        })),
        right: judges.filter((id) => wrong.votedRight(group, id)).length,
        voters: judges.length,
        youWereRight: judges.includes(me) ? wrong.votedRight(group, me) : null,
      };
    }
    case 'standings':
      return { ...base, at: 'standings', rows: standings(cup, table.players) };
    case 'twist':
      return { ...base, at: 'twist', picker: m.picker, options: m.options, scrapping: m.scrapping };
    case 'ruling':
      return { ...base, at: 'ruling', picker: m.picker, twist: m.twist, scrapped: m.scrapped };
    case 'final': {
      const rows = standings(cup, m.trial.finalists);
      return { ...base, at: 'final', finalists: rows, youAreIn: m.trial.finalists.includes(me) };
    }
    case 'alibi':
      return { ...base, at: 'alibi', crime: m.trial.crime, evidence: mine(m.trial.evidence), mine: mine(m.trial.alibis), progress: totals() };
    case 'reading': {
      const id = m.trial.finalists[m.trial.reading]!;
      return {
        ...base, at: 'reading', crime: m.trial.crime, id, alibi: m.trial.alibis[id] ?? '',
        evidence: m.trial.evidence[id] ?? [], turn: m.trial.reading + 1, turns: m.trial.finalists.length,
      };
    }
    case 'question':
      return {
        ...base, at: 'question', options: m.trial.options, mine: mine(m.trial.picks),
        canVote: alibi.voters(m.trial, table).includes(me), progress: totals(), tieBreak: m.trial.tieBreak,
      };
    case 'cross':
      return {
        ...base, at: 'cross', question: m.trial.question, youAnswer: m.trial.contenders.includes(me),
        mine: mine(m.trial.answers), progress: totals(),
      };
    case 'jury':
      return {
        ...base, at: 'jury', question: m.trial.question, mine: mine(m.trial.votes),
        statements: m.trial.contenders.map((id) => ({ id, alibi: m.trial.alibis[id] ?? '', answer: m.trial.answers[id] ?? '' })),
        canVote: juryVoters(cup, table).includes(me), bribe: mine(m.trial.bribes), progress: totals(),
      };
    case 'verdict':
      return {
        ...base, at: 'verdict', guilty: m.trial.guilty, sentence: m.trial.sentence,
        votes: m.trial.finalists.map((id) => ({ id, count: m.trial.tally[id] ?? 0 })),
        bribes: Object.entries(m.trial.bribes).map(([juror, finalist]) => ({ juror, finalist, paid: finalist === m.trial.contenders[0] })),
      };
    case 'winner': {
      const rows = standings(cup, table.players);
      const first = rows.find((row) => row.id === m.winner);
      return { ...base, at: 'winner', winner: m.winner, rows: first ? [first, ...rows.filter((row) => row !== first)] : rows };
    }
  }
}
