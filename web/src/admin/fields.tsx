import { useState, type ReactNode } from 'react';

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="field"><b>{label}</b>{hint && <span>{hint}</span>}{children}</label>;
}

export function TextField({ label, hint, value, onChange }: { label: string; hint?: string; value: string; onChange(value: string): void }) {
  return <Field label={label} hint={hint}><input value={value} onChange={(e) => onChange(e.target.value)} /></Field>;
}

export function NumberField({ label, value, onChange }: { label: string; value: number; onChange(value: number): void }) {
  // An emptied box becomes 0, which the problems list explains.
  return <Field label={label}><input type="number" inputMode="numeric" value={value || ''} onChange={(e) => onChange(Math.round(Number(e.target.value)))} /></Field>;
}

interface ListProps<T> {
  label: string;
  hint: string;
  items: T[];
  /** How one item looks on its line, and back. */
  write?(item: T): string;
  read?(line: string): T;
  onChange(items: T[]): void;
}

/** A list edited as plain text, one item per line, so whole lists can be pasted in. */
export function ListField<T = string>({ label, hint, items, write = String, read = (line) => line as T, onChange }: ListProps<T>) {
  const [text, setText] = useState(() => items.map(write).join('\n'));
  return (
    <Field label={`${label} (${items.length})`} hint={hint}>
      <textarea rows={Math.min(12, Math.max(4, items.length + 1))} value={text} onChange={(e) => {
        setText(e.target.value);
        onChange(e.target.value.split('\n').map((l) => l.trim()).filter(Boolean).map(read));
      }} />
    </Field>
  );
}
