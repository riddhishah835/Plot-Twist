const INK = '#3B12B0';
const COLOURS = [
  ['#6A35F0', '#fff'], ['#DD2C12', '#fff'], ['#FFD91A', INK], ['#0E8F6E', '#fff'],
  ['#FF8A1F', INK], ['#A8E02A', INK], ['#0FA3C7', INK], ['#7A5240', '#fff'],
] as const;

const FACES = [
  <><circle cx="14" cy="17" r="2.6" /><circle cx="26" cy="17" r="2.6" /><path d="M13 25q7 7 14 0z" /></>,
  <><path d="M11 18l5-3M29 18l-5-3" strokeWidth="2.6" /><circle cx="14" cy="19" r="2" /><circle cx="26" cy="19" r="2" /><path d="M14 27q6-4 12 0" fill="none" strokeWidth="2.6" /></>,
  <><path d="M11 18q3-4 6 0M23 18q3-4 6 0" fill="none" strokeWidth="2.6" /><path d="M13 25q7 5 14 0" fill="none" strokeWidth="2.6" /></>,
  <><circle cx="14" cy="17" r="4" fill="none" strokeWidth="2.4" /><circle cx="26" cy="17" r="4" fill="none" strokeWidth="2.4" /><ellipse cx="20" cy="27" rx="3.4" ry="4" /></>,
];

/** 32 different looks: the face shifts each time the colours repeat. */
export function Avatar({ look, size = 52 }: { look: number; size?: number }) {
  const [skin, ink] = COLOURS[look % COLOURS.length]!;
  const face = FACES[(look + Math.floor(look / COLOURS.length)) % FACES.length];
  return (
    <svg className="bob" style={{ animationDelay: `${-(look % 8) * 0.23}s` }} width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <path d="M20 1c12 0 19 7 19 19s-7 19-19 19S1 32 1 20 8 1 20 1z" fill={skin} />
      <g fill={ink} stroke={ink} strokeWidth="0" strokeLinecap="round">{face}</g>
    </svg>
  );
}
