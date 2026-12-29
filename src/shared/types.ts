/** Data shapes shared by the client, the Worker and the scripts. Times are Unix milliseconds. */

export interface Language {
  /** Lower-cased name, so the same language added on two devices is one language. */
  id: string;
  name: string;
  hidden: boolean;
  updatedAt: number;
}

export interface Word {
  id: string;
  languageId: string;
  /** The side shown in the quiz. */
  wordA: string;
  /** The side the user types. */
  wordB: string;
  createdAt: number;
  updatedAt: number;
  deleted: boolean;
}

/** One outcome per word per quiz. Never edited once written. */
export interface Review {
  id: string;
  wordId: string;
  languageId: string;
  reviewedAt: number;
  correct: boolean;
  /** True if the answer was wrong but close. Missing in reviews from before this was recorded. */
  close?: boolean;
}

export type InterfaceLocale = 'en' | 'fr' | 'de' | 'it' | 'es';

export type Theme =
  | 'obsidian'
  | 'dictionary'
  | 'station'
  | 'chalkboard'
  | 'sorbet'
  | 'terminal'
  | 'riso'
  | 'velvet'
  | 'clear';

export interface Settings {
  soundOn: boolean;
  /** How many words later a word returns after its answer was shown. */
  wordSpacing: number;
  listSize: number;
  /** How long an answer stays visible. For new words it stays until the user continues. */
  hintSeconds: number;
  /** Null follows the browser. */
  locale: InterfaceLocale | null;
  theme: Theme;
}

export interface SettingsRecord {
  value: Settings;
  updatedAt: number;
}

export interface Changes {
  languages: Language[];
  words: Word[];
  reviews: Review[];
  settings: SettingsRecord | null;
}

export interface SyncRequest {
  cursor: number;
  changes: Changes;
}

export interface SyncResponse {
  cursor: number;
  hasMore: boolean;
  changes: Changes;
}

export interface AppConfig {
  providers: { google: boolean; github: boolean };
  devLogin: boolean;
}
