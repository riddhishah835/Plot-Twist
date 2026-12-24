import { clip, tidy } from './text.ts';

export const MAX_NAME_LENGTH = 14;

/** Tidies a typed name. Returns null when nothing visible is left. */
export function cleanName(input: string): string | null {
  const name = tidy(input, MAX_NAME_LENGTH);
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
