import type { ReactNode } from 'react';

export function Switch({ on, onChange, children }: { on: boolean; onChange(on: boolean): void; children: ReactNode }) {
  return (
    <button type="button" className="switch" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span>{children}</span><i aria-hidden="true" />
    </button>
  );
}
