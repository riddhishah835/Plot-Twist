import { parseRoomCode, type GameView, type RoomView } from '@plot-twist/shared';
import { Fragment, useEffect, useRef, useState } from 'react';
import { ENDINGS } from '../App.tsx';
import { Avatar } from '../Avatar.tsx';
import { useAwake } from '../awake.ts';
import { RoomConnection, type ScreenView } from '../connection.ts';
import { Gif } from '../Gif.tsx';
import { QrCode } from '../QrCode.tsx';
import { roomLink } from '../site.ts';
import { playSound } from '../sound.ts';
import { useUntil } from './Attack.tsx';
import { COLOUR, screenFor, SOUND } from './Game.tsx';
import { Face, nameOf, TwistStrips, type Stage } from './game/parts.tsx';

/** Moments when everyone is busy on their own phone. */
const SECRET = new Set<GameView['at']>(['waiting', 'pretend', 'draw', 'describe', 'night', 'alibi']);

/** The scoreboard for a TV or laptop. It shows only what everyone may know. */
export default function BigScreen({ code: rawCode }: { code: string }) {
  const code = parseRoomCode(rawCode);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [view, setView] = useState<ScreenView | null>(null);
  const [notice, setNotice] = useState(code ? 'Connecting…' : ENDINGS['no-room']);
  const connection = useRef<RoomConnection | null>(null);
  useAwake();
  useEffect(() => {
    if (!code) return;
    const live = new RoomConnection(code, 'screen', {
      onRoom: setRoom,
      onScreen: setView,
      onOnline: (online) => setNotice(online ? '' : 'Reconnecting…'),
      onRefused: () => setNotice('The host has locked this room. Unlock it, then refresh this page.'),
      onEnd: (why) => { setRoom(null); setNotice(ENDINGS[why]); },
    });
    connection.current = live;
    return () => live.stop();
  }, [code]);

  const game = view?.game ?? null;
  useEffect(() => { const sound = game && SOUND[game.at]; if (sound) playSound(sound); }, [game?.step]);

  if (!room || !view) return <main className="screen"><h1 className="huge">Plot Twist</h1><p role="status">{notice}</p></main>;
  const now = () => connection.current?.now() ?? Date.now();
  const stage = game && ({ game, me: '', now, room, chat: [], isHost: false, play() {}, send() {} } satisfies Stage);
  return (
    <main className={`tv ${game ? COLOUR[game.at] : 'teal'}`}>
      {notice && <p className="offline" role="status">{notice}</p>}
      <section className="tv-stage game">
        {!stage ? <Guests room={room} />
          : <Fragment key={stage.game.step}>{
            SECRET.has(stage.game.at) ? <><h1 className="huge">Look at your phones</h1><p>Game {stage.game.number} of {stage.game.size} is on. Trust nobody.</p></>
            : stage.game.at === 'standings' ? <><h1 className="huge">After game {stage.game.number} of {stage.game.size}</h1><p>Last place changes the rules next.</p></>
            : screenFor(stage, () => {})}</Fragment>}
      </section>
      <aside>
        {stage && (
          <ol className="rows">
            {view.rows.map((r, i) => (
              <li key={r.id}><span className="place">{i + 1}</span><Face stage={stage} id={r.id} size={36} /><span className="who">{nameOf(stage, r.id)}</span><strong>{r.score}</strong></li>
            ))}
          </ol>
        )}
        {game && <TwistStrips twists={game.twists} />}
        <div className={stage ? 'tv-join' : 'tv-join tv-guests'}><QrCode text={roomLink(room.code)} size={stage ? 90 : 260} /><p>{stage ? 'Join late with code' : 'Join with code'}<strong className="code">{room.code}</strong></p></div>
      </aside>
      <ul className="tv-hits">{view.hits.map((h) => <HitCard key={`${h.to} ${h.until}`} hit={h} room={room} now={now} />)}</ul>
    </main>
  );
}

function Guests({ room }: { room: RoomView }) {
  return (
    <>
      <h1 className="huge">{room.players.length === 0 ? 'Who’s in?' : `${room.players.length} in so far`}</h1>
      <ul className="players">
        {room.players.map((p) => <li key={p.id} className={p.online ? 'pop player' : 'pop player away'}><Avatar look={p.avatar} /><span className="player-name">{p.name}</span></li>)}
      </ul>
    </>
  );
}

function HitCard({ hit, room, now }: { hit: ScreenView['hits'][number]; room: RoomView; now(): number }) {
  if (!useUntil(hit.until, now)) return null;
  const name = (id: string) => room.players.find((p) => p.id === id)?.name ?? 'Someone';
  return <li className="slap"><Gif id={hit.gif} gifs={room.gifs} size={90} /><b>{name(hit.from)} got {name(hit.to)}</b></li>;
}
