import { MIN_PLAYERS, type ClientMessage, type PlayerView, type RoomView } from '@plot-twist/shared';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '../Avatar.tsx';
import { CupOptions } from '../CupOptions.tsx';
import { CUPS } from '../cups.ts';
import { QrCode } from '../QrCode.tsx';
import { roomLink } from '../site.ts';

export interface RoomProps {
  room: RoomView;
  me: string;
  send(message: ClientMessage): void;
}

export function Lobby({ room, me, send }: RoomProps) {
  const [sheet, setSheet] = useState<'cup' | PlayerView | null>(null);
  const [shared, setShared] = useState('');
  const isHost = room.hostId === me;
  const host = room.players.find((p) => p.id === room.hostId);
  const here = room.players.filter((p) => p.online).length;
  const away = room.players.length - here;
  const link = roomLink(room.code);

  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: 'Plot Twist', text: `Join my Plot Twist room: ${room.code}`, url: link });
      else {
        await navigator.clipboard.writeText(link);
        setShared('Link copied');
        setTimeout(() => setShared(''), 2_500);
      }
    } catch (error) {
      // Closing the share menu is not a problem worth mentioning.
      if ((error as Error).name !== 'AbortError') setShared(link);
    }
  }

  return (
    <main className="screen lobby">
      <div className="code-row">
        <div>
          <h1>Room code</h1>
          <div className="code">{room.code}</div>
          <button type="button" className="link left" onClick={share}>{shared || 'Share the link'}</button>
          <span className="unseen" role="status">{shared}</span>
        </div>
        <QrCode text={link} size={124} />
      </div>

      <section className="card" aria-label="Players">
        <div className="card-head">
          <b>{room.players.length} {room.players.length === 1 ? 'player' : 'players'}</b>
          <span>{room.locked ? 'Room locked' : away > 0 ? `${away} away` : ''}</span>
        </div>
        <ul className="players">
          {room.players.map((p) => {
            const label = p.id === me ? 'You' : p.name;
            const face = (
              <>
                <Avatar look={p.avatar} />
                <span className="player-name">{label}</span>
                <span className="player-note">{!p.online ? 'Away' : p.id === room.hostId ? 'Host' : ''}</span>
              </>
            );
            return (
              <li key={p.id} className={p.online ? 'pop' : 'pop away'}>
                {isHost && p.id !== me
                  ? <button type="button" className="player" aria-label={`${p.name}, options`} onClick={() => setSheet(p)}>{face}</button>
                  : <div className="player">{face}</div>}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="cup-card">
        <div>{CUPS[room.cup].title}, {room.cup} games<strong>House party</strong></div>
        {isHost && <button type="button" onClick={() => setSheet('cup')}>Change</button>}
      </section>

      {isHost && (
        <button type="button" className="lock" role="switch" aria-checked={room.locked} onClick={() => send({ t: 'lock', locked: !room.locked })}>
          <span><b>Lock the room</b><br />Stops new players joining</span><i aria-hidden="true" />
        </button>
      )}

      <div className="foot">
        {isHost ? (
          <>
            {here < MIN_PLAYERS && <p>Share the code. You need at least {MIN_PLAYERS} players.</p>}
            <button type="button" className="button main" disabled={here < MIN_PLAYERS} onClick={() => send({ t: 'start' })}>Start the cup</button>
          </>
        ) : <p role="status">Waiting for {host?.name ?? 'the host'} to start.</p>}
        <button type="button" className="link" onClick={() => send({ t: 'leave' })}>Leave the room</button>
      </div>

      {sheet === 'cup' && (
        <Sheet title="Change the cup" onClose={() => setSheet(null)}>
          <CupOptions value={room.cup} onPick={(cup) => { send({ t: 'cup', cup }); setSheet(null); }} />
        </Sheet>
      )}
      {sheet && sheet !== 'cup' && (
        <Sheet title={sheet.name} onClose={() => setSheet(null)}>
          <button type="button" className="button danger" onClick={() => { send({ t: 'remove', id: sheet.id }); setSheet(null); }}>Remove from the room</button>
        </Sheet>
      )}
    </main>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose(): void; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog ref={dialog} className="sheet" aria-label={title} onClose={onClose} onClick={(e) => e.target === dialog.current && onClose()}>
      <div>
        <h2>{title}</h2>
        {children}
        <button type="button" className="link" onClick={onClose}>Cancel</button>
      </div>
    </dialog>
  );
}
