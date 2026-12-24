import { CUP_SIZES, type CupSize } from '@plot-twist/shared';
import { CUPS } from './cups.ts';

export function CupOptions({ value, onPick }: { value: CupSize; onPick(cup: CupSize): void }) {
  return (
    <div className="cups">
      {CUP_SIZES.map((cup) => (
        <button key={cup} type="button" className="cup" aria-pressed={cup === value} onClick={() => onPick(cup)}>
          <span className="cup-number">{cup}</span>
          <span><b>{CUPS[cup].title}</b><br />{CUPS[cup].detail}</span>
        </button>
      ))}
    </div>
  );
}
