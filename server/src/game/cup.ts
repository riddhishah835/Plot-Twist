/**
 * How a cup runs: which game comes next, points, standings, twists and the
 * final. No networking and no clock of its own. The games are in their own files.
 */
import { PARTY_GAMES, PARTY_IDS, TEAMS, teamId, type GameView, type PartyId, type PlayMessage, type TwistCard } from '@plot-twist/shared';
import { cake } from './cake.ts';
import { fakeFriend } from './fake-friend.ts';
import { freshFights, mayShield } from './fight.ts';
import { sketch } from './sketch.ts';
import { has, pickOne, progress, shuffle, sideOf, standings, type CupState, type Moment, type PartyGame, type Table } from './state.ts';
import { worstAlibi, type Trial } from './worst-alibi.ts';
import { wrongQuestion } from './wrong-question.ts';

type Between =
  | { at: 'intro'; game: PartyId }
  | { at: 'standings' }
  | { at: 'twist'; picker: string; options: TwistCard[]; scrapping: boolean }
  | { at: 'ruling'; twist: TwistCard; scrapped: boolean }
  | { at: 'winner'; winner: string };

// Each game only ever gets moments that it made itself, which the lookup below makes sure of.
const GAMES = { wrong: wrongQuestion, fake: fakeFriend, cake, sketch, alibi: worstAlibi } as unknown as Record<PartyId | 'alibi', PartyGame<Moment>>;
const OWNER: Partial<Record<Moment['at'], keyof typeof GAMES>> = {
  answer: 'wrong', argue: 'wrong', reveal: 'wrong',
  pretend: 'fake', believe: 'fake', unmask: 'fake',
  night: 'cake', morning: 'cake', search: 'cake', replay: 'cake',
  draw: 'sketch', describe: 'sketch', show: 'sketch', blame: 'sketch', sabotage: 'sketch',
  final: 'alibi', alibi: 'alibi', reading: 'alibi', question: 'alibi', cross: 'alibi', jury: 'alibi', verdict: 'alibi',
};
const gameOf = (moment: Moment): PartyGame<Moment> | null => {
  const owner = OWNER[moment.at];
  return owner ? GAMES[owner] : null;
};

/** Phones send what is typed when time runs out. This is how long the room waits for it. */
const LATE_MS = 1_500;
const BRIBE_POINTS = 5;

/** Moments with nothing to do but watch, which the host may cut short. */
const SKIPPABLE: ReadonlySet<Moment['at']> = new Set([
  'reveal', 'unmask', 'search', 'replay', 'show', 'sabotage', 'standings', 'ruling', 'final', 'reading', 'verdict',
]);

export function startCup(size: number, teams: boolean, mix: PartyId[], table: Table, now: number, speed: number): CupState {
  const cup: CupState = {
    size, number: 1, step: 0, endsAt: null, scores: {}, gains: {}, form: {}, twists: [], played: [], said: {}, fights: {}, hits: {},
    teams: teams ? {} : null, moment: { at: 'intro' },
  };
  seatTeams(cup, table);
  nextGame(cup, table, mix, now, speed);
  return cup;
}

/** Puts anyone without a team into the smallest one. Later arrivals never move anybody. */
export function seatTeams(cup: CupState, table: Table): void {
  if (!cup.teams) return;
  const taken = Object.values(cup.teams);
  const teams = taken.length > 0 ? Math.max(...taken) + 1 : Math.max(2, Math.min(TEAMS.length, Math.floor(table.players.length / 4)));
  for (const id of table.players) {
    if (id in cup.teams) continue;
    const sizes = Array.from({ length: teams }, (_, t) => table.players.filter((p) => cup.teams![p] === t).length);
    cup.teams[id] = sizes.indexOf(Math.min(...sizes));
  }
}

function go(cup: CupState, moment: Between | Moment, table: Table, now: number, speed: number): void {
  cup.moment = moment;
  cup.step++;
  cup.said = {};
  cup.endsAt = moment.at === 'winner' ? null : now + (table.settings.seconds[moment.at] * 1000) / speed;
}

export function deadline(cup: CupState, table: Table, speed: number): number {
  if (cup.endsAt === null) return Infinity;
  const typed = cup.moment.at === 'twist' || gameOf(cup.moment)?.waiting(cup.moment, table, cup);
  return cup.endsAt + (typed ? LATE_MS / speed : 0);
}

/**
 * Turns a game's own points into cup points by finishing place. Ties share the
 * better place. A team's result is its players' average, so uneven teams stay fair.
 */
export function award(cup: CupState, points: Record<string, number>, table: Table): void {
  const playing = table.players.filter((id) => id in points);
  for (const id of playing) cup.form[id] = (cup.form[id] ?? 0) + points[id]!;
  const sides = [...new Set(playing.map((id) => sideOf(cup, id)))].sort((a, b) => (cup.teams ? a.localeCompare(b) : 0));
  const results = sides.map((side) => {
    const own = playing.filter((id) => sideOf(cup, id) === side).map((id) => points[id]!);
    return own.reduce((sum, p) => sum + p, 0) / own.length;
  });
  cup.gains = {};
  sides.forEach((_, seat) => {
    const place = results.filter((r) => r > results[seat]!).length;
    const receiver = has(cup, 'left') ? sides[(seat + 1) % sides.length]! : sides[seat]!;
    cup.gains[receiver] = table.settings.placePoints[place] ?? 1;
  });
  for (const [id, gain] of Object.entries(cup.gains)) cup.scores[id] = (cup.scores[id] ?? 0) + gain;
}

/** True when everyone who can still move has done so. */
export function everyoneDone(cup: CupState, table: Table): boolean {
  const m = cup.moment as Between;
  if (m.at === 'twist') return !table.players.includes(m.picker);
  return gameOf(cup.moment)?.waiting(cup.moment, table, cup)?.every((list) => {
    const { done, of } = progress(list, table);
    return done === of;
  }) ?? false;
}

/** Applies one player's move. Returns whether anything changed. */
export function play(
  cup: CupState, table: Table, mix: PartyId[], me: string, isHost: boolean, message: PlayMessage, now: number, speed: number,
): boolean {
  if (message.step !== cup.step) return false;
  if (message.t === 'next') {
    if (!isHost || !SKIPPABLE.has(cup.moment.at)) return false;
    advance(cup, table, mix, now, speed);
    return true;
  }
  if (!table.players.includes(me)) return false;
  if (message.t === 'twist') {
    const m = cup.moment as Between;
    const picked = m.at === 'twist' && m.picker === me ? m.options.find((t) => t.id === message.twist) : undefined;
    if (!picked || m.at !== 'twist') return false;
    m.options = [picked];
    advance(cup, table, mix, now, speed);
    return true;
  }
  if (!gameOf(cup.moment)?.move(cup.moment, table, cup, me, message)) return false;
  if (everyoneDone(cup, table)) advance(cup, table, mix, now, speed);
  return true;
}

/** Moves the cup on to its next moment. */
export function advance(cup: CupState, table: Table, mix: PartyId[], now: number, speed: number): void {
  const to = (moment: Between | Moment) => go(cup, moment, table, now, speed);
  const game = gameOf(cup.moment);
  if (game) {
    const following = game.next(cup.moment, table, cup);
    if (following) {
      if (following.at === 'verdict') payBribes(cup, (following as { trial: Trial } & Moment).trial);
      return to(following);
    }
    if (cup.moment.at === 'verdict') return to({ at: 'winner', winner: (cup.moment as { trial: Trial } & Moment).trial.contenders[0]! });
    award(cup, game.points(cup.moment), table);
    return to({ at: 'standings' });
  }
  const m = cup.moment as Between;
  switch (m.at) {
    case 'intro':
      return to(GAMES[m.game].begin(table, cup));
    case 'standings': {
      const picker = lastPlaced(cup, table);
      const cards = table.twists.filter((t) => t.on);
      const unused = cards.filter((t) => !cup.twists.some((used) => used.id === t.id));
      const scrapping = unused.length === 0;
      const options = shuffle(scrapping ? cup.twists : unused, table.random).slice(0, 3);
      if (!picker || options.length === 0) return nextGame(cup, table, mix, now, speed);
      return to({ at: 'twist', picker, scrapping, options });
    }
    case 'twist': {
      // The room chooses when time runs out. A picked twist is the only option left.
      const twist = pickOne(m.options, table.random)!;
      cup.twists = m.scrapping ? cup.twists.filter((t) => t.id !== twist.id) : [...cup.twists, twist];
      return to({ at: 'ruling', twist, scrapped: m.scrapping });
    }
    case 'ruling':
      cup.number++;
      return nextGame(cup, table, mix, now, speed);
    case 'winner':
      return;
  }
}

/** Whoever is last, or the player who has done least for the last team. Ties are drawn. */
function lastPlaced(cup: CupState, table: Table): string | undefined {
  const present = table.players.filter((id) => table.online.has(id));
  const rows = standings(cup, present);
  const last = rows.at(-1);
  if (!last) return undefined;
  const tied = rows.filter((row) => row.score === last.score && row.gain === last.gain);
  const side = pickOne(tied, table.random)!.id;
  const members = present.filter((id) => sideOf(cup, id) === side);
  const least = Math.min(...members.map((id) => cup.form[id] ?? 0));
  return pickOne(members.filter((id) => (cup.form[id] ?? 0) === least), table.random);
}

function payBribes(cup: CupState, trial: Trial): void {
  cup.gains = {};
  for (const [juror, finalist] of Object.entries(trial.bribes)) {
    if (finalist !== trial.contenders[0]) continue;
    const side = sideOf(cup, juror);
    cup.gains[side] = has(cup, 'lowest') ? -BRIBE_POINTS : BRIBE_POINTS;
    cup.scores[side] = (cup.scores[side] ?? 0) + cup.gains[side]!;
  }
}

function nextGame(cup: CupState, table: Table, mix: PartyId[], now: number, speed: number): void {
  cup.fights = freshFights(cup, table);
  if (cup.number >= cup.size) return go(cup, GAMES.alibi.begin(table, cup), table, now, speed);
  const game = chooseGame(cup, table, mix);
  cup.played.push(game);
  go(cup, { at: 'intro', game }, table, now, speed);
}

/** A random game for this many players: one played least so far, and never the same twice in a row if there is a choice. */
function chooseGame(cup: CupState, table: Table, mix: PartyId[]): PartyId {
  const here = table.players.filter((id) => table.online.has(id)).length;
  const suits = (id: PartyId) => table.settings.games[id] && PARTY_GAMES[id].min <= here;
  const wanted = PARTY_IDS.filter((id) => suits(id) && mix.includes(id));
  const possible = wanted.length > 0 ? wanted : ['wrong' as const];
  const fresh = possible.filter((id) => id !== cup.played.at(-1));
  const times = (id: PartyId) => cup.played.filter((p) => p === id).length;
  const options = fresh.length > 0 ? fresh : possible;
  const least = Math.min(...options.map(times));
  return pickOne(options.filter((id) => times(id) === least), table.random)!;
}

/** What one player's phone may know right now. The big screen asks as nobody (''). */
export function view(cup: CupState, table: Table, me: string): GameView {
  const card = ({ id, title, detail, effects }: TwistCard) => ({ id, title, detail, effects });
  const fight = cup.fights[me];
  const base = {
    step: cup.step, number: cup.number, size: cup.size, twists: cup.twists.map(card), endsAt: cup.endsAt,
    // A leader who may not use shields sees none.
    fight: fight ? { ...fight, shields: mayShield(cup, table, me) ? fight.shields : 0, hit: cup.hits[me] ?? null } : null,
  };
  const game = gameOf(cup.moment);
  if (game) return { ...base, ...game.view(cup.moment, table, cup, me) } as GameView;
  const m = cup.moment as Between;
  switch (m.at) {
    case 'intro': {
      const { title, line } = PARTY_GAMES[m.game];
      return { ...base, at: 'intro', game: m.game, title: m.game === 'cake' ? table.theme.heist.title : title, line, played: cup.played.slice(0, -1) };
    }
    case 'standings':
      return { ...base, at: 'standings', rows: standings(cup, table.players), teams: cup.teams !== null };
    case 'twist':
      return { ...base, at: 'twist', picker: m.picker, options: m.options.map(card), scrapping: m.scrapping };
    case 'ruling':
      return { ...base, at: 'ruling', title: m.twist.title, detail: m.twist.detail, scrapped: m.scrapped };
    case 'winner': {
      const rows = standings(cup, table.players);
      const side = sideOf(cup, m.winner);
      const first = rows.filter((row) => row.id === side);
      return { ...base, at: 'winner', winner: m.winner, team: cup.teams?.[m.winner] ?? null, rows: [...first, ...rows.filter((row) => row.id !== side)] };
    }
  }
}
