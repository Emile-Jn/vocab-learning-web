import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, isValidLanguageName, languageIdFromName, normaliseSettings } from './limits';

describe('language names', () => {
  it.each(['Deutsch', 'Français', '中文', 'العربية', 'Bahasa Indonesia', 'Old_Name2', 'हिन्दी'])('allows %s', (name) => {
    expect(isValidLanguageName(name)).toBe(true);
  });

  it.each(['', '2nd', ' x', '<b>', 'a'.repeat(51), 'a\nb'])('refuses %j', (name) => {
    expect(isValidLanguageName(name)).toBe(false);
  });

  it('gives the same ID to different ways of typing a name', () => {
    expect(languageIdFromName(' FRANÇAIS ')).toBe(languageIdFromName('franc\u0327ais'));
  });
});

describe('normaliseSettings', () => {
  it('falls back to the defaults', () => {
    expect(normaliseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(normaliseSettings({ listSize: 'many', locale: 'xx', soundOn: 1 })).toEqual(DEFAULT_SETTINGS);
  });

  it('limits values to their range and drops unknown ones', () => {
    expect(normaliseSettings({ listSize: 999, wordSpacing: -1, extra: true, locale: 'fr' })).toEqual({
      ...DEFAULT_SETTINGS,
      listSize: 50,
      wordSpacing: 1,
      locale: 'fr',
    });
  });
});
