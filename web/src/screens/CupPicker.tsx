import type { CupOptions } from '@plot-twist/shared';
import { useEffect, useState } from 'react';
import { CupChoices } from '../CupOptions.tsx';
import { createRoom, fetchMenu, USUAL_MENU, type CreateProblem, type NewRoom } from '../site.ts';
import { Trophy } from './game/parts.tsx';

export const PROBLEMS: Record<CreateProblem, string> = {
  'slow-down': 'You’ve opened a lot of rooms. Wait a minute, then try again.',
  busy: 'The game is busy right now. Try again later.',
  offline: 'Can’t reach the game. Check your internet and try again.',
};

export function CupPicker({ onOpen, onBack }: { onOpen(room: NewRoom): void; onBack(): void }) {
  const [menu, setMenu] = useState(USUAL_MENU);
  const [options, setOptions] = useState<CupOptions>({ cup: 'medium', theme: '', teams: false, mix: USUAL_MENU.games });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  useEffect(() => { fetchMenu().then(setMenu, () => {}); }, []);

  async function open() {
    setBusy(true);
    setProblem('');
    const result = await createRoom(options);
    if (!('problem' in result)) return onOpen(result);
    setProblem(PROBLEMS[result.problem]);
    setBusy(false);
  }

  return (
    <main className="screen cup-picker">
      <div className="title-row"><h1>Pick your cup</h1><div className="bob"><Trophy size={96} /></div></div>
      <CupChoices menu={menu} value={options} onChange={(change) => setOptions({ ...options, ...change })} />
      <p className="push">Games come up at random. Every place earns cup points, and the best players meet in the final.</p>
      <p className="notice" role="alert">{problem}</p>
      <button type="button" className="button sunny" disabled={busy} onClick={open}>{busy ? 'Opening…' : 'Open the room'}</button>
      <button type="button" className="link" onClick={onBack}>Back</button>
    </main>
  );
}
