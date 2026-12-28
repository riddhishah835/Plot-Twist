import type { Fight } from '@plot-twist/shared';
import { useEffect, useState } from 'react';
import { Avatar } from '../Avatar.tsx';
import { Gif } from '../Gif.tsx';
import { GifPicker } from '../GifPicker.tsx';
import { Sheet } from '../Sheet.tsx';
import type { RoomProps } from './Lobby.tsx';

interface Props extends RoomProps {
  fight: Fight;
  /** Attacks land on anyone while Random targets is in play. */
  random: boolean;
  now(): number;
}

/** True until that moment on the room's clock. */
export function useUntil(until: number, now: () => number): boolean {
  const [, tick] = useState(0);
  const left = until - now();
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => tick((n) => n + 1), left + 20);
    return () => clearTimeout(timer);
  });
  return left > 0;
}

export function AttackButton(props: Props) {
  const [open, setOpen] = useState(false);
  const waiting = useUntil(props.fight.readyAt, props.now);
  const { ammo } = props.fight;
  return (
    <>
      <button type="button" className="bar-button attack" disabled={ammo === 0 || waiting} onClick={() => setOpen(true)}>
        {waiting ? 'Reloading' : 'Attack'}<b>{ammo}</b>
      </button>
      {open && <AttackSheet {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function AttackSheet({ fight, random, onClose, ...props }: Props & { onClose(): void }) {
  const { room, me, send } = props;
  const myTeam = room.players.find((p) => p.id === me)?.team ?? null;
  const rivals = room.players.filter((p) => p.id !== me && p.online && !p.watching && (myTeam === null || p.team !== myTeam));
  const [to, setTo] = useState<string | null>(null);
  const [gif, setGif] = useState<string | null>('laugh');
  const target = rivals.find((p) => p.id === to);
  const ready = gif !== null && (random || target !== undefined);
  return (
    <Sheet title="Who gets it?" onClose={onClose}>
      {random ? <p>Random targets is in play, so it could hit anyone.</p> : (
        <ul className="players">
          {rivals.map((p) => (
            <li key={p.id}>
              <button type="button" className="player target" aria-pressed={to === p.id} onClick={() => setTo(p.id)}><Avatar look={p.avatar} /><span className="player-name">{p.name}</span></button>
            </li>
          ))}
        </ul>
      )}
      <GifPicker {...props} picked={gif} onPick={setGif} />
      <div className="stick">
        <button type="button" className="button danger" disabled={!ready} onClick={() => { send({ t: 'attack', to: to ?? '', gif: gif! }); onClose(); }}>
          {random ? 'Send it to someone' : target ? `Send it to ${target.name}` : 'Pick someone'}
        </button>
        <p className="hint">{fight.ammo} {fight.ammo === 1 ? 'attack' : 'attacks'} left. They might have a shield.</p>
      </div>
    </Sheet>
  );
}

/** A GIF someone threw. Taps go straight through it, so it never stops anyone playing. */
export function Hit({ room, send, fight, now }: Pick<Props, 'room' | 'send' | 'fight' | 'now'>) {
  const { hit, shields } = fight;
  const showing = useUntil(hit?.until ?? 0, now);
  if (!hit || !showing) return null;
  const from = room.players.find((p) => p.id === hit.from)?.name ?? 'Someone';
  return (
    <div className="hit" role="alert">
      <b>{from} got you</b>
      <div className="slap"><Gif id={hit.gif} gifs={room.gifs} size={190} /></div>
      {shields > 0 && (
        <div>
          <button type="button" onClick={() => send({ t: 'shield', bounce: false })}>Block</button>
          <button type="button" onClick={() => send({ t: 'shield', bounce: true })}>Bounce it back</button>
        </div>
      )}
    </div>
  );
}
