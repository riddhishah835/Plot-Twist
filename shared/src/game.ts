/** What each phone is shown during a cup. The room sends every player their own version. */
import type { CupSize } from './protocol.ts';

export const TWISTS = {
  lowest: { title: 'Lowest score wins', detail: 'The standings flip upside down.' },
  left: { title: 'Play for your left', detail: 'Everything you win goes to the next player.' },
  emojis: { title: 'Emojis only', detail: 'Every written answer must be emojis.' },
  nobody: { title: 'Maybe nobody', detail: 'There may be two secret players, or none.' },
} as const;
export type TwistId = keyof typeof TWISTS;

export function isTwistId(value: unknown): value is TwistId {
  return typeof value === 'string' && Object.hasOwn(TWISTS, value);
}

/** The vote for "there is no odd one out", allowed under Maybe nobody. */
export const NOBODY = 'nobody';

interface Moment {
  step: number;
  /** Which game of the cup this is, from 1. The last one is the final. */
  number: number;
  size: CupSize;
  twists: TwistId[];
  /** Room clock time when this moment ends, or null if it waits for the host. */
  endsAt: number | null;
}

/** How many of the players it is waiting for have finished. */
export interface Progress {
  done: number;
  of: number;
}

export interface Line {
  id: string;
  text: string;
}

export interface Row {
  id: string;
  score: number;
  gain: number;
}

export interface Statement {
  id: string;
  alibi: string;
  answer: string;
}

export type GameView = Moment &
  (
    | { at: 'intro' }
    /** Came in too late for this game. */
    | { at: 'waiting' }
    | { at: 'answer'; question: string; kind: 'number' | 'text'; mine: string | null; progress: Progress }
    | {
        at: 'argue';
        question: string;
        /** Only the odd one out gets this: the question they were really asked. */
        yours: string | null;
        answers: Line[];
        lines: Line[];
        mine: string | null;
        progress: Progress;
      }
    | {
        at: 'reveal';
        question: string;
        odd: { id: string; question: string; answer: string; said: string | null; escaped: boolean }[];
        right: number;
        voters: number;
        /** Null when you had no vote to get right. */
        youWereRight: boolean | null;
      }
    | { at: 'standings'; rows: Row[] }
    | { at: 'twist'; picker: string; options: TwistId[]; scrapping: boolean }
    | { at: 'ruling'; picker: string; twist: TwistId; scrapped: boolean }
    | { at: 'final'; finalists: Row[]; youAreIn: boolean }
    | { at: 'alibi'; crime: string; evidence: string[] | null; mine: string | null; progress: Progress }
    | { at: 'reading'; crime: string; id: string; alibi: string; evidence: string[]; turn: number; turns: number }
    | { at: 'question'; options: string[]; mine: number | null; canVote: boolean; progress: Progress; tieBreak: boolean }
    | { at: 'cross'; question: string; youAnswer: boolean; mine: string | null; progress: Progress }
    | { at: 'jury'; question: string; statements: Statement[]; mine: string | null; canVote: boolean; bribe: string | null; progress: Progress }
    | {
        at: 'verdict';
        votes: { id: string; count: number }[];
        guilty: string;
        sentence: string;
        bribes: { juror: string; finalist: string; paid: boolean }[];
      }
    | { at: 'winner'; winner: string; rows: Row[] }
  );
