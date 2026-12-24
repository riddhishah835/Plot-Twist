import { useEffect, useState } from 'react';
import type { RoomProps } from './Lobby.tsx';

/** Step 1 stops at the shared countdown. The party games plug in here next. */
export function Game({ room, me, send, now }: RoomProps & { now(): number }) {
  const [left, setLeft] = useState(() => (room.startsAt ?? 0) - now());
  useEffect(() => {
    const timer = setInterval(() => setLeft((room.startsAt ?? 0) - now()), 50);
    return () => clearInterval(timer);
  });

  if (room.players.find((p) => p.id === me)?.watching) {
    return <main className="screen game"><h1>You’re in!</h1><p>A game is running. You play from the next one.</p></main>;
  }
  if (left > 0) {
    const count = Math.ceil(left / 1000);
    return <main className="screen game" role="timer"><p>Get ready</p><div key={count} className="count slap">{count}</div></main>;
  }
  return (
    <main className="screen game">
      <h1>Everyone’s in!</h1>
      <p>The first party game goes here. It’s the next thing to be built.</p>
      {room.hostId === me && <button type="button" className="button sunny" onClick={() => send({ t: 'lobby' })}>Back to the lobby</button>}
    </main>
  );
}
