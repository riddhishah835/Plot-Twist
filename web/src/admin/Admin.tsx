import type { Content } from '@plot-twist/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { memory } from '../memory.ts';
import { createRoom } from '../site.ts';
import { ApiError, ask, session, type StudioView } from './api.ts';
import { Gifs } from './Gifs.tsx';
import { Rules } from './Rules.tsx';
import { Themes } from './Themes.tsx';
import './admin.css';

const SIGN_IN_PROBLEMS: Record<string, string> = {
  wrong: 'That isn’t the password.',
  'slow-down': 'Too many tries. Wait a minute.',
  off: 'No admin password is set yet. In Cloudflare, open the plot-twist Worker, then Settings, then Variables and Secrets, and add a secret called ADMIN_PASSWORD with at least 12 characters.',
};

export default function Admin() {
  const [view, setView] = useState<StudioView | null>(null);
  const [starting, setStarting] = useState(session.get() !== null);
  const load = useCallback(() => ask<StudioView>('').then(setView, () => session.end()).finally(() => setStarting(false)), []);
  useEffect(() => { if (session.get()) void load(); }, [load]);
  if (starting) return <main className="admin"><p>Opening…</p></main>;
  if (!view) return <SignIn onDone={load} />;
  return <Editor first={view} onSignOut={() => { session.end(); setView(null); }} />;
}

function SignIn({ onDone }: { onDone(): void }) {
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState('');
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    try {
      session.set((await ask<{ token: string }>('sign-in', { password })).token);
      onDone();
    } catch (error) {
      setProblem(SIGN_IN_PROBLEMS[error instanceof ApiError ? error.message : ''] ?? 'Can’t reach the game right now.');
    }
  }
  return (
    <main className="admin sign-in">
      <h1>Plot Twist admin</h1>
      <form className="panel" onSubmit={submit}>
        <label className="field"><b>Password</b><input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <p className="notice" role="alert">{problem}</p>
        <button className="button main" disabled={!password}>Sign in</button>
      </form>
    </main>
  );
}

const TABS = ['Themes', 'Games and twists', 'GIFs and limits', 'Versions'] as const;
const SAVE_AFTER_MS = 800;

function Editor({ first, onSignOut }: { first: StudioView; onSignOut(): void }) {
  const [view, setView] = useState(first);
  const [content, setContent] = useState(first.draft);
  /** Goes up when the draft changes under the forms, so they start again from it. */
  const [round, setRound] = useState(0);
  const [tab, setTab] = useState<(typeof TABS)[number]>('Themes');
  const [status, setStatus] = useState('');
  const unsaved = useRef<Content | null>(null);
  const timer = useRef(0);

  function adopt(next: StudioView) {
    setView(next);
    setContent(next.draft);
    setRound((n) => n + 1);
  }

  async function attempt<T>(work: () => Promise<T>): Promise<T | null> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof ApiError && error.message === 'signed-out') onSignOut();
      else setStatus('That didn’t work. Check your internet and try again.');
      return null;
    }
  }

  /** Sends the latest edits now. True once nothing is waiting. */
  async function save(): Promise<boolean> {
    clearTimeout(timer.current);
    const sending = unsaved.current;
    if (!sending) return true;
    setStatus('Saving…');
    const next = await attempt(() => ask<StudioView>('draft', { content: sending }));
    if (!next) return false;
    if (unsaved.current === sending) unsaved.current = null;
    setView(next);
    setStatus('Draft saved');
    return unsaved.current === null;
  }

  function change(part: Partial<Content>) {
    const next = { ...(unsaved.current ?? content), ...part };
    unsaved.current = next;
    setContent(next);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(save, SAVE_AFTER_MS);
  }

  /** Saves first, so nothing typed a moment ago is missed. */
  async function act(action: string, body: object, done: string) {
    if (!(await save())) return;
    const next = await attempt(() => ask<StudioView>(action, body));
    if (next) {
      adopt(next);
      setStatus(done);
    }
  }

  async function tryDraft() {
    // Opened before waiting, or the browser would block it as a pop-up.
    const page = window.open('', '_blank');
    const room = (await save()) ? await createRoom({}, session.get()!) : { problem: 'offline' };
    if ('problem' in room) {
      page?.close();
      return setStatus('Couldn’t open a test room.');
    }
    memory.saveSeat({ ...room, name: memory.name() || 'Admin' });
    if (page) page.location.href = `/j/${room.code}`;
    setStatus(`Test room ${room.code} is open with your draft.`);
  }

  // Leaving with something unsaved asks first.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (unsaved.current) event.preventDefault(); };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, []);

  const props = { content, onChange: change };
  return (
    <main className="admin">
      <header>
        <h1>Plot Twist admin</h1>
        <button type="button" className="link" onClick={onSignOut}>Sign out</button>
      </header>
      <nav aria-label="Sections">{TABS.map((t) => <button key={t} type="button" aria-current={t === tab ? 'page' : undefined} onClick={() => setTab(t)}>{t}</button>)}</nav>
      <div key={round} className="sections">
        {tab === 'Themes' && <Themes {...props} />}
        {tab === 'Games and twists' && <Rules {...props} />}
        {tab === 'GIFs and limits' && <Gifs {...props} onView={adopt} />}
        {tab === 'Versions' && (
          <div className="panel">
            <h2>Versions</h2>
            <p>Going back publishes that version again right away, and drops the unpublished draft.</p>
            <ul className="versions">
              {[...view.versions, { version: 0, at: 0 }].map((v) => (
                <li key={v.version}>
                  <span><b>{v.version === 0 ? 'The original' : `Version ${v.version}`}</b> {v.at > 0 && new Date(v.at).toLocaleString()}</span>
                  {v.version === view.live ? <span>Live now</span>
                    : <button type="button" className="link" onClick={() => { unsaved.current = null; void act('restore', { version: v.version }, 'Done. That version is live.'); }}>Go back to this</button>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <footer>
        {view.problems.length > 0 && <details><summary>{view.problems.length} {view.problems.length === 1 ? 'thing' : 'things'} to fix before publishing</summary><ul>{view.problems.slice(0, 20).map((p) => <li key={p}>{p}</li>)}</ul></details>}
        <p role="status">{status || (view.changed ? 'Players don’t have these changes yet.' : 'Players have everything here.')}</p>
        <button type="button" className="button plain" disabled={view.problems.length > 0} onClick={tryDraft}>Try the draft</button>
        <button type="button" className="button main" disabled={view.problems.length > 0 || (!view.changed && !unsaved.current)} onClick={() => act('publish', {}, 'Published. New cups use it.')}>Publish</button>
      </footer>
    </main>
  );
}
