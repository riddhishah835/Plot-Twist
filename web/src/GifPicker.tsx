import { STICKERS, type RoomGif } from '@plot-twist/shared';
import { useEffect, useMemo, useState } from 'react';
import { Gif, gifName } from './Gif.tsx';
import type { GifProblem } from './gif-tools.ts';
import type { RoomProps } from './screens/Lobby.tsx';
import { stash, type Stashed } from './stash.ts';

const PROBLEMS: Record<GifProblem | 'refused', string> = {
  unreadable: 'That file isn’t a picture or GIF this phone can open.',
  flashes: 'That one flashes too fast, which can make people ill. Pick another.',
  'too-big': 'That one is too big. Pick a shorter or smaller one.',
  refused: 'The room didn’t take it. It may be full of GIFs already.',
};

/** GIFs from the player's own stash that are already in this room, so each is sent only once. */
const sent = new Map<string, string>();

function StashGif({ item }: { item: Stashed }) {
  const url = useMemo(() => URL.createObjectURL(new Blob([item.data], { type: 'image/gif' })), [item]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return <img className="gif" src={url} alt="Your GIF" width={72} height={72} />;
}

interface Props extends Pick<RoomProps, 'room' | 'me' | 'send' | 'upload'> {
  picked?: string | null;
  onPick(id: string): void;
}

export function GifPicker({ room, me, send, upload, picked, onPick }: Props) {
  const [mine, setMine] = useState<Stashed[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [tidying, setTidying] = useState(false);
  const refresh = () => stash.all().then(setMine);
  useEffect(() => { void refresh(); }, []);

  async function share(data: ArrayBuffer): Promise<string | null> {
    const id = await upload(data);
    if (!id) setProblem(PROBLEMS.refused);
    return id;
  }

  async function pickOwn(item: Stashed) {
    if (tidying) return stash.remove(item.id).then(refresh);
    const key = `${room.uploadTo} ${item.id}`;
    const before = sent.get(key);
    if (before && room.gifs.some((g) => g.id === before)) return onPick(before);
    setBusy(true);
    const id = await share(item.data);
    setBusy(false);
    if (!id) return;
    sent.set(key, id);
    onPick(id);
  }

  async function add(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setProblem('');
    const { prepareGif } = await import('./gif-tools.ts');
    const ready = await prepareGif(file, room.uploadKb);
    if ('problem' in ready) setProblem(PROBLEMS[ready.problem]);
    else {
      await stash.add(ready);
      await refresh();
      const id = await share(ready);
      if (id) onPick(id);
    }
    setBusy(false);
  }

  const mayRemove = (gif: RoomGif) => gif.by !== null && (gif.by === me || room.hostId === me);
  const removable = mine.length > 0 || room.gifs.some(mayRemove);
  return (
    <div className="gif-picker">
      <div className="shelf-head">
        <h3>Everyone’s</h3>
        {removable && <button type="button" className="link" onClick={() => setTidying(!tidying)}>{tidying ? 'Done' : 'Remove some'}</button>}
      </div>
      <ul className="shelf">
        {[...STICKERS, ...room.gifs.map((g) => g.id)].map((id) => {
          const gif = room.gifs.find((g) => g.id === id);
          const removing = tidying && gif !== undefined && mayRemove(gif);
          return (
            <li key={id}>
              <button type="button" aria-pressed={picked === id} disabled={tidying && !removing} aria-label={`${removing ? 'Remove ' : ''}${gifName(id, room.gifs)}`}
                onClick={() => (removing ? send({ t: 'remove-gif', id }) : onPick(id))}>
                <Gif id={id} gifs={room.gifs} size={72} force />{removing && <b className="bin">×</b>}
              </button>
            </li>
          );
        })}
      </ul>
      <h3>Your stash</h3>
      <ul className="shelf">
        <li>
          <label className="add-gif">
            {busy ? 'Adding…' : 'Add a GIF'}
            <input type="file" accept="image/*" className="unseen" disabled={busy} onChange={(e) => { void add(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
        </li>
        {mine.map((item) => (
          <li key={item.id}>
            <button type="button" disabled={busy} onClick={() => void pickOwn(item)} aria-label={tidying ? 'Remove your GIF' : 'Your GIF'}>
              <StashGif item={item} />{tidying && <b className="bin">×</b>}
            </button>
          </li>
        ))}
      </ul>
      <p className="notice" role="alert">{problem}</p>
      <p className="hint">Only this room sees what you add, and it’s gone when the room closes. Your stash stays on this phone.</p>
    </div>
  );
}
