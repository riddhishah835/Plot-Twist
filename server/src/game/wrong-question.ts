import { NOBODY, type TwistId } from '@plot-twist/shared';
import { countVotes, draw, secretCount, shuffle, type Group, type Table } from './state.ts';

export function deal(table: Table, twists: readonly TwistId[]): Group[] {
  const tables = Math.max(1, Math.round(table.players.length / 6));
  const seats: string[][] = Array.from({ length: tables }, () => []);
  shuffle(table.players, table.random).forEach((id, i) => seats[i % tables]!.push(id));
  // Numbers can't be written in emojis, so that twist only draws open questions.
  const pile = twists.includes('emojis') ? table.theme.wrongQuestion.filter((q) => q.kind === 'text') : table.theme.wrongQuestion;
  const pairs = draw(table, pile, tables, (q) => q.ask);
  return seats.map((members, i) => ({
    pair: pairs[i % pairs.length]!,
    // Back to seating order, so the list gives nothing away.
    members: table.players.filter((id) => members.includes(id)),
    odd: shuffle(members.filter((id) => table.online.has(id)), table.random).slice(0, secretCount(twists, table.random)),
    answers: {},
    votes: {},
    lines: [],
  }));
}

/** Everyone sharing the most votes counts as caught. */
export function caught(group: Group): Set<string> {
  const counts = countVotes(group.votes);
  const most = Math.max(0, ...Object.values(counts));
  return new Set(Object.keys(counts).filter((id) => counts[id] === most));
}

export function votedRight(group: Group, voter: string): boolean {
  const choice = group.votes[voter];
  return choice !== undefined && (group.odd.length === 0 ? choice === NOBODY : group.odd.includes(choice));
}

/** Fooling the table beats spotting the odd one out, which beats missing it. */
export function results(groups: readonly Group[]): Record<string, number> {
  const points: Record<string, number> = {};
  for (const group of groups) {
    const found = caught(group);
    for (const id of group.members) {
      if (group.odd.includes(id)) points[id] = found.has(id) ? 0 : 3;
      else points[id] = votedRight(group, id) ? 2 : 0;
    }
  }
  return points;
}
