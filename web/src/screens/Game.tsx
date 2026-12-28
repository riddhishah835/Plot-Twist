import type { GameView } from '@plot-twist/shared';
import { Fragment, useEffect } from 'react';
import { useAwake } from '../awake.ts';
import { playSound } from '../sound.ts';
import { AttackButton, Hit } from './Attack.tsx';
import { ChatButton } from './Chat.tsx';
import { Intro, PickTwist, Ruling, Standings, Waiting, Winner } from './game/Between.tsx';
import { Morning, Night, Replay, Search } from './game/Cake.tsx';
import { Believe, Pretend, Unmask } from './game/FakeFriend.tsx';
import type { Stage } from './game/parts.tsx';
import { Blame, Describe, Draw, Sabotage, Show } from './game/Sketch.tsx';
import { Cross, Final, Jury, PickQuestion, Reading, Verdict, WriteAlibi } from './game/WorstAlibi.tsx';
import { Answer, Argue, Reveal } from './game/WrongQuestion.tsx';
import type { RoomProps } from './Lobby.tsx';
import { OptionsButton } from './Options.tsx';

export const COLOUR: Record<GameView['at'], 'sun' | 'teal' | 'red' | 'orange' | 'violet' | 'green' | 'night'> = {
  intro: 'violet', waiting: 'violet', standings: 'teal', twist: 'red', ruling: 'red', winner: 'sun',
  answer: 'sun', argue: 'sun', reveal: 'sun',
  pretend: 'green', believe: 'green', unmask: 'green',
  night: 'night', morning: 'orange', search: 'red', replay: 'orange',
  draw: 'teal', describe: 'teal', show: 'violet', blame: 'teal', sabotage: 'teal',
  final: 'red', alibi: 'orange', reading: 'orange', question: 'orange', cross: 'orange', jury: 'orange', verdict: 'red',
};

export const SOUND: Partial<Record<GameView['at'], Parameters<typeof playSound>[0]>> = {
  intro: 'go', final: 'go', reveal: 'reveal', unmask: 'reveal', search: 'reveal', replay: 'reveal', sabotage: 'reveal', verdict: 'reveal', winner: 'win',
};

export function Game(props: RoomProps & { game: GameView; now(): number }) {
  const { room, me, chat, send, game, now } = props;
  const { fight } = game;
  const has = (effect: GameView['twists'][number]['effects'][number]) => game.twists.some((t) => t.effects.includes(effect));
  useAwake();
  useEffect(() => { const sound = SOUND[game.at]; if (sound) playSound(sound); }, [game.step]);
  const hitUntil = fight?.hit?.until ?? 0;
  useEffect(() => {
    if (hitUntil <= now()) return;
    playSound('hit');
    navigator.vibrate?.(200);
  }, [hitUntil]);
  const stage: Stage = {
    game, me, now, room, chat, send, isHost: room.hostId === me,
    play: (move) => send({ ...move, step: game.step }),
  };
  return (
    <main className={`screen game ${COLOUR[game.at]}${has('upside') ? ' upside' : ''}`}>
      {/* A new step is a new screen: nothing typed or picked carries over. */}
      <Fragment key={game.step}>{screenFor(stage, () => send({ t: 'lobby' }))}</Fragment>
      <div className="bar">
        <ChatButton {...props} />
        {fight && game.at !== 'winner' && <AttackButton {...props} fight={fight} random={has('random')} />}
        <OptionsButton {...props} />
      </div>
      {fight && <Hit key={hitUntil} {...props} fight={fight} />}
    </main>
  );
}

export function screenFor(stage: Stage, onLobby: () => void) {
  const { game } = stage;
  switch (game.at) {
    case 'intro': return <Intro stage={{ ...stage, game }} />;
    case 'waiting': return <Waiting stage={{ ...stage, game }} />;
    case 'answer': return <Answer stage={{ ...stage, game }} />;
    case 'argue': return <Argue stage={{ ...stage, game }} />;
    case 'reveal': return <Reveal stage={{ ...stage, game }} />;
    case 'pretend': return <Pretend stage={{ ...stage, game }} />;
    case 'believe': return <Believe stage={{ ...stage, game }} />;
    case 'unmask': return <Unmask stage={{ ...stage, game }} />;
    case 'night': return <Night stage={{ ...stage, game }} />;
    case 'morning': return <Morning stage={{ ...stage, game }} />;
    case 'search': return <Search stage={{ ...stage, game }} />;
    case 'replay': return <Replay stage={{ ...stage, game }} />;
    case 'draw': return <Draw stage={{ ...stage, game }} />;
    case 'describe': return <Describe stage={{ ...stage, game }} />;
    case 'show': return <Show stage={{ ...stage, game }} />;
    case 'blame': return <Blame stage={{ ...stage, game }} />;
    case 'sabotage': return <Sabotage stage={{ ...stage, game }} />;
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
