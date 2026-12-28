import { parseRoomCode, type ChatLine, type GameView, type JoinProblem, type RoomView } from '@plot-twist/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RoomConnection, type Ending } from './connection.ts';
import { memory } from './memory.ts';
import { CupPicker } from './screens/CupPicker.tsx';
import { Game } from './screens/Game.tsx';
import { Home } from './screens/Home.tsx';
import { Lobby } from './screens/Lobby.tsx';

const REFUSALS: Record<JoinProblem, string> = {
  'need-name': 'Type your name to join.',
  locked: 'The host has locked this room.',
  full: 'This room is full.',
};

export const ENDINGS: Record<Ending, string> = {
  left: '',
  elsewhere: 'You opened this room on another screen.',
  removed: 'The host removed you from the room.',
  'no-room': 'No room with that code. Check it and try again.',
  closed: 'That room has closed.',
  'slow-down': 'Too many tries. Wait a minute, then try again.',
  error: 'Something went wrong. Try joining again.',
};

const CHAT_KEPT = 60;

const codeInAddress = () => parseRoomCode(location.pathname);

export function App() {
  const [screen, setScreen] = useState<'home' | 'cup' | 'joining' | 'room'>('home');
  const [code, setCode] = useState(codeInAddress() ?? '');
  const [notice, setNotice] = useState('');
  const [room, setRoom] = useState<RoomView | null>(null);
  const [game, setGame] = useState<GameView | null>(null);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [me, setMe] = useState('');
  const [online, setOnline] = useState(true);
  const connection = useRef<RoomConnection | null>(null);

  const leaveScreen = useCallback((message: string) => {
    connection.current?.stop();
    connection.current = null;
    setRoom(null);
    setGame(null);
    setNotice(message);
    setScreen('home');
  }, []);

  const enter = useCallback((target: string, who: { name?: string; token?: string }) => {
    connection.current?.stop();
    setNotice('');
    setCode(target);
    setOnline(true);
    setScreen('joining');
    history.replaceState(null, '', `/j/${target}`);
    connection.current = new RoomConnection(target, who, {
      onWelcome(id, token) {
        setMe(id);
        memory.saveSeat({ code: target, token });
      },
      onRoom(next) {
        setRoom(next);
        setScreen('room');
      },
      onGame: setGame,
      onChat: (lines, all) => setChat((before) => (all ? lines : [...before, ...lines].slice(-CHAT_KEPT))),
      onRefused(reason) {
        // A saved seat from an older room with the same word: just ask for a name as usual.
        if (reason === 'need-name') memory.forgetSeat();
        leaveScreen(reason === 'need-name' && who.token ? '' : REFUSALS[reason]);
      },
      onEnd(why) {
        if (why !== 'elsewhere') memory.forgetSeat();
        if (why === 'left' || why === 'closed' || why === 'no-room') history.replaceState(null, '', '/');
        if (why === 'left' || why === 'closed') setCode('');
        leaveScreen(ENDINGS[why]);
      },
      onOnline: setOnline,
    });
  }, [leaveScreen]);

  // Opening a room link again, or refreshing, goes straight back to the same seat.
  useEffect(() => {
    const linked = codeInAddress();
    const seat = linked && memory.seat(linked);
    if (seat) enter(seat.code, seat);
    return () => connection.current?.stop();
  }, [enter]);

  if (screen === 'cup') {
    return (
      <CupPicker
        onBack={() => setScreen('home')}
        onOpen={(created) => enter(created.code, { name: memory.name(), token: created.token })}
      />
    );
  }

  if (screen === 'room' && room && connection.current) {
    const live = connection.current;
    const props = { room, me, chat, send: live.send.bind(live), upload: (data: ArrayBuffer) => live.upload(room.uploadTo, data) };
    return (
      <>
        {!online && <p className="offline" role="status">Reconnecting. Your seat is saved.</p>}
        {room.phase === 'lobby' || !game ? <Lobby {...props} /> : <Game {...props} game={game} now={() => live.now()} />}
      </>
    );
  }

  return (
    <Home
      code={code}
      busy={screen === 'joining'}
      stuck={screen === 'joining' && !online}
      notice={notice}
      onCode={setCode}
      onNotice={setNotice}
      onJoin={(target, name) => enter(target, { name })}
      onHost={() => {
        setNotice('');
        setScreen('cup');
      }}
      onCancel={() => leaveScreen('')}
    />
  );
}
