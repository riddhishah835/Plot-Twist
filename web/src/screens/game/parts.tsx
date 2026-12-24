import { TWISTS, type GameView, type PlayMessage, type PlayerView, type Progress, type TwistId } from '@plot-twist/shared';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Avatar } from '../../Avatar.tsx';

/** A move without its step number, which is filled in on the way out. */
export type Move = PlayMessage extends infer M ? (M extends { step: number } ? Omit<M, 'step'> : never) : never;

/** The moment on screen, plus what every screen needs around it. */
export interface Stage<View extends GameView = GameView> {
  game: View;
  me: string;
  isHost: boolean;
  players: PlayerView[];
  now(): number;
  play(move: Move): void;
}

export type StageAt<At extends GameView['at']> = Stage<Extract<GameView, { at: At }>>;

export function nameOf(stage: Stage, id: string): string {
  if (id === stage.me) return 'You';
  return stage.players.find((p) => p.id === id)?.name ?? 'Someone who left';
}

export function Face({ stage, id, size }: { stage: Stage; id: string; size?: number }) {
  return <Avatar look={stage.players.find((p) => p.id === id)?.avatar ?? 0} size={size} />;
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

export function TwistStrips({ twists }: { twists: TwistId[] }) {
  if (twists.length === 0) return null;
  return (
    <div className="strips">
      <p>Twists in play</p>
      <ul>{twists.map((id) => <li key={id}>{TWISTS[id].title}</li>)}</ul>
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
