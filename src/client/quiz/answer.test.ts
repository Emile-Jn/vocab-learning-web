import { describe, expect, it } from 'vitest';
import { checkAnswer } from './answer';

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
    ['der Maus', 'das Haus', 'wrong'],
    ['der', 'das', 'wrong'],
    ['dasHaus', 'das Haus', 'spaces'],
    ['das  Haus', 'das Haus', 'spaces'],
    ['das haus', 'das Haus', 'case'],
    ['dashaus', 'das Haus', 'spacesAndCase'],
    ['skola', 'škola', 'accents'],
    ['Skola', 'škola', 'accents'],
    ['Hund', 'das Haus', 'wrong'],
  ])('%j for %j is %s', (input, expected, result) => {
    expect(checkAnswer(input, expected)).toBe(result);
  });
});
