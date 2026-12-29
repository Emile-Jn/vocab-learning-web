import { describe, expect, it } from 'vitest';
import { LOCALES } from '../../shared/limits';
import { browserLocale, durationFormatter, MESSAGES, translator } from '.';
import { en, type MessageKey } from './en';

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)[|}]/g)].map((match) => match[1]).sort();

describe.each(LOCALES)('messages in %s', (locale) => {
  it.each(Object.keys(en) as MessageKey[])('%s is filled in, with the same placeholders', (key) => {
    expect(MESSAGES[locale][key].trim()).not.toBe('');
    expect(placeholders(MESSAGES[locale][key])).toEqual(placeholders(en[key]));
  });
});

it('fills in values and formats numbers for the language', () => {
  expect(translator('en')('words.count', { count: 1419 })).toBe('1,419 words');
  expect(translator('de')('words.count', { count: 1419 })).toBe('1.419 Wörter');
});

it('uses the plural rules of the language', () => {
  expect(translator('en')('words.count', { count: 1 })).toBe('1 word');
  expect(translator('en')('words.count', { count: 0 })).toBe('0 words');
  expect(translator('fr')('words.count', { count: 0 })).toBe('0 mot');
});

it('shows times in minutes and hours, as precisely as makes sense', () => {
  const format = durationFormatter('en');
  const minutes = [0, 0.1, 1.4, 59.4, 59.6, 65, 599, 1994];
  expect(minutes.map((m) => format(m * 60_000))).toEqual(['0m', '1m', '1m', '59m', '1h', '1h 5m', '9h 59m', '33h']);
});

it('follows the browser, and falls back to English', () => {
  expect(browserLocale(['pt-BR', 'fr-CH', 'en'])).toBe('fr');
  expect(browserLocale(['ja'])).toBe('en');
});
