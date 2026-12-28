import { MIN_PLAYERS, PARTY_GAMES, type ChatLine, type ClientMessage, type PlayerView, type RoomView } from '@plot-twist/shared';
import { useState } from 'react';
import { Avatar } from '../Avatar.tsx';
import { CupChoices, CUPS } from '../CupOptions.tsx';
import { Gif } from '../Gif.tsx';
import { QrCode } from '../QrCode.tsx';
import { Sheet } from '../Sheet.tsx';
import { roomLink } from '../site.ts';
import { Switch } from '../Switch.tsx';
import { ChatButton } from './Chat.tsx';
import { OptionsButton, PlayerSheet } from './Options.tsx';

export interface RoomProps {
  room: RoomView;
  me: string;
  chat: ChatLine[];
  send(message: ClientMessage): void;
  /** Adds a GIF to the room, and returns its id there. */
  upload(data: ArrayBuffer): Promise<string | null>;
}

export function Lobby(props: RoomProps) {
  const { room, me, chat, send } = props;
  const [sheet, setSheet] = useState<'cup' | PlayerView | null>(null);
  const [shared, setShared] = useState('');
  const isHost = room.hostId === me;
  const host = room.players.find((p) => p.id === room.hostId);
  const here = room.players.filter((p) => p.online).length;
  const away = room.players.length - here;
  const { cup, theme, teams, mix } = room.options;
  const { name: themeName, colour } = room.menu.themes.find((t) => t.id === theme) ?? room.menu.themes[0]!;
  const later = room.menu.games.filter((id) => mix.includes(id) && PARTY_GAMES[id].min > here);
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
                <span className="player-note">{!p.online ? 'Away' : p.id === room.hostId ? 'Host' : p.muted ? 'Muted' : ''}</span>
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

      <section className="cup-card" style={{ background: colour }}>
        <div>{CUPS[cup].title}, {room.menu.cups[cup]} games<strong>{themeName}</strong></div>
        {isHost && <button type="button" onClick={() => setSheet('cup')}>Change</button>}
      </section>

      {isHost ? (
        <>
          <Switch on={teams} onChange={(on) => send({ t: 'options', options: { teams: on } })}><b>Play in teams</b><br />Everyone is sorted into even teams</Switch>
          <Switch on={room.locked} onChange={(locked) => send({ t: 'lock', locked })}><b>Lock the room</b><br />Stops new players joining</Switch>
        </>
      ) : teams && <p>You’ll be sorted into teams when the cup starts.</p>}
      {here >= MIN_PLAYERS && later.length > 0 && <p>{later.map((id) => `${PARTY_GAMES[id].title} needs ${PARTY_GAMES[id].min} players`).join('. ')}.</p>}

      {chat.length > 0 && (
        <ul className="lines" aria-label="Latest messages">
          {chat.slice(-3).map((l) => {
            const from = room.players.find((p) => p.id === l.from);
            return <li key={l.n}><Avatar look={from?.avatar ?? 0} size={30} /><span>{l.text}{l.gif && <Gif id={l.gif} gifs={room.gifs} size={64} />}</span></li>;
          })}
        </ul>
      )}
      <div className="foot">
        {isHost ? (
          <>
            {here < MIN_PLAYERS && <p>Share the code. You need at least {MIN_PLAYERS} players.</p>}
            <button type="button" className="button main" disabled={here < MIN_PLAYERS} onClick={() => send({ t: 'start' })}>Start the cup</button>
          </>
        ) : <p role="status">Waiting for {host?.name ?? 'the host'} to start.</p>}
        <div className="bar"><ChatButton {...props} /><OptionsButton {...props} /></div>
      </div>

      {sheet === 'cup' && (
        <Sheet title="Change the cup" done="Done" onClose={() => setSheet(null)}>
          <CupChoices menu={room.menu} value={room.options} onChange={(options) => send({ t: 'options', options })} />
        </Sheet>
      )}
      {sheet && sheet !== 'cup' && <PlayerSheet player={sheet} send={send} onClose={() => setSheet(null)} />}
    </main>
  );
}
