import { HEIST_ART, type Content, type QuestionPair, type Theme } from '@plot-twist/shared';
import { useState } from 'react';
import { Field, ListField, TextField } from './fields.tsx';

export interface EditorProps {
  content: Content;
  onChange(change: Partial<Content>): void;
}

const newId = () => crypto.randomUUID().slice(0, 8);
const SPLIT = /\s*\|\s*/;

export function Themes({ content, onChange }: EditorProps) {
  const { themes } = content;
  const [open, setOpen] = useState(themes[0]?.id);
  const theme = themes.find((t) => t.id === open) ?? themes[0]!;
  const set = (change: Partial<Theme>) => onChange({ themes: themes.map((t) => (t.id === theme.id ? { ...t, ...change } : t)) });
  const setHeist = (change: Partial<Theme['heist']>) => set({ heist: { ...theme.heist, ...change } });
  function add() {
    const blank: Theme = {
      id: newId(), name: 'New theme', colour: '#174BC2', heist: { ...themes[0]!.heist },
      wrongQuestion: [], aboutFriend: [], sketches: [], smuggle: [], crimes: [], evidence: [], juryQuestions: [], sentences: [],
    };
    onChange({ themes: [...themes, blank] });
    setOpen(blank.id);
  }
  return (
    <>
      <div className="chips">
        {themes.map((t) => <button key={t.id} type="button" aria-pressed={t === theme} onClick={() => setOpen(t.id)}>{t.name}</button>)}
        <button type="button" onClick={add}>Add a theme</button>
      </div>
      {/* A fresh form for each theme, so the text boxes start from its own lists. */}
      <div key={theme.id} className="panel">
        {theme === themes[0]
          ? <p>This is the main theme. Its prompts fill in wherever another theme runs short, so it has to be complete.</p>
          : <p>Leave any list short and the main theme fills it in. <button type="button" className="link" onClick={() => onChange({ themes: themes.filter((t) => t !== theme) })}>Delete this theme</button></p>}
        <div className="columns">
          <TextField label="Name" value={theme.name} onChange={(name) => set({ name })} />
          <Field label="Colour"><input type="color" value={theme.colour} onChange={(e) => set({ colour: e.target.value })} /></Field>
        </div>
        <ListField label="Wrong Question" hint="One per line: number or text | what everyone is asked | what the odd one out is asked"
          items={theme.wrongQuestion} write={(q) => `${q.kind} | ${q.ask} | ${q.odd}`}
          read={(line): QuestionPair => { const [kind, ask = '', odd = ''] = line.split(SPLIT); return { kind: kind === 'number' ? 'number' : 'text', ask, odd }; }}
          onChange={(wrongQuestion) => set({ wrongQuestion })} />
        <ListField label="Fake Friend questions" hint="Write {whose} where the name goes, as in: What is {whose} worst habit?" items={theme.aboutFriend} onChange={(aboutFriend) => set({ aboutFriend })} />
        <h3>The heist</h3>
        <div className="columns">
          <TextField label="Title" value={theme.heist.title} onChange={(title) => setHeist({ title })} />
          <TextField label="What gets stolen" value={theme.heist.thing} onChange={(thing) => setHeist({ thing })} />
          <TextField label="What a thief is called" value={theme.heist.thief} onChange={(thief) => setHeist({ thief })} />
          <Field label="Picture">
            <select value={theme.heist.art} onChange={(e) => setHeist({ art: e.target.value as Theme['heist']['art'] })}>{HEIST_ART.map((a) => <option key={a}>{a}</option>)}</select>
          </Field>
        </div>
        <TextField label="What innocent players do at night" value={theme.heist.night} onChange={(night) => setHeist({ night })} />
        <ListField label="Things to draw" hint="One per line" items={theme.sketches} onChange={(sketches) => set({ sketches })} />
        <ListField label="Things to sneak in" hint="One per line: the thing | words that prove it survived, with commas" items={theme.smuggle}
          write={(s) => `${s.thing} | ${s.spot.join(', ')}`}
          read={(line) => { const [thing = '', words = ''] = line.split(SPLIT); return { thing, spot: words.split(',').map((w) => w.trim().toLowerCase()).filter(Boolean) }; }}
          onChange={(smuggle) => set({ smuggle })} />
        <ListField label="Silly crimes" hint="One per line, for the final" items={theme.crimes} onChange={(crimes) => set({ crimes })} />
        <ListField label="Evidence" hint="Three of these must fit into each alibi. {friend} becomes another player’s name." items={theme.evidence} onChange={(evidence) => set({ evidence })} />
        <ListField label="Jury questions" hint="One per line" items={theme.juryQuestions} onChange={(juryQuestions) => set({ juryQuestions })} />
        <ListField label="Sentences" hint="What happens to the guilty finalist" items={theme.sentences} onChange={(sentences) => set({ sentences })} />
      </div>
    </>
  );
}
