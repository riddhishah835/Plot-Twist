/**
 * Drawings travel as short text: strokes joined by a space, each one a colour,
 * a brush and then a pair of letters for every point. A drawing is a few
 * hundred bytes, so it needs no file storage.
 */
export const INKS = ['#3B12B0', '#DD2C12', '#0E8F6E', '#FF8A1F', '#0FA3C7', '#7A5240'] as const;
export const BRUSHES = [1.4, 4] as const;
export const MAX_DRAWING = 3_000;
/** Points run from 0 to this, across and down. */
export const GRID = 87;

export interface Stroke {
  ink: number;
  brush: number;
  points: [number, number][];
}

// Printable letters that JSON leaves alone, so nothing grows on the way.
const LETTERS = Array.from({ length: 126 - 35 }, (_, i) => String.fromCharCode(35 + i)).filter((c) => c !== '\\').join('').slice(0, GRID + 1);

export const encodeStroke = ({ ink, brush, points }: Stroke): string => `${ink}${brush}${points.map(([x, y]) => LETTERS[x]! + LETTERS[y]!).join('')}`;

export function decodeDrawing(text: string): Stroke[] {
  return text.split(' ').filter(Boolean).map((part) => ({
    ink: Number(part[0]),
    brush: Number(part[1]),
    points: Array.from({ length: (part.length - 2) / 2 }, (_, i) => [LETTERS.indexOf(part[2 + i * 2]!), LETTERS.indexOf(part[3 + i * 2]!)]),
  }));
}

export function isDrawing(text: string): boolean {
  return text.length <= MAX_DRAWING && text !== '' && text.split(' ').every((part) =>
    part.length >= 4 && part.length % 2 === 0 && INKS[Number(part[0])] !== undefined && BRUSHES[Number(part[1])] !== undefined
    && [...part.slice(2)].every((c) => LETTERS.includes(c)));
}
