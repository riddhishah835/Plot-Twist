import { useEffect, useRef } from 'react';

/** A panel that slides up from the bottom. */
export function Sheet({ title, onClose, children }: { title: string; onClose(): void; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog ref={dialog} className="sheet" aria-label={title} onClose={onClose} onClick={(e) => e.target === dialog.current && onClose()}>
      <div>
        <h2>{title}</h2>
        {children}
        <button type="button" className="link" onClick={onClose}>Cancel</button>
      </div>
    </dialog>
  );
}
