import type { TwistId } from '@plot-twist/shared';
import { countVotes, draw, secretCount, shuffle, type Table, type Trial } from './state.ts';

/** With a smaller jury than this, finalists vote too (never for themselves) and nobody is bribed. */
const SMALLEST_JURY = 3;

export function open(table: Table, finalists: string[], twists: readonly TwistId[]): Trial {
  const [crime] = draw(table, table.theme.crimes, 1, (c) => c);
  const items = draw(table, table.theme.evidence, finalists.length * 3, (e) => e);
  const evidence: Record<string, string[]> = {};
  finalists.forEach((id, i) => {
    const friends = shuffle(table.players.filter((p) => p !== id), table.random).map((p) => table.nameOf(p));
    evidence[id] = items.slice(i * 3, i * 3 + 3).map((item, n) => item.replace('{friend}', () => friends[n % friends.length] ?? 'a stranger'));
  });
  const jury = table.players.filter((id) => !finalists.includes(id) && table.online.has(id));
  const bribes: Record<string, string> = {};
  if (jury.length >= SMALLEST_JURY) {
    for (const juror of shuffle(jury, table.random).slice(0, secretCount(twists, table.random))) {
      bribes[juror] = finalists[Math.floor(table.random() * finalists.length)]!;
    }
  }
  return {
    crime: crime!, finalists, evidence, bribes,
    alibis: {}, reading: 0, options: [], picks: {}, question: '', answers: {},
    contenders: finalists, tieBreak: false, votes: {}, tally: {}, guilty: '', sentence: '',
  };
}

export function voters(trial: Trial, table: Table): string[] {
  const jury = table.players.filter((id) => !trial.finalists.includes(id));
  return jury.length >= SMALLEST_JURY ? jury : table.players;
}

export function offerQuestions(trial: Trial, table: Table): void {
  trial.options = draw(table, table.theme.juryQuestions, 3, (q) => q);
  trial.picks = {};
}

export function askFavourite(trial: Trial, table: Table): void {
  const counts = trial.options.map((_, i) => Object.values(trial.picks).filter((pick) => pick === i).length);
  const most = Math.max(...counts);
  const favourites = trial.options.filter((_, i) => counts[i] === most);
  trial.question = favourites[Math.floor(table.random() * favourites.length)]!;
  trial.answers = {};
  trial.votes = {};
}

/**
 * Counts the votes. Returns the winner, or null when a tie needs one more question.
 * Under Play for your left, each finalist's votes go to the next finalist along.
 */
export function count(trial: Trial, table: Table, twists: readonly TwistId[]): string | null {
  const votes = countVotes(trial.votes);
  const inPlay = trial.contenders.filter((id) => table.players.includes(id));
  const running = inPlay.length > 0 ? inPlay : trial.contenders;
  const seated = [...running].sort((a, b) => table.players.indexOf(a) - table.players.indexOf(b));
  const tally: Record<string, number> = {};
  seated.forEach((id, i) => {
    const receiver = twists.includes('left') ? seated[(i + 1) % seated.length]! : id;
    tally[receiver] = votes[id] ?? 0;
  });
  // The first count decides who is guilty. A tie-break only decides the cup.
  if (!trial.tieBreak) {
    trial.tally = tally;
    const least = Math.min(...Object.values(tally));
    const worst = seated.filter((id) => tally[id] === least);
    trial.guilty = worst[Math.floor(table.random() * worst.length)]!;
    [trial.sentence] = draw(table, table.theme.sentences, 1, (s) => s) as [string];
  }
  const most = Math.max(...Object.values(tally));
  // Listed best placed first, so a second tie goes to whoever had the better cup.
  const best = running.filter((id) => tally[id] === most);
  if (best.length > 1 && !trial.tieBreak) {
    trial.tieBreak = true;
    trial.contenders = best;
    return null;
  }
  trial.contenders = [best[0]!];
  if (trial.guilty === best[0]) trial.guilty = trial.finalists.findLast((id) => id !== best[0]) ?? trial.guilty;
  return best[0]!;
}
