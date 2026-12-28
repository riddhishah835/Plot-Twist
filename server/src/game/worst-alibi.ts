import { LIMITS } from '@plot-twist/shared';
import { chooseSecret, countVotes, draw, has, pickOne, progress, shuffle, sideOf, standings, written, type CupState, type PartyGame, type Table } from './state.ts';

/** With a smaller jury than this, finalists vote too (never for themselves) and nobody is bribed. */
const SMALLEST_JURY = 3;

export interface Trial {
  crime: string;
  /** Best placed first. */
  finalists: string[];
  evidence: Record<string, string[]>;
  alibis: Record<string, string>;
  reading: number;
  options: string[];
  picks: Record<string, string>;
  question: string;
  answers: Record<string, string>;
  /** Still able to win. Shrinks to the tied players for a tie-break. */
  contenders: string[];
  tieBreak: boolean;
  votes: Record<string, string>;
  /** Juror to the finalist who paid them. */
  bribes: Record<string, string>;
  tally: Record<string, number>;
  guilty: string;
  sentence: string;
}
type M = { at: 'final' | 'alibi' | 'reading' | 'question' | 'cross' | 'jury' | 'verdict'; trial: Trial };

function openTrial(table: Table, finalists: string[], cup: CupState): M {
  const items = draw(table, finalists.length * 3, (theme) => theme.evidence);
  const evidence: Record<string, string[]> = {};
  finalists.forEach((id, i) => {
    const friends = shuffle(table.players.filter((p) => p !== id), table.random).map((p) => table.person(p).name);
    evidence[id] = items.slice(i * 3, i * 3 + 3).map((item, n) => item.replace('{friend}', () => friends[n % friends.length] ?? 'a stranger'));
  });
  const jury = table.players.filter((id) => !finalists.includes(id));
  const bribes: Record<string, string> = {};
  if (jury.length >= SMALLEST_JURY) {
    for (const juror of chooseSecret(jury, 1, cup, table)) {
      const payer = pickOne(finalists.filter((id) => mayBack(cup, juror, id)), table.random);
      if (payer) bribes[juror] = payer;
    }
  }
  return {
    at: 'final',
    trial: {
      crime: draw(table, 1, (theme) => theme.crimes)[0]!, finalists, evidence, bribes,
      alibis: {}, reading: 0, options: [], picks: {}, question: '', answers: {},
      contenders: finalists, tieBreak: false, votes: {}, tally: {}, guilty: '', sentence: '',
    },
  };
}

/** The best placed players, or the best two from each of the best two teams. */
function chooseFinalists(cup: CupState, table: Table): string[] {
  // Someone whose phone died can't write an alibi, so prefer players who are here.
  const here = table.players.filter((id) => table.online.has(id));
  const pool = here.length >= 2 ? here : table.players;
  const seats = table.settings.finalists;
  const rows = standings(cup, pool);
  if (!cup.teams) return rows.slice(0, seats).map((row) => row.id);
  return rows.slice(0, 2).flatMap(({ id: side }) =>
    pool.filter((id) => sideOf(cup, id) === side)
      .sort((a, b) => (cup.form[b] ?? 0) - (cup.form[a] ?? 0))
      .slice(0, Math.max(1, Math.floor(seats / 2))));
}

/** Nobody votes for themselves or for their own team. */
const mayBack = (cup: CupState, juror: string, finalist: string) =>
  juror !== finalist && (!cup.teams || cup.teams[juror] !== cup.teams[finalist]);

function jurors({ finalists }: Trial, table: Table): string[] {
  const jury = table.players.filter((id) => !finalists.includes(id));
  return jury.length >= SMALLEST_JURY ? jury : table.players;
}

/** Leaves out anyone with nobody left to vote for, so the room doesn't wait for them. */
const voters = (trial: Trial, table: Table, cup: CupState) =>
  jurors(trial, table).filter((id) => trial.contenders.some((c) => mayBack(cup, id, c)));

function offerQuestions(trial: Trial, table: Table): M {
  trial.options = draw(table, 3, (theme) => theme.juryQuestions);
  trial.picks = {};
  return { at: 'question', trial };
}

/**
 * Counts the votes. Returns false when a tie needs one more question.
 * Under Play for your left, each finalist's votes go to the next finalist along.
 */
function count(trial: Trial, table: Table, cup: CupState): boolean {
  const votes = countVotes(trial.votes);
  const inPlay = trial.contenders.filter((id) => table.players.includes(id));
  const running = inPlay.length > 0 ? inPlay : trial.contenders;
  const seated = [...running].sort((a, b) => table.players.indexOf(a) - table.players.indexOf(b));
  const tally: Record<string, number> = {};
  seated.forEach((id, i) => {
    tally[has(cup, 'left') ? seated[(i + 1) % seated.length]! : id] = votes[id] ?? 0;
  });
  // The first count decides who is guilty. A tie-break only decides the cup.
  if (!trial.tieBreak) {
    trial.tally = tally;
    const least = Math.min(...Object.values(tally));
    trial.guilty = pickOne(seated.filter((id) => tally[id] === least), table.random)!;
    trial.sentence = draw(table, 1, (theme) => theme.sentences)[0]!;
  }
  const most = Math.max(...Object.values(tally));
  // Listed best placed first, so a second tie goes to whoever had the better cup.
  const best = running.filter((id) => tally[id] === most);
  if (best.length > 1 && !trial.tieBreak) {
    trial.tieBreak = true;
    trial.contenders = best;
    return false;
  }
  trial.contenders = [best[0]!];
  if (trial.guilty === best[0]) trial.guilty = trial.finalists.findLast((id) => id !== best[0]) ?? trial.guilty;
  return true;
}

export const worstAlibi: PartyGame<M> = {
  begin: (table, cup) => openTrial(table, chooseFinalists(cup, table), cup),

  next({ at, trial }, table, cup) {
    switch (at) {
      case 'final':
        return { at: 'alibi', trial };
      case 'alibi':
        return { at: 'reading', trial };
      case 'reading':
        trial.reading++;
        return trial.reading < trial.finalists.length ? { at: 'reading', trial } : offerQuestions(trial, table);
      case 'question': {
        const counts = trial.options.map((_, i) => Object.values(trial.picks).filter((pick) => pick === String(i)).length);
        trial.question = pickOne(trial.options.filter((_, i) => counts[i] === Math.max(...counts)), table.random)!;
        trial.answers = {};
        trial.votes = {};
        return { at: 'cross', trial };
      }
      case 'cross':
        return { at: 'jury', trial };
      case 'jury':
        return count(trial, table, cup) ? { at: 'verdict', trial } : offerQuestions(trial, table);
      case 'verdict':
        return null;
    }
  },

  // The final gives out the cup itself, not points.
  points: () => ({}),

  waiting({ at, trial }, table, cup) {
    switch (at) {
      case 'alibi': return [{ who: trial.finalists, done: trial.alibis }];
      case 'question': return [{ who: jurors(trial, table), done: trial.picks }];
      case 'cross': return [{ who: trial.contenders, done: trial.answers }];
      case 'jury': return [{ who: voters(trial, table, cup), done: trial.votes }];
      default: return null;
    }
  },

  move({ at, trial }, table, cup, me, move) {
    if (move.t === 'vote') {
      if (at === 'question' && jurors(trial, table).includes(me) && trial.options.some((_, i) => String(i) === move.choice)) {
        trial.picks[me] = move.choice;
        return true;
      }
      if (at === 'jury' && voters(trial, table, cup).includes(me) && trial.contenders.includes(move.choice) && mayBack(cup, me, move.choice)) {
        trial.votes[me] = move.choice;
        return true;
      }
      return false;
    }
    const writing = at === 'alibi' && trial.finalists.includes(me) ? trial.alibis : at === 'cross' && trial.contenders.includes(me) ? trial.answers : null;
    const text = written(cup, move.text, at === 'alibi' ? LIMITS.alibi : LIMITS.juryAnswer);
    if (!writing || !text) return false;
    writing[me] = text;
    return true;
  },

  view(m, table, cup, me) {
    const { at, trial } = m;
    const waiting = worstAlibi.waiting(m, table, cup)?.[0];
    const totals = waiting ? progress(waiting, table) : { done: 0, of: 0 };
    switch (at) {
      case 'final': {
        const rows = trial.finalists.map((id) => ({ id, gain: 0, score: (cup.teams ? cup.form : cup.scores)[id] ?? 0 }));
        return { at, finalists: rows, youAreIn: trial.finalists.includes(me), everyone: trial.finalists.length === table.players.length };
      }
      case 'alibi':
        return { at, crime: trial.crime, evidence: trial.evidence[me] ?? null, mine: trial.alibis[me] ?? null, progress: totals };
      case 'reading': {
        const id = trial.finalists[trial.reading]!;
        return {
          at, crime: trial.crime, id, alibi: trial.alibis[id] ?? '', evidence: trial.evidence[id] ?? [],
          turn: trial.reading + 1, turns: trial.finalists.length,
        };
      }
      case 'question':
        return {
          at, options: trial.options, mine: me in trial.picks ? Number(trial.picks[me]) : null,
          canVote: jurors(trial, table).includes(me), progress: totals, tieBreak: trial.tieBreak,
        };
      case 'cross':
        return { at, question: trial.question, youAnswer: trial.contenders.includes(me), mine: trial.answers[me] ?? null, progress: totals };
      case 'jury':
        return {
          at, question: trial.question, mine: trial.votes[me] ?? null, canVote: voters(trial, table, cup).includes(me),
          statements: trial.contenders.map((id) => ({ id, alibi: trial.alibis[id] ?? '', answer: trial.answers[id] ?? '' })),
          barred: trial.contenders.filter((id) => !mayBack(cup, me, id)), bribe: trial.bribes[me] ?? null, progress: totals,
        };
      case 'verdict':
        return {
          at, guilty: trial.guilty, sentence: trial.sentence,
          votes: trial.finalists.map((id) => ({ id, count: trial.tally[id] ?? 0 })),
          bribes: Object.entries(trial.bribes).map(([juror, finalist]) => ({ juror, finalist, paid: finalist === trial.contenders[0] })),
        };
    }
  },
};
