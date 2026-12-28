import { cleanName, MAX_NAME_LENGTH, parseRoomCode } from '@plot-twist/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { memory } from '../memory.ts';
import { inApp, newerApp } from '../site.ts';
import { Scanner } from './Scanner.tsx';

interface Props {
  code: string;
  busy: boolean;
  /** Still trying, but the internet seems to be down. */
  stuck: boolean;
  notice: string;
  onCode(code: string): void;
  onNotice(text: string): void;
  onJoin(code: string, name: string): void;
  onHost(): void;
  onCancel(): void;
}

export function Home({ code, busy, stuck, notice, onCode, onNotice, onJoin, onHost, onCancel }: Props) {
  const [name, setName] = useState(memory.name);
  const [scanning, setScanning] = useState(false);
  const [app, setApp] = useState<string | null>(null);
  useEffect(() => { newerApp().then(setApp, () => {}); }, []);

  function readyName(): string | null {
    const ready = cleanName(name);
    if (!ready) {
      onNotice('Type your name first.');
      document.getElementById('name')?.focus();
      return null;
    }
    memory.saveName(ready);
    return ready;
  }

  function join(event: FormEvent) {
    event.preventDefault();
    const ready = readyName();
    if (!ready) return;
    const target = parseRoomCode(code);
    if (target) return onJoin(target, ready);
    onNotice('A room code is five letters, like MANGO.');
    document.getElementById('code')?.focus();
  }

  return (
    <main className="screen home">
      <h1 className="logo"><span>Plot</span> <span className="flip">Twist</span></h1>
      <p className="tagline">Quick games, one cup. Whoever comes last changes the rules for everyone.</p>
      <form onSubmit={join} noValidate>
        <label htmlFor="name">Your name</label>
        <input id="name" value={name} maxLength={MAX_NAME_LENGTH * 4} autoComplete="nickname" enterKeyHint="next" onChange={(e) => setName(e.target.value)} />
        <label htmlFor="code">Room code</label>
        <input id="code" className="code-input" value={code} autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go"
          onChange={(e) => onCode(parseRoomCode(e.target.value) ?? e.target.value.replace(/[^a-z]/gi, '').slice(0, 5).toUpperCase())} />
        <p className="notice" role="alert">{stuck ? 'Can’t reach the game. Still trying.' : notice}</p>
        {busy
          ? <button type="button" className="button main" onClick={onCancel}>Joining… tap to cancel</button>
          : <button className="button main">Join room</button>}
        <button type="button" className="button sunny" disabled={busy} onClick={() => setScanning(true)}>Scan a QR code</button>
        <button type="button" className="link" disabled={busy} onClick={() => readyName() && onHost()}>Host a new room</button>
        {app && <a className="link center" href={app} target="_blank" rel="noreferrer">{inApp ? 'Update available. Get it' : 'Get the Android app'}</a>}
      </form>
      {scanning && (
        <Scanner
          onClose={() => setScanning(false)}
          onFound={(found) => {
            setScanning(false);
            onCode(found);
            const ready = readyName();
            if (ready) onJoin(found, ready);
          }}
        />
      )}
    </main>
  );
}
