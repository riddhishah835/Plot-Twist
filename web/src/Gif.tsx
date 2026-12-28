import { STICKERS, type RoomGif } from '@plot-twist/shared';
import { memory } from './memory.ts';
import { SITE } from './site.ts';
import { STICKER_ART } from './stickers.tsx';

const isSticker = (id: string): id is (typeof STICKERS)[number] => (STICKERS as readonly string[]).includes(id);

export function gifName(id: string, gifs: RoomGif[]): string {
  return isSticker(id) ? STICKER_ART[id].name : (gifs.find((g) => g.id === id)?.name ?? 'GIF');
}

/** A sticker or a GIF by id. Players who turned GIFs off get its name instead. */
export function Gif({ id, gifs, size, force = false }: { id: string; gifs: RoomGif[]; size: number; force?: boolean }) {
  const name = gifName(id, gifs);
  if (memory.gifsOff() && !force) return <span className="gif-off">{name}</span>;
  if (isSticker(id)) return <svg className="sticker" width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={name}>{STICKER_ART[id].art}</svg>;
  const gif = gifs.find((g) => g.id === id);
  return gif ? <img className="gif" src={SITE + gif.url} alt={name} width={size} height={size} /> : null;
}
