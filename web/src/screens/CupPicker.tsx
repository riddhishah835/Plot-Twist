import type { CupSize } from '@plot-twist/shared';
import { useState } from 'react';
import { CupOptions } from '../CupOptions.tsx';
import { createRoom, type CreateProblem } from '../site.ts';

const PROBLEMS: Record<CreateProblem, string> = {
  'slow-down': 'You’ve opened a lot of rooms. Wait a minute, then try again.',
  busy: 'The game is busy right now. Try again in a minute.',
  offline: 'Can’t reach the game. Check your internet and try again.',
};

export function CupPicker({ onOpen, onBack }: { onOpen(room: { code: string; token: string }): void; onBack(): void }) {
  const [cup, setCup] = useState<CupSize>(5);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  async function open() {
    setBusy(true);
    setProblem('');
    const result = await createRoom(cup);
    if (!('problem' in result)) return onOpen(result);
    setProblem(PROBLEMS[result.problem]);
    setBusy(false);
  }

  return (
    <main className="screen cup-picker">
      <div className="title-row">
        <h1>Pick your cup</h1>
        <svg className="bob" aria-hidden="true" width="104" height="104" viewBox="0 0 100 100">
          <path d="M26 22H10q0 30 22 34M74 22h16q0 30-22 34" fill="none" stroke="#3B12B0" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M26 22H10q0 30 22 34M74 22h16q0 30-22 34" fill="none" stroke="#FFD91A" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M22 10h56q0 46-20 52v14h14v14H28V76h14V62Q22 56 22 10z" fill="#FFD91A" stroke="#3B12B0" strokeWidth="4" strokeLinejoin="round" />
          <path d="M50 22l5 10 11 1-8 8 2 11-10-5-10 5 2-11-8-8 11-1z" fill="#DD2C12" />
        </svg>
      </div>
      <CupOptions value={cup} onPick={setCup} />
      <p className="push">Games come up at random. Every place earns cup points, and the top four play the final.</p>
      <p className="notice" role="alert">{problem}</p>
      <button type="button" className="button sunny" disabled={busy} onClick={open}>{busy ? 'Opening…' : 'Open the room'}</button>
      <button type="button" className="link" onClick={onBack}>Back</button>
    </main>
  );
}
