import type { Settings } from '@plot-twist/shared';
import { useEffect, useState } from 'react';
import { ask, type StudioView, type Usage } from './api.ts';
import { NumberField } from './fields.tsx';
import type { EditorProps } from './Themes.tsx';

const LIMITS: Record<keyof Settings['attacks'], string> = {
  perGame: 'Attacks each game',
  seconds: 'Seconds a GIF stays',
  wait: 'Seconds between attacks',
  shields: 'Shields each cup',
  uploadKb: 'Largest upload in KB',
};

const PROBLEMS = { unreadable: 'That isn’t a picture or GIF.', flashes: 'That one flashes too fast, which can make people ill.', 'too-big': 'That one is too big.' };

export function Gifs({ content, onChange, onView }: EditorProps & { onView(view: StudioView): void }) {
  const { gifs, themes, settings } = content;
  const [usage, setUsage] = useState<Usage | null>(null);
  const [notice, setNotice] = useState('');
  useEffect(() => { ask<Usage>('usage').then(setUsage, () => {}); }, []);
  const set = (id: string, change: { name?: string; theme?: string }) => onChange({ gifs: gifs.map((g) => (g.id === id ? { ...g, ...change } : g)) });

  async function add(files: FileList | null) {
    const { prepareGif } = await import('../gif-tools.ts');
    for (const file of files ?? []) {
      setNotice(`Adding ${file.name}…`);
      const ready = await prepareGif(file, 1400);
      if ('problem' in ready) return setNotice(`${file.name}: ${PROBLEMS[ready.problem]}`);
      try {
        onView(await ask<StudioView>(`gif?name=${encodeURIComponent(file.name.replace(/\.\w+$/, ''))}`, ready));
      } catch {
        return setNotice(`${file.name} was refused. The library holds 200.`);
      }
    }
    setNotice('');
  }

  return (
    <>
      <div className="panel">
        <h2>GIF library</h2>
        <p>Everyone can throw these. The six stickers that come with the game are always there too.</p>
        <label className="button main file">Add GIFs or pictures<input type="file" accept="image/*" multiple className="unseen" onChange={(e) => { void add(e.target.files); }} /></label>
        <p role="status">{notice}</p>
        <ul className="library">
          {gifs.map((g) => (
            <li key={g.id}>
              <img className="gif" src={`/api/gifs/${g.id}`} alt="" width={96} height={96} loading="lazy" />
              <input aria-label="Name" value={g.name} onChange={(e) => set(g.id, { name: e.target.value })} />
              <select aria-label="Theme" value={g.theme} onChange={(e) => set(g.id, { theme: e.target.value })}>
                <option value="">Every theme</option>
                {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <button type="button" className="link" onClick={() => onChange({ gifs: gifs.filter((x) => x !== g) })}>Remove</button>
            </li>
          ))}
        </ul>
      </div>
      <div className="panel">
        <h2>Limits</h2>
        <div className="columns">
          {(Object.keys(LIMITS) as (keyof typeof LIMITS)[]).map((key) => (
            <NumberField key={key} label={LIMITS[key]} value={settings.attacks[key]} onChange={(n) => onChange({ settings: { ...settings, attacks: { ...settings.attacks, [key]: n } } })} />
          ))}
        </div>
      </div>
      {usage && (
        <div className="panel">
          <h2>Free plan today</h2>
          <meter max={1} high={0.8} value={usage.share}>{Math.round(usage.share * 100)}%</meter>
          <p>About {usage.requests.toLocaleString('en')} of {usage.limit.toLocaleString('en')} requests used, with {usage.rooms} {usage.rooms === 1 ? 'room' : 'rooms'} open. New rooms pause at 90%, and the count starts again at midnight UTC.</p>
        </div>
      )}
    </>
  );
}
