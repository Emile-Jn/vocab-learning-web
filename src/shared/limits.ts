import type { InterfaceLocale, Settings, Theme } from './types.ts';

/** Request header naming the account that the client's local data belongs to. */
export const USER_HEADER = 'X-User-Id';

/** Most items of each kind in one sync upload. */
export const MAX_ITEMS_PER_PUSH = 500;
export const MAX_ID_LENGTH = 100;
export const MAX_LANGUAGE_NAME_LENGTH = 50;
export const MAX_WORD_LENGTH = 500;

export const LOCALES: readonly InterfaceLocale[] = ['en', 'fr', 'de', 'it', 'es'];

/** In the order the settings page shows them. Their looks are in `client/themes.css`. */
export const THEMES: readonly Theme[] = [
  'obsidian',
  'dictionary',
  'station',
  'chalkboard',
  'sorbet',
  'terminal',
  'riso',
  'velvet',
  'clear',
];

export const DEFAULT_SETTINGS: Settings = {
  soundOn: true,
  wordSpacing: 3,
  listSize: 20,
  hintSeconds: 4,
  planningHorizon: 7,
  targetRetention: 0.9,
  locale: null,
  theme: 'obsidian',
};

export const SETTING_RANGES = {
  wordSpacing: { min: 1, max: 5, step: 1 },
  listSize: { min: 5, max: 50, step: 5 },
  hintSeconds: { min: 1, max: 10, step: 1 },
  planningHorizon: { min: 1, max: 30, step: 1 },
  targetRetention: { min: 0.7, max: 0.95, step: 0.05 },
} as const;

export type NumericSetting = keyof typeof SETTING_RANGES;

/** Letters (any script), digits, spaces and a little punctuation; must start with a letter. */
const LANGUAGE_NAME = /^\p{L}[\p{L}\p{M}\p{N} _'’().-]*$/u;

export function cleanText(text: string): string {
  return text.normalize('NFC').trim();
}

export function isValidLanguageName(name: string): boolean {
  return name.length <= MAX_LANGUAGE_NAME_LENGTH && LANGUAGE_NAME.test(name);
}

export function languageIdFromName(name: string): string {
  return cleanText(name).toLowerCase();
}

/** Turns unknown data (old versions, other devices) into valid settings. */
export function normaliseSettings(input: unknown): Settings {
  const source = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  const settings: Settings = { ...DEFAULT_SETTINGS };
  if (typeof source.soundOn === 'boolean') settings.soundOn = source.soundOn;
  for (const key of Object.keys(SETTING_RANGES) as NumericSetting[]) {
    const value = source[key];
    const { min, max } = SETTING_RANGES[key];
    if (typeof value === 'number' && Number.isFinite(value)) settings[key] = Math.min(max, Math.max(min, value));
  }
  if (LOCALES.includes(source.locale as InterfaceLocale)) settings.locale = source.locale as InterfaceLocale;
  if (THEMES.includes(source.theme as Theme)) settings.theme = source.theme as Theme;
  return settings;
}
