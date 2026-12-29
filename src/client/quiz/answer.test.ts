import { describe, expect, it } from 'vitest';
import { checkAnswer, isClose } from './answer';

describe('checkAnswer', () => {
  it.each([
    ['das Haus', 'das Haus', 'correct'],
    ['  das Haus ', 'das Haus', 'correct'],
    ['cafe\u0301', 'caf\u00e9', 'correct'],
    ['l’eau', "l'eau", 'correct'],
    ['   ', 'das Haus', 'empty'],
    ['der Haus', 'das Haus', 'gender'],
    ['la livre', 'le livre', 'gender'],
    ['el casa', 'la casa', 'gender'],
    ['der', 'das', 'wrong'],
    ['dasHaus', 'das Haus', 'spaces'],
    ['das  Haus', 'das Haus', 'spaces'],
    ['das haus', 'das Haus', 'case'],
    ['dashaus', 'das Haus', 'spacesAndCase'],
    ['skola', 'škola', 'accents'],
    ['Skola', 'škola', 'accents'],
    ['Hund', 'das Haus', 'wrong'],
    ['die Wohnug', 'die Wohnung', 'close'],
    ['die Wonhung', 'die Wohnung', 'close'],
    ['der Wohnug', 'die Wohnung', 'close'],
    ['Haus', 'das Haus', 'close'],
    ['eau', "l'eau", 'close'],
    ['univerzta', 'univerzita', 'close'],
    ['skolla', 'škola', 'close'],
    ['die Wong', 'die Wohnung', 'wrong'],
    ['das Auto', 'das Haus', 'wrong'],
    ['der Hud', 'der Hut', 'wrong'],
    ['x'.repeat(100), 'y'.repeat(100), 'wrong'],
    [`${'x'.repeat(96)}yyyy`, 'x'.repeat(100), 'wrong'],
    [`${'x'.repeat(97)}yyy`, 'x'.repeat(100), 'close'],
  ])('%j for %j is %s', (input, expected, result) => {
    expect(checkAnswer(input, expected)).toBe(result);
  });

  it('does not call another word from the list close', () => {
    expect(checkAnswer('die Maus', 'das Haus')).toBe('close');
    expect(checkAnswer('die Maus', 'das Haus', ['der Hund', 'die Maus'])).toBe('wrong');
    expect(checkAnswer('maus', 'das Haus', ['die Maus'])).toBe('wrong');
    // Two words can share an answer, and the noun without its article is still right.
    expect(checkAnswer('Haus', 'das Haus', ['das Haus'])).toBe('close');
  });

  it('counts every specific hint as close', () => {
    const inputs = ['der Haus', 'dasHaus', 'das haus', 'dashaus', 'das Häus', 'das Hau', 'das Haus'];
    expect(inputs.map((input) => isClose(checkAnswer(input, 'das Haus')))).toEqual(inputs.map(() => true));
    expect(['', 'Hund'].map((input) => isClose(checkAnswer(input, 'das Haus')))).toEqual([false, false]);
  });
});
