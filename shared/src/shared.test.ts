import { describe, expect, it } from 'vitest';
import { cleanName, decodeDrawing, encodeStroke, GRID, isDrawing, parseClientMessage, parseRoomCode, ROOM_WORDS, uniqueName } from './index.ts';

describe('room words', () => {
  it('has plenty of distinct five-letter words', () => {
    expect(ROOM_WORDS.length).toBeGreaterThan(200);
    expect(new Set(ROOM_WORDS).size).toBe(ROOM_WORDS.length);
    for (const word of ROOM_WORDS) expect(word).toMatch(/^[A-Z]{5}$/);
  });

  it('has no two words one letter apart, so a typo cannot reach another room', () => {
    const close: string[] = [];
    ROOM_WORDS.forEach((a, i) => {
      for (const b of ROOM_WORDS.slice(i + 1)) {
        if ([...a].filter((letter, at) => letter !== b[at]).length < 2) close.push(`${a}/${b}`);
      }
    });
    expect(close).toEqual([]);
  });
});

describe('parseRoomCode', () => {
  it.each([
    ['mango', 'MANGO'],
    ['  Man go ', 'MANGO'],
    ['https://example.com/j/MANGO', 'MANGO'],
    ['https://example.com/j/mango?x=1', 'MANGO'],
    ['MANG', null],
    ['MANG0', null],
    ['https://example.com/other', null],
    ['', null],
  ])('%s', (input, expected) => expect(parseRoomCode(input)).toBe(expected));
});

describe('names', () => {
  it('tidies spaces and hidden characters', () => {
    expect(cleanName('  Zoya \u202E  K\n')).toBe('Zoya K');
    expect(cleanName('A'.repeat(40))).toBe('A'.repeat(14));
    expect(cleanName('आरिणी')).toBe('आरिणी');
    expect(cleanName('🦆')).toBe('🦆');
  });
  it('refuses names with nothing to read', () => {
    for (const bad of ['', '   ', '\u200B', '...']) expect(cleanName(bad)).toBeNull();
  });
  it('numbers repeats, ignoring capitals', () => {
    expect(uniqueName('Zoya', ['Kabir'])).toBe('Zoya');
    expect(uniqueName('zoya', ['Zoya', 'Zoya 2'])).toBe('zoya 3');
    expect(uniqueName('A'.repeat(14), ['A'.repeat(14)])).toHaveLength(14);
  });
});

describe('parseClientMessage', () => {
  it('accepts real messages and drops the rest', () => {
    expect(parseClientMessage('{"t":"options","options":{"cup":"long","teams":true,"mix":["fake","nope"],"extra":1}}'))
      .toEqual({ t: 'options', options: { cup: 'long', teams: true, mix: ['fake'] } });
    expect(parseClientMessage('{"t":"say","text":"hi","gif":5}')).toEqual({ t: 'say', text: 'hi', gif: null });
    for (const bad of ['', 'nope', 'null', '[]', '{"t":"attack","to":"a"}', '{"t":"lock"}', '{"t":"x"}', 'x'.repeat(5000), 5]) {
      expect(parseClientMessage(bad)).toBeNull();
    }
  });
});

describe('drawings', () => {
  const line = encodeStroke({ ink: 2, brush: 1, points: [[0, 0], [50, 12], [GRID, GRID]] });
  it('survive being sent', () => {
    expect(decodeDrawing(`${line} ${line}`)).toHaveLength(2);
    expect(decodeDrawing(line)).toEqual([{ ink: 2, brush: 1, points: [[0, 0], [50, 12], [GRID, GRID]] }]);
    expect(isDrawing(line)).toBe(true);
  });
  it('refuses anything else', () => {
    for (const bad of ['', '<svg onload=x>', 'hello', `${line} `, line.repeat(1000)]) expect(isDrawing(bad)).toBe(false);
  });
});
