/** What each phone is shown during a cup. The room sends every player their own version. */
import type { PartyId, TwistCard } from './content.ts';

/** The vote for "there is no odd one out", allowed under Maybe nobody. */
export const NOBODY = 'nobody';

export const TEAMS = ['Goats', 'Ducks', 'Snails', 'Pigeons'] as const;
/** Teams appear in standings as if they were players, under these ids. */
export const teamId = (team: number) => `team-${team}`;

export interface Base {
  step: number;
  /** Which game of the cup this is, from 1. The last one is the final. */
  number: number;
  /** How many games the cup has. */
  size: number;
  twists: Pick<TwistCard, 'id' | 'title' | 'detail' | 'effects'>[];
  /** Room clock time when this moment ends, or null if it waits for the host. */
  endsAt: number | null;
  /** This player's GIF attacks. Null while watching. */
  fight: Fight | null;
}

export interface Fight {
  ammo: number;
  shields: number;
  /** Room clock time when the next attack is allowed. */
  readyAt: number;
  hit: { from: string; gif: string; until: number } | null;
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

/** One step of a drawing's journey: a picture, or what someone made of it. */
export interface SketchStep {
  id: string;
  drawing: string | null;
  text: string | null;
}

type Voting = { mine: string | null; progress: Progress };

export type Screen =
  | { at: 'intro'; game: PartyId; title: string; line: string; played: PartyId[] }
  /** Came in too late for this game. */
  | { at: 'waiting' }
  // Wrong Question
  | { at: 'answer'; question: string; kind: 'number' | 'text'; mine: string | null; progress: Progress }
  | ({
      at: 'argue';
      question: string;
      /** Only the odd one out gets this: the question they were really asked. */
      yours: string | null;
      answers: Line[];
    } & Voting)
  | {
      at: 'reveal';
      question: string;
      odd: { id: string; question: string; answer: string; said: string | null; escaped: boolean }[];
      right: number;
      voters: number;
      /** Null when you had no vote to get right. */
      youWereRight: boolean | null;
    }
  // Fake Friend
  | { at: 'pretend'; star: string; question: string; mine: string | null; progress: Progress }
  | ({ at: 'believe'; star: string; question: string; options: string[]; yourFake: number | null; canVote: boolean } & Voting)
  | { at: 'unmask'; star: string; question: string; options: { text: string; writers: string[]; real: boolean; fooled: string[] }[] }
  // Who Ate the Cake?
  | { at: 'night'; night: number; nights: number; owners: string[]; line: string; art: string; partners: string[] | null }
  | ({
      at: 'morning';
      night: number;
      nights: number;
      robbed: string[];
      thing: string;
      clue: string;
      members: string[];
      /** Searched on earlier mornings, so they can't be searched again. */
      searched: { id: string; guilty: boolean }[];
    } & Voting)
  | { at: 'search'; id: string | null; guilty: boolean; returnedTo: string | null; thing: string; thief: string }
  | {
      at: 'replay';
      thieves: string[];
      thief: string;
      thing: string;
      thefts: { night: number; thief: string; victim: string; returned: boolean; said: string | null }[];
      searched: { id: string; guilty: boolean }[];
    }
  // Sabotage Sketch
  | { at: 'draw' | 'describe'; prompt: string | null; drawing: string | null; smuggle: string | null; mine: string | null; progress: Progress }
  | { at: 'show'; prompt: string; steps: SketchStep[]; turn: number; turns: number }
  | ({ at: 'blame'; thing: string; members: string[] } & Voting)
  | { at: 'sabotage'; thing: string; saboteurs: { id: string; escaped: boolean; survived: number }[]; stories: number; blamed: string[] }
  // Between games
  | { at: 'standings'; rows: Row[]; teams: boolean }
  | { at: 'twist'; picker: string; options: Pick<TwistCard, 'id' | 'title' | 'detail'>[]; scrapping: boolean }
  | { at: 'ruling'; title: string; detail: string; scrapped: boolean }
  // Worst Alibi, the final
  | { at: 'final'; finalists: Row[]; youAreIn: boolean; everyone: boolean }
  | { at: 'alibi'; crime: string; evidence: string[] | null; mine: string | null; progress: Progress }
  | { at: 'reading'; crime: string; id: string; alibi: string; evidence: string[]; turn: number; turns: number }
  | { at: 'question'; options: string[]; mine: number | null; canVote: boolean; progress: Progress; tieBreak: boolean }
  | { at: 'cross'; question: string; youAnswer: boolean; mine: string | null; progress: Progress }
  | ({ at: 'jury'; question: string; statements: Statement[]; canVote: boolean; /** Who this player may not vote for. */ barred: string[]; bribe: string | null } & Voting)
  | {
      at: 'verdict';
      votes: { id: string; count: number }[];
      guilty: string;
      sentence: string;
      bribes: { juror: string; finalist: string; paid: boolean }[];
    }
  | { at: 'winner'; winner: string; team: number | null; rows: Row[] };

export type GameView = Base & Screen;
