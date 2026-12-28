import type { STICKERS } from '@plot-twist/shared';
import type { ReactNode } from 'react';

const INK = '#3B12B0';

/** Drawn in code, so they load instantly and belong to the game. */
export const STICKER_ART: Record<(typeof STICKERS)[number], { name: string; art: ReactNode }> = {
  laugh: { name: 'Laughing', art: <g className="s-shake"><circle cx="50" cy="50" r="40" fill="#FFD91A" stroke={INK} strokeWidth="5" /><path d="M27 42l12-7M73 42l-12-7" stroke={INK} strokeWidth="6" strokeLinecap="round" /><path d="M26 54h48q-4 28-24 28T26 54z" fill={INK} /><path d="M38 72q12-8 24 0-6 8-12 8t-12-8z" fill="#DD2C12" /><path d="M20 50q-10 14-4 20 10 2 8-16zM80 50q10 14 4 20-10 2-8-16z" fill="#0FA3C7" /></g> },
  duck: { name: 'Duck', art: <g className="s-hop"><path d="M18 62q0 24 34 24 34 0 34-30-16 6-26-2 8-6 8-18 0-20-18-20T32 34q0 10 6 18-12 6-20 10z" fill="#FFD91A" stroke={INK} strokeWidth="5" strokeLinejoin="round" /><path d="M34 32L12 38l22 6z" fill="#FF8A1F" stroke={INK} strokeWidth="4" strokeLinejoin="round" /><circle cx="46" cy="31" r="4" fill={INK} /></g> },
  snail: { name: 'Snail', art: <g className="s-crawl"><path d="M8 82h76q8-2 6-14l-4-26M74 42l-6-14M86 42l4-14" fill="none" stroke={INK} strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" /><path d="M8 82h76q8-2 6-14l-4-26" fill="none" stroke="#A8E02A" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" /><circle cx="42" cy="54" r="27" fill="#FF8A1F" stroke={INK} strokeWidth="5" /><path d="M42 54q0-8 8-6t6 14-20 8-12-22 24-16" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" /></g> },
  clown: { name: 'Clown', art: <g className="s-tilt"><circle cx="18" cy="38" r="16" fill="#DD2C12" stroke={INK} strokeWidth="4" /><circle cx="82" cy="38" r="16" fill="#DD2C12" stroke={INK} strokeWidth="4" /><circle cx="50" cy="52" r="34" fill="#fff" stroke={INK} strokeWidth="5" /><path d="M36 38v12M64 38v12" stroke={INK} strokeWidth="6" strokeLinecap="round" /><circle cx="50" cy="56" r="8" fill="#DD2C12" /><path d="M32 66q18 16 36 0" fill="none" stroke="#DD2C12" strokeWidth="7" strokeLinecap="round" /></g> },
  fire: { name: 'Fire', art: <g className="s-flicker"><path d="M50 6q4 20 20 32t14 30-34 26-34-22 12-30q2 10 8 12Q34 28 50 6z" fill="#DD2C12" stroke={INK} strokeWidth="5" strokeLinejoin="round" /><path d="M50 46q14 14 14 26t-14 16-14-12 14-30z" fill="#FFD91A" /></g> },
  bat: { name: 'Bat', art: <g className="s-swing"><path d="M44 4h12v28h8v56q0 8-14 8t-14-8V32h8z" fill="#FF8A1F" stroke={INK} strokeWidth="5" strokeLinejoin="round" /><path d="M44 6h12v26H44z" fill="#1FD1C1" stroke={INK} strokeWidth="4" /><circle cx="84" cy="70" r="10" fill="#DD2C12" stroke={INK} strokeWidth="4" /></g> },
};
