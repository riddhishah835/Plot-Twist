import type { CupSize, QuestionPair, Theme, TwistId } from '@plot-twist/shared';

export interface CupState {
  size: CupSize;
  number: number;
  /** Goes up at every change of moment. */
  step: number;
  endsAt: number | null;
  scores: Record<string, number>;
  gains: Record<string, number>;
  twists: TwistId[];
  moment: Moment;
}

export type Moment =
  | { at: 'intro' }
  | { at: 'answer' | 'argue' | 'reveal'; groups: Group[] }
  | { at: 'standings' }
  | { at: 'twist'; picker: string; options: TwistId[]; scrapping: boolean }
  | { at: 'ruling'; picker: string; twist: TwistId; scrapped: boolean }
  | { at: 'final' | 'alibi' | 'reading' | 'question' | 'cross' | 'jury' | 'verdict'; trial: Trial }
  | { at: 'winner'; winner: string };

/** One table playing Wrong Question. Big rooms have several at once. */
export interface Group {
  pair: QuestionPair;
  members: string[];
  /** Usually one player. Maybe nobody can make it two, or none. */
  odd: string[];
  answers: Record<string, string>;
  votes: Record<string, string>;
  lines: { id: string; text: string }[];
}

/** The final: Worst Alibi. */
export interface Trial {
  crime: string;
  /** Best placed first. */
  finalists: string[];
  evidence: Record<string, string[]>;
  alibis: Record<string, string>;
  reading: number;
  options: string[];
  picks: Record<string, number>;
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

/** Everything a game needs from outside itself, so tests can control it. */
export interface Table {
  /** Playing this game, in seating order. */
  players: string[];
  online: ReadonlySet<string>;
  nameOf(id: string): string;
  theme: Theme;
  /** Prompts already seen in this room. Shared by every cup played in it. */
  used: string[];
  random(): number;
}

export function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

/** Draws prompts nobody in this room has seen, starting the pile again when it runs out. */
export function draw<T>(table: Table, pile: readonly T[], count: number, key: (item: T) => string): T[] {
  const used = new Set(table.used);
  const drawn = shuffle(pile.filter((item) => !used.has(key(item))), table.random).slice(0, count);
  if (drawn.length < count) {
    const inPile = new Set(pile.map(key));
    table.used = table.used.filter((k) => !inPile.has(k));
    const have = new Set(drawn.map(key));
    drawn.push(...shuffle(pile.filter((item) => !have.has(key(item))), table.random).slice(0, count - drawn.length));
  }
  table.used.push(...drawn.map(key));
  return drawn;
}

/** How many secret players there are: one, unless Maybe nobody is in play. */
export function secretCount(twists: readonly TwistId[], random: () => number): number {
  if (!twists.includes('nobody')) return 1;
  return [0, 1, 2, 2][Math.floor(random() * 4)]!;
}

export const countVotes = (votes: Record<string, string>): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const choice of Object.values(votes)) counts[choice] = (counts[choice] ?? 0) + 1;
  return counts;
};
