import { BRUSHES, decodeDrawing, encodeStroke, GRID, INKS, MAX_DRAWING, type Stroke } from '@plot-twist/shared';
import { useRef, useState } from 'react';

/** Rounds the corners between points, so finger drawings look smooth. */
function pathOf(points: Stroke['points']): string {
  const [first, ...rest] = points;
  if (!first) return '';
  if (rest.length === 0) return `M${first[0]} ${first[1]}h.01`;
  const middles = rest.map(([x, y], i) => {
    const next = rest[i + 1];
    return next ? `Q${x} ${y} ${(x + next[0]) / 2} ${(y + next[1]) / 2}` : `L${x} ${y}`;
  });
  return `M${first[0]} ${first[1]}${middles.join('')}`;
}

function Strokes({ strokes }: { strokes: Stroke[] }) {
  return strokes.map((s, i) => (
    <path key={i} d={pathOf(s.points)} fill="none" stroke={INKS[s.ink]} strokeWidth={BRUSHES[s.brush]} strokeLinecap="round" strokeLinejoin="round" />
  ));
}

const BOX = `-2 -2 ${GRID + 4} ${GRID + 4}`;

export function Drawing({ text, label }: { text: string; label: string }) {
  return <svg className="paper-sheet" viewBox={BOX} role="img" aria-label={label}><Strokes strokes={decodeDrawing(text)} /></svg>;
}

export function DrawingPad({ onChange }: { onChange(text: string): void }) {
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [ink, setInk] = useState(0);
  const [brush, setBrush] = useState(0);
  const drawing = useRef<Stroke | null>(null);
  const sheet = useRef<SVGSVGElement>(null);
  const encoded = strokes.map(encodeStroke).join(' ');
  const full = encoded.length > MAX_DRAWING - 80;

  function update(next: Stroke[]) {
    setStrokes(next);
    onChange(next.map(encodeStroke).join(' '));
  }
  function pointAt(event: React.PointerEvent): [number, number] {
    const box = sheet.current!.getBoundingClientRect();
    const place = (at: number, size: number) => Math.max(0, Math.min(GRID, Math.round((at / size) * (GRID + 4) - 2)));
    return [place(event.clientX - box.left, box.width), place(event.clientY - box.top, box.height)];
  }
  function start(event: React.PointerEvent) {
    if (full || drawing.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = { ink, brush, points: [pointAt(event)] };
    update([...strokes, drawing.current]);
  }
  function move(event: React.PointerEvent) {
    const stroke = drawing.current;
    if (!stroke || full) return;
    const point = pointAt(event);
    const last = stroke.points.at(-1)!;
    // Points closer than this add size without adding detail.
    if (Math.hypot(point[0] - last[0], point[1] - last[1]) < 1.5) return;
    drawing.current = { ...stroke, points: [...stroke.points, point] };
    update([...strokes.slice(0, -1), drawing.current]);
  }
  const stop = () => { drawing.current = null; };

  return (
    <div className="pad">
      <svg ref={sheet} className="paper-sheet" viewBox={BOX} role="img" aria-label="Your drawing"
        onPointerDown={start} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop}>
        <Strokes strokes={strokes} />
      </svg>
      <div className="tools">
        {INKS.map((colour, i) => <button key={colour} type="button" className="ink" style={{ background: colour }} aria-pressed={ink === i} aria-label={`Colour ${i + 1}`} onClick={() => setInk(i)} />)}
        <button type="button" className="tool" aria-pressed={brush === 1} onClick={() => setBrush(1 - brush)}>Thick</button>
        <button type="button" className="tool" disabled={strokes.length === 0} onClick={() => update(strokes.slice(0, -1))}>Undo</button>
      </div>
      {full && <p role="status">Out of ink. Undo something to draw more.</p>}
    </div>
  );
}
