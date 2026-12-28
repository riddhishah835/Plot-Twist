import { CUP_LENGTHS, EFFECTS, PARTY_GAMES, PARTY_IDS, TIMED, type EffectId, type Settings, type TimedMoment, type TwistCard } from '@plot-twist/shared';
import { CUPS } from '../CupOptions.tsx';
import { Switch } from '../Switch.tsx';
import { NumberField, TextField } from './fields.tsx';
import type { EditorProps } from './Themes.tsx';

export function Rules({ content, onChange }: EditorProps) {
  const { twists, settings } = content;
  const set = (change: Partial<Settings>) => onChange({ settings: { ...settings, ...change } });
  const setTwist = (id: string, change: Partial<TwistCard>) => onChange({ twists: twists.map((t) => (t.id === id ? { ...t, ...change } : t)) });
  const toggle = (t: TwistCard, e: EffectId) => setTwist(t.id, { effects: t.effects.includes(e) ? t.effects.filter((x) => x !== e) : [...t.effects, e] });
  const addTwist = () => onChange({ twists: [...twists, { id: crypto.randomUUID().slice(0, 8), title: 'New twist', detail: '', effects: [], on: true }] });
  return (
    <>
      <div className="panel">
        <h2>Games</h2>
        {PARTY_IDS.map((id) => (
          <Switch key={id} on={settings.games[id]} onChange={(on) => set({ games: { ...settings.games, [id]: on } })}>
            <b>{PARTY_GAMES[id].title}</b><br />{PARTY_GAMES[id].line} Needs {PARTY_GAMES[id].min} players.
          </Switch>
        ))}
        <p>Worst Alibi is always the final.</p>
        <div className="columns">
          {CUP_LENGTHS.map((c) => <NumberField key={c} label={`${CUPS[c].title}: games`} value={settings.cups[c]} onChange={(n) => set({ cups: { ...settings.cups, [c]: n } })} />)}
          <NumberField label="Players in the final" value={settings.finalists} onChange={(finalists) => set({ finalists })} />
          <NumberField label="Cake: nights" value={settings.heist.nights} onChange={(nights) => set({ heist: { ...settings.heist, nights } })} />
          <NumberField label="Cake: players per thief" value={settings.heist.playersPerThief} onChange={(playersPerThief) => set({ heist: { ...settings.heist, playersPerThief } })} />
        </div>
      </div>
      <div className="panel">
        <h2>Twists</h2>
        {twists.map((t) => (
          <details key={t.id} className="twist-editor">
            <summary>{t.title || 'Unnamed'}{!t.on && ' (off)'}</summary>
            <Switch on={t.on} onChange={(on) => setTwist(t.id, { on })}><b>In the game</b></Switch>
            <div className="columns">
              <TextField label="Name" value={t.title} onChange={(title) => setTwist(t.id, { title })} />
              <TextField label="What it says" value={t.detail} onChange={(detail) => setTwist(t.id, { detail })} />
            </div>
            <fieldset className="chips">
              <legend>What it does. Pick one or more</legend>
              {(Object.keys(EFFECTS) as EffectId[]).map((e) => <button key={e} type="button" aria-pressed={t.effects.includes(e)} onClick={() => toggle(t, e)}>{EFFECTS[e]}</button>)}
            </fieldset>
            <button type="button" className="link" onClick={() => onChange({ twists: twists.filter((x) => x !== t) })}>Delete this twist</button>
          </details>
        ))}
        <button type="button" className="button main" onClick={addTwist}>Make a new twist</button>
      </div>
      <details className="panel">
        <summary>How many seconds everything takes</summary>
        <div className="columns">
          {(Object.keys(TIMED) as TimedMoment[]).map((at) => <NumberField key={at} label={TIMED[at]} value={settings.seconds[at]} onChange={(n) => set({ seconds: { ...settings.seconds, [at]: n } })} />)}
        </div>
      </details>
    </>
  );
}
