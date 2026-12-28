import { LIMITS } from '@plot-twist/shared';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '../Avatar.tsx';
import { Gif } from '../Gif.tsx';
import { GifPicker } from '../GifPicker.tsx';
import { Sheet } from '../Sheet.tsx';
import type { RoomProps } from './Lobby.tsx';

export function ChatButton(props: RoomProps) {
  const { chat, me } = props;
  const latest = chat.at(-1)?.n ?? 0;
  const [seen, setSeen] = useState(latest);
  const [open, setOpen] = useState(false);
  const unread = open ? 0 : chat.filter((l) => l.n > seen && l.from !== me).length;
  return (
    <>
      <button type="button" className="bar-button" onClick={() => setOpen(true)}>
        Chat{unread > 0 && <b className="unread" aria-label={`${unread} new`}>{unread}</b>}
      </button>
      {open && <ChatSheet {...props} onClose={() => { setSeen(latest); setOpen(false); }} />}
    </>
  );
}

function ChatSheet({ onClose, ...props }: RoomProps & { onClose(): void }) {
  const { room, me, chat, send } = props;
  const [text, setText] = useState('');
  const [gifs, setGifs] = useState(false);
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => { void end.current?.scrollIntoView({ block: 'nearest' }); }, [chat, gifs]);
  const muted = room.players.find((p) => p.id === me)?.muted;
  return (
    <Sheet title="Trash talk" done="Close" onClose={onClose}>
      <ul className="lines chat" aria-live="polite">
        {chat.length === 0 && <li>Nothing yet. Start something.</li>}
        {chat.map((l) => {
          const from = room.players.find((p) => p.id === l.from);
          return (
            <li key={l.n} className={l.from === me ? 'mine' : ''}>
              {l.from !== me && <Avatar look={from?.avatar ?? 0} size={32} />}
              <span>{l.from !== me && <b>{from?.name ?? 'Gone'}</b>}{l.text && <span>{l.text}</span>}{l.gif && <Gif id={l.gif} gifs={room.gifs} size={110} />}</span>
            </li>
          );
        })}
        <li ref={end} aria-hidden="true" />
      </ul>
      {gifs && <GifPicker {...props} onPick={(gif) => { send({ t: 'say', text: '', gif }); setGifs(false); }} />}
      {muted ? <p>The host has muted you.</p> : (
        <form className="say" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { send({ t: 'say', text, gif: null }); setText(''); } }}>
          <button type="button" aria-expanded={gifs} onClick={() => setGifs(!gifs)}>GIF</button>
          <input aria-label="Message" placeholder="Say something" autoComplete="off" maxLength={LIMITS.line} enterKeyHint="send" value={text} onChange={(e) => setText(e.target.value)} />
          <button disabled={!text.trim()}>Send</button>
        </form>
      )}
    </Sheet>
  );
}
