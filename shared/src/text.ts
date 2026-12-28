const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });

export function clip(text: string, max: number): string {
  return [...graphemes.segment(text)].slice(0, max).map((part) => part.segment).join('');
}

/** One tidy line. Control characters and direction overrides can break other players' screens. */
export function tidy(input: string, max: number): string {
  const text = input
    .slice(0, 2_000)
    .normalize('NFC')
    .replace(/[\p{Cc}\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return clip(text, max).trim();
}

export const LIMITS = { answer: 40, alibi: 220, juryAnswer: 100, line: 120, sketch: 60 } as const;

const EMOJI = /[0-9#*]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*)*/gu;

/** What is left after everything that isn't an emoji is taken out. */
export function onlyEmojis(text: string): string {
  return (text.match(EMOJI) ?? []).join('');
}
