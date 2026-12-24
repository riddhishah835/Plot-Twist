export const MAX_NAME_LENGTH = 14;

const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });

function clip(text: string, max: number): string {
  return [...graphemes.segment(text)].slice(0, max).map((part) => part.segment).join('');
}

/** Tidies a typed name. Returns null when nothing visible is left. */
export function cleanName(input: string): string | null {
  const text = input
    .normalize('NFC')
    // Control characters and direction overrides can break other players' screens.
    .replace(/[\p{Cc}\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const name = clip(text, MAX_NAME_LENGTH).trim();
  // Some emoji are several code points long, so also cap the raw size.
  if (!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(name) || name.length > 80) return null;
  return name;
}

/** "Zoya" becomes "Zoya 2" when a Zoya is already in the room. */
export function uniqueName(name: string, taken: readonly string[]): string {
  const used = new Set(taken.map((other) => other.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`;
    const candidate = clip(name, MAX_NAME_LENGTH - suffix.length).trim() + suffix;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}
