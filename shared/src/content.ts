/**
 * Everything about the game that can change without new code: themes, twists
 * and settings. The admin panel edits this, and games only ever read it.
 */

/** The random party games. The final, Worst Alibi, is always on. */
export const PARTY_GAMES = {
  wrong: { title: 'Wrong Question', line: 'One of you gets a different question. Spot who.', min: 3 },
  fake: { title: 'Fake Friend', line: 'Answer as one of your friends. Who knows them best?', min: 4 },
  cake: { title: 'Who Ate the Cake?', line: 'Secret thieves rob the party while everyone argues.', min: 5 },
  sketch: { title: 'Sabotage Sketch', line: 'Drawings pass round, and one artist is ruining them.', min: 5 },
} as const;
export type PartyId = keyof typeof PARTY_GAMES;
export const PARTY_IDS = Object.keys(PARTY_GAMES) as PartyId[];

/** What a twist can do. A twist card is a name plus one or more of these. */
export const EFFECTS = {
  lowest: 'Lowest score wins',
  left: 'Winnings go to the next player',
  emojis: 'Written answers must be emojis',
  nobody: 'Two secret players, or none',
  ammo: 'Twice as many GIF attacks',
  random: 'Attacks hit a random player',
  noshield: 'First place can’t use shields',
  upside: 'Questions and cards are upside down',
} as const;
export type EffectId = keyof typeof EFFECTS;

export interface TwistCard {
  id: string;
  title: string;
  detail: string;
  effects: EffectId[];
  on: boolean;
}

export interface QuestionPair {
  kind: 'number' | 'text';
  /** What most players are asked. */
  ask: string;
  /** What the odd one out is asked. Its answers should pass as answers to `ask`. */
  odd: string;
}

export const HEIST_ART = ['cake', 'gift', 'trophy'] as const;

/** A theme only needs a name, a colour and a heist. House party prompts fill any list that runs short. */
export interface Theme {
  id: string;
  name: string;
  /** Dark enough for white text. */
  colour: string;
  heist: { title: string; thing: string; thief: string; night: string; art: (typeof HEIST_ART)[number] };
  wrongQuestion: QuestionPair[];
  /** `{whose}` becomes "your" for the star and "Meera’s" for everyone else. */
  aboutFriend: string[];
  sketches: string[];
  /** What a saboteur sneaks in, and the words that prove it survived. */
  smuggle: { thing: string; spot: string[] }[];
  crimes: string[];
  /** `{friend}` becomes another player's name. */
  evidence: string[];
  juryQuestions: string[];
  sentences: string[];
}

export interface GifCard {
  id: string;
  name: string;
  /** A theme id, or empty for every theme. */
  theme: string;
}

export const CUP_LENGTHS = ['short', 'medium', 'long'] as const;
export type CupLength = (typeof CUP_LENGTHS)[number];

export interface Settings {
  games: Record<PartyId, boolean>;
  /** Games in each cup, counting the final. */
  cups: Record<CupLength, number>;
  /** Cup points by finishing place. Everyone after the last one gets 1. */
  placePoints: number[];
  finalists: number;
  /** How long each moment lasts. */
  seconds: Record<TimedMoment, number>;
  heist: { nights: number; playersPerThief: number };
  attacks: { perGame: number; seconds: number; wait: number; shields: number; uploadKb: number };
}

export interface Content {
  themes: Theme[];
  twists: TwistCard[];
  gifs: GifCard[];
  settings: Settings;
}

/** What a host can choose from. */
export interface Menu {
  /** Games in each cup, counting the final. */
  cups: Record<CupLength, number>;
  games: PartyId[];
  themes: { id: string; name: string; colour: string }[];
}

export const menuOf = ({ settings, themes }: Content): Menu => ({
  cups: settings.cups,
  games: PARTY_IDS.filter((id) => settings.games[id]),
  themes: themes.map(({ id, name, colour }) => ({ id, name, colour })),
});

/** What the admin panel is shown. */
export interface StudioView {
  draft: Content;
  problems: string[];
  /** Whether the draft differs from what players get. */
  changed: boolean;
  live: number;
  versions: { version: number; at: number }[];
}

/** How much of the free plan today's games have used. */
export interface Usage {
  requests: number;
  limit: number;
  share: number;
  rooms: number;
}

/** Every moment with a clock, and what the admin panel calls it. */
export const TIMED = {
  intro: 'Next game is shown',
  answer: 'Wrong Question: answer',
  argue: 'Wrong Question: argue and vote',
  reveal: 'Wrong Question: reveal',
  pretend: 'Fake Friend: write',
  believe: 'Fake Friend: vote',
  unmask: 'Fake Friend: reveal',
  night: 'Cake: each night',
  morning: 'Cake: argue and vote',
  search: 'Cake: search result',
  replay: 'Cake: reveal',
  draw: 'Sketch: draw',
  describe: 'Sketch: say what it is',
  show: 'Sketch: each story played back',
  blame: 'Sketch: vote',
  sabotage: 'Sketch: reveal',
  standings: 'Scores',
  twist: 'Last place picks a twist',
  ruling: 'New rule is shown',
  final: 'Finalists are shown',
  alibi: 'Final: write alibis',
  reading: 'Final: each alibi',
  question: 'Final: jury picks a question',
  cross: 'Final: answer the jury',
  jury: 'Final: vote',
  verdict: 'Final: verdict',
} as const;
export type TimedMoment = keyof typeof TIMED;

/** Lists what stops this content from going live, in words its author can act on. */
export function contentProblems(content: Content): string[] {
  const problems: string[] = [];
  const { themes, twists, settings } = content;
  const ids = new Set<string>();
  for (const [i, theme] of themes.entries()) {
    const say = (text: string) => problems.push(`${theme.name || 'Unnamed theme'}: ${text}`);
    if (!theme.name.trim() || theme.name.length > 24) say('the name must be 1 to 24 letters');
    if (ids.has(theme.id)) say('another theme has the same id');
    ids.add(theme.id);
    if (!/^#[0-9a-f]{6}$/i.test(theme.colour)) say('the colour must look like #0B7F3E');
    else if (contrastWithWhite(theme.colour) < 4.5) say('the colour is too light for white text');
    if (!HEIST_ART.includes(theme.heist.art)) say('unknown picture for the stolen thing');
    for (const key of ['title', 'thing', 'thief', 'night'] as const) {
      if (!theme.heist[key].trim() || theme.heist[key].length > 90) say(`the heist ${key} is blank or too long`);
    }
    // Only the first theme has to be complete, because the others borrow from it.
    const need = (label: string, list: readonly string[], least: number, longest = 90) => {
      if (i === 0 && list.length < least) say(`${label} needs at least ${least}, and has ${list.length}`);
      if (new Set(list).size !== list.length) say(`${label} has repeats`);
      for (const text of list) if (!text.trim() || text.length > longest) say(`${label} has one that is blank or over ${longest} letters: “${text}”`);
    };
    for (const kind of ['number', 'text'] as const) {
      need(`${kind} questions`, theme.wrongQuestion.filter((q) => q.kind === kind).map((q) => q.ask), 8);
    }
    need('odd questions', theme.wrongQuestion.map((q) => q.odd), 16);
    need('Fake Friend', theme.aboutFriend, 8);
    for (const text of theme.aboutFriend) if (!text.includes('{whose}')) say(`Fake Friend needs {whose} in “${text}”`);
    need('sketches', theme.sketches, 20, 60);
    need('smuggled things', theme.smuggle.map((s) => s.thing), 3, 30);
    for (const s of theme.smuggle) if (!s.spot.some((word) => word.trim())) say(`“${s.thing}” needs a word to spot it by`);
    need('crimes', theme.crimes, 5);
    need('evidence', theme.evidence, 24, 40);
    need('jury questions', theme.juryQuestions, 6);
    need('sentences', theme.sentences, 5);
  }
  if (themes.length === 0) problems.push('There must be at least one theme');
  if (new Set(twists.map((t) => t.id)).size !== twists.length) problems.push('Two twists have the same id');
  for (const t of twists) {
    if (!t.title.trim() || t.title.length > 30 || t.detail.length > 80) problems.push(`Twist “${t.title}”: the name or description is blank or too long`);
    if (t.effects.length === 0 || t.effects.some((e) => !(e in EFFECTS))) problems.push(`Twist “${t.title}”: pick at least one effect`);
  }
  if (!twists.some((t) => t.on)) problems.push('Switch on at least one twist');
  if (!settings.games.wrong) problems.push('Wrong Question must stay on, because it is the only game for three players');
  const within = (label: string, value: number, from: number, to: number) => {
    if (!Number.isInteger(value) || value < from || value > to) problems.push(`${label} must be a whole number from ${from} to ${to}`);
  };
  for (const length of CUP_LENGTHS) within(`Games in a ${length} cup`, settings.cups[length], 2, 12);
  for (const points of settings.placePoints) within('Cup points', points, 1, 100);
  for (const [at, label] of Object.entries(TIMED)) within(label, settings.seconds[at as TimedMoment], 3, 300);
  within('Finalists', settings.finalists, 2, 6);
  within('Nights', settings.heist.nights, 1, 5);
  within('Players per thief', settings.heist.playersPerThief, 3, 10);
  within('Attacks per game', settings.attacks.perGame, 0, 20);
  within('Seconds a GIF stays', settings.attacks.seconds, 1, 6);
  within('Wait between attacks', settings.attacks.wait, 3, 60);
  within('Shields', settings.attacks.shields, 0, 20);
  within('Largest upload in KB', settings.attacks.uploadKb, 100, 1500);
  return problems;
}

function contrastWithWhite(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

/** True when a value has every field the example has, with the same types. Lists follow their first item. */
export function sameShape(value: unknown, example: unknown): boolean {
  if (Array.isArray(example)) {
    return Array.isArray(value) && value.length <= 500 && (example.length === 0 || value.every((item) => sameShape(item, example[0])));
  }
  if (typeof example === 'object' && example !== null) {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      && Object.entries(example).every(([key, part]) => sameShape((value as Record<string, unknown>)[key], part));
  }
  return typeof value === typeof example;
}
