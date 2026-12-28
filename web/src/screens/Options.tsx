import type { PlayerView } from '@plot-twist/shared';
import { useState } from 'react';
import { memory } from '../memory.ts';
import { Sheet } from '../Sheet.tsx';
import { screenLink } from '../site.ts';
import { Switch } from '../Switch.tsx';
import type { RoomProps } from './Lobby.tsx';

/** What the host can do about one player. */
export function PlayerSheet({ player, send, onClose }: { player: PlayerView; send: RoomProps['send']; onClose(): void }) {
  const act = (t: 'mute' | 'remove') => { send({ t, id: player.id }); onClose(); };
  return (
    <Sheet title={player.name} onClose={onClose}>
      <button type="button" className="button main" onClick={() => act('mute')}>{player.muted ? 'Let them chat and attack again' : 'Stop them chatting and attacking'}</button>
      <button type="button" className="button danger" onClick={() => act('remove')}>Remove from the room</button>
    </Sheet>
  );
}

export function OptionsButton({ room, me, send }: Pick<RoomProps, 'room' | 'me' | 'send'>) {
  const [open, setOpen] = useState(false);
  const [player, setPlayer] = useState<PlayerView | null>(null);
  const [sound, setSound] = useState(!memory.soundOff());
  const [gifs, setGifs] = useState(!memory.gifsOff());
  const isHost = room.hostId === me;
  const close = () => setOpen(false);
  return (
    <>
      <button type="button" className="bar-button" onClick={() => setOpen(true)}>Options</button>
      {open && (
        <Sheet title="Options" done="Close" onClose={close}>
          <Switch on={sound} onChange={(on) => { setSound(on); memory.set('soundOff', !on); }}><b>Sound</b></Switch>
          <Switch on={gifs} onChange={(on) => { setGifs(on); memory.set('gifsOff', !on); }}><b>Show GIFs</b><br />Off shows their names instead</Switch>
          <p>To show the scores on a TV, open <b className="address">{screenLink(room.code).replace(/^https?:\/\//, '')}</b> in its browser.</p>
          {isHost && room.players.length > 1 && (
            <fieldset className="chips">
              <legend>Mute or remove someone</legend>
              {room.players.filter((p) => p.id !== me).map((p) => <button key={p.id} type="button" onClick={() => { close(); setPlayer(p); }}>{p.name}</button>)}
            </fieldset>
          )}
          {isHost && room.phase === 'game' && <button type="button" className="button main" onClick={() => { send({ t: 'lobby' }); close(); }}>End the cup for everyone</button>}
          <button type="button" className="button danger" onClick={() => send({ t: 'leave' })}>Leave the room</button>
        </Sheet>
      )}
      {player && <PlayerSheet player={player} send={send} onClose={() => setPlayer(null)} />}
    </>
  );
}
