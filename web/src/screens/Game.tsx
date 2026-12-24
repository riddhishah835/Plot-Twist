import type { GameView } from '@plot-twist/shared';
import { Fragment, useState } from 'react';
import { Sheet } from '../Sheet.tsx';
import { Intro, PickTwist, Ruling, Standings, Waiting, Winner } from './game/Between.tsx';
import type { Stage } from './game/parts.tsx';
import { Cross, Final, Jury, PickQuestion, Reading, Verdict, WriteAlibi } from './game/WorstAlibi.tsx';
import { Answer, Argue, Reveal } from './game/WrongQuestion.tsx';
import type { RoomProps } from './Lobby.tsx';

const COLOUR: Record<GameView['at'], 'sun' | 'teal' | 'red' | 'orange' | 'violet'> = {
  intro: 'violet', waiting: 'violet', answer: 'sun', argue: 'sun', reveal: 'sun', standings: 'teal', twist: 'red', ruling: 'red',
  final: 'red', alibi: 'orange', reading: 'orange', question: 'orange', cross: 'orange', jury: 'orange', verdict: 'red', winner: 'sun',
};

export function Game({ room, me, send, game, now }: RoomProps & { game: GameView; now(): number }) {
  const [menu, setMenu] = useState(false);
  const isHost = room.hostId === me;
  const stage: Stage = {
    game, me, isHost, now, players: room.players,
    play: (move) => send({ ...move, step: game.step }),
  };
  return (
    <main className={`screen game ${COLOUR[game.at]}`}>
      {/* A new step is a new screen: nothing typed or picked carries over. */}
      <Fragment key={game.step}>{screenFor(stage, () => send({ t: 'lobby' }))}</Fragment>
      <button type="button" className="link options" onClick={() => setMenu(true)}>Options</button>
      {menu && (
        <Sheet title="Options" onClose={() => setMenu(false)}>
          {isHost && <button type="button" className="button main" onClick={() => send({ t: 'lobby' })}>End the cup for everyone</button>}
          <button type="button" className="button danger" onClick={() => send({ t: 'leave' })}>Leave the room</button>
        </Sheet>
      )}
    </main>
  );
}

function screenFor(stage: Stage, onLobby: () => void) {
  const { game } = stage;
  switch (game.at) {
    case 'intro': return <Intro stage={{ ...stage, game }} />;
    case 'waiting': return <Waiting stage={{ ...stage, game }} />;
    case 'answer': return <Answer stage={{ ...stage, game }} />;
    case 'argue': return <Argue stage={{ ...stage, game }} />;
    case 'reveal': return <Reveal stage={{ ...stage, game }} />;
    case 'standings': return <Standings stage={{ ...stage, game }} />;
    case 'twist': return <PickTwist stage={{ ...stage, game }} />;
    case 'ruling': return <Ruling stage={{ ...stage, game }} />;
    case 'final': return <Final stage={{ ...stage, game }} />;
    case 'alibi': return <WriteAlibi stage={{ ...stage, game }} />;
    case 'reading': return <Reading stage={{ ...stage, game }} />;
    case 'question': return <PickQuestion stage={{ ...stage, game }} />;
    case 'cross': return <Cross stage={{ ...stage, game }} />;
    case 'jury': return <Jury stage={{ ...stage, game }} />;
    case 'verdict': return <Verdict stage={{ ...stage, game }} />;
    case 'winner': return <Winner stage={{ ...stage, game }} onLobby={onLobby} />;
  }
}
