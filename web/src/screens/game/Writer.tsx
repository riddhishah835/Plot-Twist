import { onlyEmojis, type Progress } from '@plot-twist/shared';
import { useId, useState } from 'react';
import { useTimeUp, waitingLine, type Stage } from './parts.tsx';

interface Props {
  stage: Stage;
  label: string;
  max: number;
  mine: string | null;
  progress: Progress;
  kind?: 'number' | 'text';
  long?: boolean;
}

/** One written answer: type it, lock it in, change it while there is time. */
export function Writer({ stage, label, max, mine, progress, kind = 'text', long = false }: Props) {
  const [draft, setDraft] = useState(mine ?? '');
  const [editing, setEditing] = useState(mine === null);
  const id = useId();
  const emojis = stage.game.twists.some((t) => t.effects.includes('emojis'));
  const ready = emojis ? onlyEmojis(draft) !== '' : draft.trim() !== '';

  function lockIn() {
    if (!ready) return;
    stage.play({ t: 'answer', text: draft });
    setEditing(false);
  }
  useTimeUp(stage, () => { if (editing || mine === null) lockIn(); });

  // The room's copy is the one that counts, so a send that got lost leaves the box open.
  if (!editing && mine !== null) {
    return (
      <div className="locked">
        <p>Locked in</p>
        <strong className={long ? 'long' : ''}>{mine}</strong>
        <p role="status">{waitingLine(progress)}</p>
        <button type="button" className="link" onClick={() => setEditing(true)}>Change it</button>
      </div>
    );
  }
  const field = {
    id, value: draft, autoComplete: 'off', placeholder: emojis ? 'Emojis only' : '',
    onChange: (e: { target: { value: string } }) => setDraft(kind === 'number' ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value.slice(0, max)),
  };
  return (
    <form className="writer" onSubmit={(e) => { e.preventDefault(); lockIn(); }}>
      <label htmlFor={id}>{label}</label>
      {long
        ? <textarea {...field} rows={4} />
        : <input {...field} inputMode={kind === 'number' ? 'numeric' : 'text'} enterKeyHint="done" />}
      {emojis && draft !== '' && !ready && <p role="status">Only emojis count. That’s the rule now.</p>}
      <button className="button go" disabled={!ready}>Lock it in</button>
    </form>
  );
}
