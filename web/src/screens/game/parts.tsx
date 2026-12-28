import { LIMITS, NOBODY, TEAMS, teamId, type ChatLine, type ClientMessage, type GameView, type PlayMessage, type RoomView, type Progress } from '@plot-twist/shared';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Avatar } from '../../Avatar.tsx';
import { playSound } from '../../sound.ts';

/** A move without its step number, which is filled in on the way out. */
export type Move = PlayMessage extends infer M ? (M extends { step: number } ? Omit<M, 'step'> : never) : never;

/** The moment on screen, plus what every screen needs around it. */
export interface Stage<View extends GameView = GameView> {
  game: View;
  me: string;
  isHost: boolean;
  room: RoomView;
  chat: ChatLine[];
  now(): number;
  play(move: Move): void;
  send(message: ClientMessage): void;
}

export type StageAt<At extends GameView['at']> = Stage<Extract<GameView, { at: At }>>;

const TEAM_FACES = ['🐐', '🦆', '🐌', '🐦'];
const teamOf = (id: string) => TEAMS.findIndex((_, i) => teamId(i) === id);

/** The id this player's scores are under: their own, or their team's. */
export function mySide({ room, me }: Stage): string {
  const team = room.players.find((p) => p.id === me)?.team ?? null;
  return team === null ? me : teamId(team);
}

/** Works for players and teams. */
export function nameOf(stage: Stage, id: string): string {
  if (id === stage.me) return 'You';
  const team = teamOf(id);
  if (team >= 0) return `Team ${TEAMS[team]}`;
  return stage.room.players.find((p) => p.id === id)?.name ?? 'Someone who left';
}

export const whose = (stage: Stage, id: string) => (id === stage.me ? 'Your' : `${nameOf(stage, id)}’s`);
/** "You were" or "Kabir was". */
export const was = (stage: Stage, id: string) => (id === stage.me ? 'You were' : `${nameOf(stage, id)} was`);

export function Face({ stage, id, size = 52 }: { stage: Stage; id: string; size?: number }) {
  const team = teamOf(id);
  if (team >= 0) return <span className="team-face" style={{ width: size, height: size, fontSize: size * 0.6 }} aria-hidden="true">{TEAM_FACES[team]}</span>;
  return <Avatar look={stage.room.players.find((p) => p.id === id)?.avatar ?? 0} size={size} />;
}

export function listNames(names: string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** Whole seconds until the moment ends, on the room's clock. */
export function useSecondsLeft({ game, now }: Stage): number | null {
  const left = () => (game.endsAt === null ? null : Math.max(0, Math.ceil((game.endsAt - now()) / 1000)));
  const [seconds, setSeconds] = useState(left);
  useEffect(() => {
    setSeconds(left());
    const timer = setInterval(() => setSeconds(left()), 100);
    return () => clearInterval(timer);
  }, [game.endsAt]);
  return seconds;
}

/** Runs once when time is up, so whatever is typed or picked still counts. */
export function useTimeUp(stage: Stage, run: () => void): void {
  const latest = useRef(run);
  latest.current = run;
  const { endsAt } = stage.game;
  useEffect(() => {
    if (endsAt === null) return;
    // Someone who reconnects after the end has nothing to hand in.
    const wait = endsAt - stage.now();
    if (wait < 0) return;
    const timer = setTimeout(() => latest.current(), wait);
    return () => clearTimeout(timer);
  }, [endsAt]);
}

export function Head({ stage, title, note }: { stage: Stage; title: string; note?: string }) {
  const seconds = useSecondsLeft(stage);
  const hurry = seconds !== null && seconds > 0 && seconds <= 5;
  useEffect(() => { if (hurry) playSound('tick'); }, [seconds]);
  return (
    <header className="game-head">
      <div>
        <p>{note ?? `Game ${stage.game.number} of ${stage.game.size}`}</p>
        <h1>{title}</h1>
      </div>
      {seconds !== null && <div className={seconds <= 5 ? 'clock hurry' : 'clock'} role="timer" aria-label={`${seconds} seconds left`}>{seconds}</div>}
    </header>
  );
}

export function CupProgress({ game }: { game: GameView }) {
  return (
    <div className="cup-progress" role="img" aria-label={`Game ${game.number} of ${game.size}`}>
      {Array.from({ length: game.size }, (_, i) => <span key={i} className={i < game.number ? 'done' : ''} />)}
      <Trophy size={30} />
    </div>
  );
}

export function Trophy({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" stroke="#3B12B0" strokeWidth="2.4" strokeLinejoin="round">
      <path d="M10 8H3c0 8 3 12 9 12M30 8h7c0 8-3 12-9 12" fill="none" />
      <path d="M9 4h22c0 13-3 20-11 20S9 17 9 4z" fill="#FFD91A" />
      <path d="M18 24h4v6h6v6H12v-6h6z" fill="#FF8A1F" />
    </svg>
  );
}

export function TwistStrips({ twists }: Pick<GameView, 'twists'>) {
  if (twists.length === 0) return null;
  return (
    <div className="strips">
      <p>Twists in play</p>
      <ul>{twists.map((t) => <li key={t.id}>{t.title}</li>)}</ul>
    </div>
  );
}

export function waitingLine({ done, of }: Progress): string {
  const left = of - done;
  return left > 0 ? `Waiting for ${left} more.` : 'That’s everyone.';
}

/** Lets the host move on when everyone has finished laughing. */
export function SkipButton({ stage, children }: { stage: Stage; children: ReactNode }) {
  return stage.isHost ? <button type="button" className="button go" onClick={() => stage.play({ t: 'next' })}>{children}</button> : null;
}

/** A guilty player's words from the chat, thrown back at them. */
export function Quote({ children, text }: { children: ReactNode; text: string | null }) {
  return text ? <div className="paper dark slap tilt-back"><p>{children}</p><strong>“{text}”</strong></div> : null;
}

interface Choice {
  id: string;
  /** Used on the vote button: "Vote for Kabir". */
  name: string;
  body: ReactNode;
  disabled?: boolean;
}

interface BallotProps {
  stage: Stage;
  choices: Choice[];
  mine: string | null;
  progress: Progress;
  canVote?: boolean;
  /** Before the choice's name on the button. */
  verb?: string;
  prompt?: string;
  /** Puts short choices side by side. */
  narrow?: boolean;
  /** Shown between the choices and the button. */
  children?: ReactNode;
}

/** Pick one and confirm. A pick that was never confirmed still counts when time runs out. */
export function Ballot({ stage, choices, mine, progress, canVote = stage.me !== '', verb = 'Vote for', prompt = 'Pick someone', narrow, children }: BallotProps) {
  const [pick, setPick] = useState(mine);
  const vote = () => { if (canVote && pick !== null && pick !== mine) stage.play({ t: 'vote', choice: pick }); };
  useTimeUp(stage, vote);
  const picked = choices.find((c) => c.id === pick);
  return (
    <>
      <ul className={narrow ? 'ballot two' : 'ballot'}>
        {choices.map((c) => (
          <li key={c.id}>
            {c.disabled || !canVote
              ? <div className={c.disabled ? 'choice own' : 'choice'}>{c.body}</div>
              : <button type="button" className="choice" aria-pressed={pick === c.id} onClick={() => setPick(c.id)}>{c.body}</button>}
          </li>
        ))}
      </ul>
      {children}
      <div className="act stick">
        {(mine !== null || !canVote) && <p role="status">{canVote ? 'Your vote is in. ' : 'The votes are coming in. '}{waitingLine(progress)}</p>}
        {canVote && (
          <button type="button" className="button go" disabled={!picked || pick === mine} onClick={vote}>
            {!picked ? prompt : pick === mine ? 'Locked in' : `${verb} ${picked.name}`}
          </button>
        )}
      </div>
    </>
  );
}

/** Everyone at the table as ballot choices, with "Nobody" when that is a possible answer. */
export function suspects(stage: Stage, members: string[], extra: (id: string) => { note?: ReactNode; disabled?: boolean } = () => ({})): Choice[] {
  const choices: Choice[] = members.map((id) => {
    const { note, disabled = false } = extra(id);
    return {
      id, name: nameOf(stage, id), disabled: disabled || id === stage.me,
      body: <><Face stage={stage} id={id} size={38} /><span className="who">{nameOf(stage, id)}</span>{note}</>,
    };
  });
  if (stage.game.twists.some((t) => t.effects.includes('nobody'))) {
    choices.push({ id: NOBODY, name: 'nobody', body: <span className="who">It was nobody</span> });
  }
  return choices;
}

/** The latest chat from this table, so remote players can argue without leaving the vote. */
export function Argument({ stage, members }: { stage: Stage; members: string[] }) {
  const [line, setLine] = useState('');
  const lines = stage.chat.filter((l) => members.includes(l.from) && l.text).slice(-3);
  return (
    <div className="argument">
      <ul className="lines" aria-live="polite">
        {lines.map((l) => <li key={l.n}><Face stage={stage} id={l.from} size={30} /><span><b className="unseen">{nameOf(stage, l.from)}: </b>{l.text}</span></li>)}
      </ul>
      {stage.me && <form className="say" onSubmit={(e) => { e.preventDefault(); if (line.trim()) { stage.send({ t: 'say', text: line, gif: null }); setLine(''); } }}>
        <input aria-label="Say something" placeholder="Accuse someone" autoComplete="off" maxLength={LIMITS.line} enterKeyHint="send" value={line} onChange={(e) => setLine(e.target.value)} />
        <button disabled={!line.trim()}>Send</button>
      </form>}
    </div>
  );
}
