import {
  cleanText,
  isValidLanguageName,
  languageIdFromName,
  MAX_ID_LENGTH,
  MAX_WORD_LENGTH,
  normaliseSettings,
} from '../../shared/limits';
import type { Changes, Language, Review, SettingsRecord, Word } from '../../shared/types';

export interface ParsedImport {
  data: Changes;
  /** Entries that were unusable and left out. */
  invalid: number;
}

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const isId = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= MAX_ID_LENGTH;

const usableText = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const text = cleanText(value);
  return text && text.length <= MAX_WORD_LENGTH ? text : null;
};

/** Reads a list of `{ wordA, wordB, id? }` entries, keeping their order. */
export function parseWordList(list: readonly unknown[], languageId: string, now = Date.now()): ParsedImport {
  const words: Word[] = [];
  let invalid = 0;
  list.forEach((entry, index) => {
    const wordA = isObject(entry) ? usableText(entry.wordA) : null;
    const wordB = isObject(entry) ? usableText(entry.wordB) : null;
    if (!isObject(entry) || wordA === null || wordB === null) {
      invalid++;
      return;
    }
    words.push({
      id: isId(entry.id) ? entry.id : crypto.randomUUID(),
      languageId,
      wordA,
      wordB,
      createdAt: now - list.length + index,
      updatedAt: now,
      deleted: false,
    });
  });
  return { data: { languages: [], words, reviews: [], settings: null }, invalid };
}

/** Old logs have no ID. Deriving one means importing the same file twice adds nothing. */
const legacyReviewId = (wordId: string, time: number) => `log:${time}:${wordId}`.slice(0, MAX_ID_LENGTH);

function parseLogs(list: readonly unknown[], languageId: string): { reviews: Review[]; invalid: number } {
  const reviews: Review[] = [];
  let invalid = 0;
  for (const entry of list) {
    const time = isObject(entry) && typeof entry.dateTime === 'string' ? Date.parse(entry.dateTime) : NaN;
    if (!isObject(entry) || !isId(entry.wordID) || !(time >= 0) || typeof entry.wasCorrect !== 'boolean') {
      invalid++;
      continue;
    }
    reviews.push({
      id: isId(entry.id) ? entry.id : legacyReviewId(entry.wordID, time),
      wordId: entry.wordID,
      languageId,
      reviewedAt: time,
      correct: entry.wasCorrect,
    });
  }
  return { reviews, invalid };
}

/** Reads a backup file, from this version or the old app. Returns null if it isn't one. */
export function parseBackup(input: unknown, now = Date.now()): ParsedImport | null {
  if (!isObject(input) || !Array.isArray(input.languages) || !isObject(input.words)) return null;
  const logs = isObject(input.logs) ? input.logs : {};
  const data: Changes = { languages: [], words: [], reviews: [], settings: null };
  let invalid = 0;

  const add = (rawName: unknown, hidden: boolean) => {
    const name = typeof rawName === 'string' ? cleanText(rawName) : '';
    if (!isValidLanguageName(name) || typeof rawName !== 'string') {
      invalid++;
      return;
    }
    const language: Language = { id: languageIdFromName(name), name, hidden, updatedAt: now };
    if (!data.languages.some((l) => l.id === language.id)) data.languages.push(language);
    const parsed = parseWordList(asArray((input.words as Fields)[rawName]), language.id, now);
    const { reviews, invalid: invalidLogs } = parseLogs(asArray(logs[rawName]), language.id);
    data.words = data.words.concat(parsed.data.words);
    data.reviews = data.reviews.concat(reviews);
    invalid += parsed.invalid + invalidLogs;
  };

  for (const name of input.languages) add(name, false);
  for (const name of asArray(input.hiddenLanguages)) add(name, true);
  return { data, invalid };
}

const OLD_SETTINGS = {
  wordSpacing: 'vocab_wordSpacing',
  listSize: 'vocab_listSize',
  hintSeconds: 'vocab_hintTime',
  planningHorizon: 'vocab_planningHorizon',
  targetRetention: 'vocab_targetRetention',
} as const;

function readOldSettings(storage: Storage, now: number): SettingsRecord | null {
  const found: Fields = {};
  for (const [key, oldKey] of Object.entries(OLD_SETTINGS)) {
    const value = parseFloat(storage.getItem(oldKey) ?? '');
    if (Number.isFinite(value)) found[key] = value;
  }
  const sound = storage.getItem('vocab_soundOn');
  if (sound !== null) found.soundOn = sound === 'true';
  return Object.keys(found).length ? { value: normaliseSettings(found), updatedAt: now } : null;
}

/** Reads what the old app kept in this browser. Returns null if there is nothing. */
export function readOldLocalData(storage: Storage, now: number): ParsedImport | null {
  const read = (key: string): unknown => {
    try {
      return JSON.parse(storage.getItem(key) ?? 'null');
    } catch {
      return null;
    }
  };
  const languages = asArray(read('vocab:languages'));
  const hiddenLanguages = asArray(read('vocab:hidden_languages'));
  const words: Fields = {};
  const logs: Fields = {};
  for (const name of [...languages, ...hiddenLanguages]) {
    if (typeof name !== 'string') continue;
    words[name] = read(`vocab:words:${name}`);
    logs[name] = read(`vocab:logs:${name}`);
  }
  const parsed = parseBackup({ languages, hiddenLanguages, words, logs }, now);
  const settings = readOldSettings(storage, now);
  if (!parsed || (!parsed.data.languages.length && !settings)) return null;
  return { ...parsed, data: { ...parsed.data, settings } };
}
