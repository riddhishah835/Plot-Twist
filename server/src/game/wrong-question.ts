import { LIMITS, type QuestionPair, type Theme } from '@plot-twist/shared';
import { chooseSecret, draw, has, mostVoted, progress, split, spotted, tableOf, voteFor, written, type PartyGame } from './state.ts';

export interface Group {
  pair: QuestionPair;
  members: string[];
  odd: string[];
  answers: Record<string, string>;
  votes: Record<string, string>;
  said: Record<string, string>;
}
type M = { at: 'answer' | 'argue' | 'reveal'; groups: Group[] };

export const wrongQuestion: PartyGame<M> = {
  begin(table, cup) {
    const seats = split(table, 6, 3);
    // Numbers can't be written in emojis, so that twist only draws open questions.
    const pile = (theme: Theme) => theme.wrongQuestion.filter((q) => q.kind === 'text' || !has(cup, 'emojis'));
    const pairs = draw(table, seats.length, pile, (q) => q.ask);
    return {
      at: 'answer',
      groups: seats.map((members, i) => ({
        pair: pairs[i % pairs.length]!, members, odd: chooseSecret(members, 1, cup, table), answers: {}, votes: {}, said: {},
      })),
    };
  },

  next(m, _table, cup) {
    if (m.at === 'answer') return { at: 'argue', groups: m.groups };
    if (m.at === 'reveal') return null;
    for (const g of m.groups) g.said = cup.said;
    return { at: 'reveal', groups: m.groups };
  },

  /** Fooling the table beats spotting the odd one out, which beats missing it. */
  points({ groups }) {
    const points: Record<string, number> = {};
    for (const g of groups) {
      const caught = mostVoted(g.votes);
      for (const id of g.members) {
        if (g.odd.includes(id)) points[id] = caught.includes(id) ? 0 : 3;
        else points[id] = spotted(g.votes[id], g.odd) ? 2 : 0;
      }
    }
    return points;
  },

  waiting(m) {
    if (m.at === 'reveal') return null;
    return m.groups.map((g) => ({ who: g.members, done: m.at === 'answer' ? g.answers : g.votes }));
  },

  move(m, _table, cup, me, move) {
    const g = m.groups.find((group) => group.members.includes(me));
    if (!g) return false;
    if (m.at === 'argue' && move.t === 'vote') return voteFor(g.votes, g.members, cup, me, move.choice);
    if (m.at !== 'answer' || move.t !== 'answer') return false;
    const number = /^\s*\d{1,6}\s*$/.test(move.text) ? String(Number(move.text)) : '';
    const text = g.pair.kind === 'number' ? number : written(cup, move.text, LIMITS.answer);
    if (text) g.answers[me] = text;
    return text !== '';
  },

  view(m, table, _cup, me) {
    const g = tableOf(m.groups, me);
    // Seeing the usual question on a TV would tell the odd one out who they are.
    if (!g || (me === '' && m.at === 'answer')) return { at: 'waiting' };
    const { pair } = g;
    const isOdd = g.odd.includes(me);
    if (m.at === 'answer') {
      return {
        at: 'answer', question: isOdd ? pair.odd : pair.ask, kind: pair.kind,
        mine: g.answers[me] ?? null, progress: progress({ who: g.members, done: g.answers }, table),
      };
    }
    if (m.at === 'argue') {
      return {
        at: 'argue', question: pair.ask, yours: isOdd ? pair.odd : null,
        answers: g.members.map((id) => ({ id, text: g.answers[id] ?? '' })),
        mine: g.votes[me] ?? null, progress: progress({ who: g.members, done: g.votes }, table),
      };
    }
    const caught = mostVoted(g.votes);
    const judges = g.members.filter((id) => !g.odd.includes(id) && id in g.votes);
    return {
      at: 'reveal', question: pair.ask,
      odd: g.odd.map((id) => ({ id, question: pair.odd, answer: g.answers[id] ?? '', escaped: !caught.includes(id), said: g.said[id] ?? null })),
      right: judges.filter((id) => spotted(g.votes[id], g.odd)).length,
      voters: judges.length,
      youWereRight: judges.includes(me) ? spotted(g.votes[me], g.odd) : null,
    };
  },
};
