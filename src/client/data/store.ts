import { cardFromReviews, NEW_CARD, type Card } from '../../shared/fsrs';
import {
  cleanText,
  DEFAULT_SETTINGS,
  isValidLanguageName,
  languageIdFromName,
  MAX_ITEMS_PER_PUSH,
  MAX_WORD_LENGTH,
  normaliseSettings,
} from '../../shared/limits';
import type { Changes, Language, Review, Settings, SettingsRecord, SyncResponse, Word } from '../../shared/types';
import { WEIGHTS } from '../../shared/weights';
import { mergeData, type MergeResult } from './merge';
import type { Snapshot, StorageWrite, VocabStorage } from './storage';

/** What the interface reads. Replaced, never modified, whenever something changes. */
export interface VocabState {
  /** All languages by name, including hidden ones. */
  languages: readonly Language[];
  /** Words that aren't deleted, oldest first, by language. */
  words: ReadonlyMap<string, readonly Word[]>;
  wordById: ReadonlyMap<string, Word>;
  /** Reviews, oldest first, by language. */
  reviews: ReadonlyMap<string, readonly Review[]>;
  reviewsByWord: ReadonlyMap<string, readonly Review[]>;
  /** Memory state of every reviewed word. */
  cards: ReadonlyMap<string, Card>;
  settings: Settings;
  pendingCount: number;
  /** True if a change could not be saved on this device. */
  saveFailed: boolean;
}

export interface PendingUpload {
  changes: Changes;
  /** True if more is waiting than fits in one upload. */
  hasMore: boolean;
}

export type AddLanguageResult = { ok: true; id: string } | { ok: false; reason: 'invalid' | 'exists' };
export type SaveWordResult = 'saved' | 'invalid' | 'duplicate';

const SETTINGS_KEY = 'settings:';
const MAX_UPLOAD_CHARS = 400_000;

const languageKey = (id: string) => `languages:${id}`;
const wordKey = (id: string) => `words:${id}`;
const reviewKey = (id: string) => `reviews:${id}`;

const noChanges = (): Changes => ({ languages: [], words: [], reviews: [], settings: null });

const keysOf = (changes: Changes): string[] => [
  ...changes.languages.map((l) => languageKey(l.id)),
  ...changes.words.map((w) => wordKey(w.id)),
  ...changes.reviews.map((r) => reviewKey(r.id)),
  ...(changes.settings ? [SETTINGS_KEY] : []),
];

function groupBy<T>(items: Iterable<T>, key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) group.push(item);
    else groups.set(key(item), [item]);
  }
  return groups;
}

/**
 * All vocabulary data on this device. Reads come from memory, and every change
 * is also written to storage and marked as pending until the server has it.
 */
export class VocabStore {
  private readonly storage: VocabStorage;
  private readonly languages = new Map<string, Language>();
  private readonly wordMap = new Map<string, Word>();
  private readonly reviewMap = new Map<string, Review>();
  private settings: SettingsRecord | null = null;
  private pending = new Set<string>();
  private saveFailed = false;
  private revision = 0;
  private state: VocabState;
  private readonly listeners = new Set<() => void>();
  private saving: Promise<void> = Promise.resolve();

  cursor = 0;
  /** Called after each change made on this device (not for changes from the server). */
  onLocalChange: (() => void) | null = null;
  /** Called once a change is saved, so that other tabs can read it. */
  onSaved: (() => void) | null = null;

  private constructor(storage: VocabStorage, snapshot: Snapshot) {
    this.storage = storage;
    this.fill(snapshot);
    this.state = this.buildState();
  }

  static async open(storage: VocabStorage): Promise<VocabStore> {
    return new VocabStore(storage, await storage.load());
  }

  getState = (): VocabState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Resolves when every change so far is on disk. */
  saved(): Promise<void> {
    return this.saving;
  }

  /** Reads everything again, after another tab changed it. */
  async reload(): Promise<void> {
    let snapshot: Snapshot;
    let revision: number;
    do {
      revision = this.revision;
      await this.saving;
      snapshot = await this.storage.load();
      // A change made in the meantime may not be in the snapshot, so read again.
    } while (revision !== this.revision);
    this.fill(snapshot);
    this.publish(this.buildState());
  }

  async destroy(): Promise<void> {
    await this.saving;
    await this.storage.destroy();
  }

  // --- Changes made by the user ---

  addLanguage(rawName: string): AddLanguageResult {
    const name = cleanText(rawName);
    if (!isValidLanguageName(name)) return { ok: false, reason: 'invalid' };
    const id = languageIdFromName(name);
    const existing = this.languages.get(id);
    if (existing && !existing.hidden) return { ok: false, reason: 'exists' };
    this.commit({
      ...noChanges(),
      languages: [{ id, name: existing?.name ?? name, hidden: false, updatedAt: this.nextTime(existing) }],
    });
    return { ok: true, id };
  }

  setLanguageHidden(id: string, hidden: boolean): void {
    const language = this.languages.get(id);
    if (!language || language.hidden === hidden) return;
    this.commit({ ...noChanges(), languages: [{ ...language, hidden, updatedAt: this.nextTime(language) }] });
  }

  addWord(languageId: string, wordA: string, wordB: string): SaveWordResult {
    const now = Date.now();
    return this.saveWord({
      id: crypto.randomUUID(),
      languageId,
      wordA,
      wordB,
      createdAt: now,
      updatedAt: now,
      deleted: false,
    });
  }

  editWord(id: string, wordA: string, wordB: string): SaveWordResult {
    const word = this.wordMap.get(id);
    if (!word) return 'invalid';
    return this.saveWord({ ...word, wordA, wordB, updatedAt: this.nextTime(word) });
  }

  deleteWord(id: string): void {
    const word = this.wordMap.get(id);
    if (!word || word.deleted) return;
    this.commit({ ...noChanges(), words: [{ ...word, deleted: true, updatedAt: this.nextTime(word) }] });
  }

  addReview(wordId: string, correct: boolean, close = false): void {
    const word = this.wordMap.get(wordId);
    if (!word) return;
    const { languageId } = word;
    const review = { id: crypto.randomUUID(), wordId, languageId, reviewedAt: Date.now(), correct, close };
    this.commit({ ...noChanges(), reviews: [review] });
  }

  updateSettings(partial: Partial<Settings>): void {
    const value = normaliseSettings({ ...this.state.settings, ...partial });
    this.commit({ ...noChanges(), settings: { value, updatedAt: this.nextTime(this.settings) } });
  }

  /** Adds data from a file, a backup or the guest. Settings are only taken if there are none yet. */
  merge(incoming: Changes, prefer: 'incoming' | 'newest'): MergeResult {
    const target = { languages: this.languages, words: this.wordMap, reviews: this.reviewMap };
    const result = mergeData(target, incoming, prefer, Date.now());
    if (!this.settings) result.changes.settings = incoming.settings;
    if (keysOf(result.changes).length) this.commit(result.changes);
    return result;
  }

  // --- Sync ---

  /** The next pending changes to upload, within the server's limits. */
  nextUpload(): PendingUpload {
    const changes = noChanges();
    let chars = 0;
    let hasMore = false;
    const take = <T>(list: T[], item: T) => {
      const size = JSON.stringify(item).length;
      if (list.length >= MAX_ITEMS_PER_PUSH || (chars > 0 && chars + size > MAX_UPLOAD_CHARS)) {
        hasMore = true;
        return;
      }
      chars += size;
      list.push(item);
    };
    for (const key of this.pending) {
      const split = key.indexOf(':');
      const id = key.slice(split + 1);
      const kind = key.slice(0, split);
      if (kind === 'languages') {
        const language = this.languages.get(id);
        if (language) take(changes.languages, language);
      } else if (kind === 'words') {
        const word = this.wordMap.get(id);
        if (word) take(changes.words, word);
      } else if (kind === 'reviews') {
        const review = this.reviewMap.get(id);
        if (review) take(changes.reviews, review);
      } else if (kind === 'settings') changes.settings = this.settings;
    }
    return { changes, hasMore };
  }

  /** Stores the server's answer to an upload. */
  applyResponse(sent: Changes, response: SyncResponse): void {
    const confirmed = new Set<string>();
    // An item changed again while it was being sent has to stay pending.
    for (const l of sent.languages) if (this.languages.get(l.id) === l) confirmed.add(languageKey(l.id));
    for (const w of sent.words) if (this.wordMap.get(w.id) === w) confirmed.add(wordKey(w.id));
    for (const r of sent.reviews) confirmed.add(reviewKey(r.id));
    if (sent.settings && sent.settings === this.settings) confirmed.add(SETTINGS_KEY);

    // The server's version wins, unless this device has a newer one still to send.
    const accept = (key: string, serverTime: number, localTime: number | undefined) => {
      if (this.pending.has(key) && !confirmed.has(key)) {
        if (localTime !== undefined && localTime > serverTime) return false;
        confirmed.add(key);
      }
      return true;
    };
    const { languages, words, reviews, settings } = response.changes;
    const put: Changes = {
      languages: languages.filter((l) =>
        accept(languageKey(l.id), l.updatedAt, this.languages.get(l.id)?.updatedAt),
      ),
      words: words.filter((w) => accept(wordKey(w.id), w.updatedAt, this.wordMap.get(w.id)?.updatedAt)),
      reviews: reviews.filter((r) => accept(reviewKey(r.id), 0, undefined)),
      settings:
        settings && accept(SETTINGS_KEY, settings.updatedAt, this.settings?.updatedAt) ? settings : null,
    };

    for (const key of confirmed) this.pending.delete(key);
    this.cursor = response.cursor;
    this.apply(put);
    this.save({ put, removePending: [...confirmed], cursor: response.cursor });
  }

  // --- Internals ---

  /** Later than the version it replaces, even if this device's clock is behind. */
  private nextTime(previous: { updatedAt: number } | null | undefined): number {
    return Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1);
  }

  private saveWord(word: Word): SaveWordResult {
    const wordA = cleanText(word.wordA);
    const wordB = cleanText(word.wordB);
    if (!wordA || !wordB || wordA.length > MAX_WORD_LENGTH || wordB.length > MAX_WORD_LENGTH) return 'invalid';
    const twin = this.state.words
      .get(word.languageId)
      ?.some((w) => w.id !== word.id && w.wordA === wordA && w.wordB === wordB);
    if (twin) return 'duplicate';
    this.commit({ ...noChanges(), words: [{ ...word, wordA, wordB }] });
    return 'saved';
  }

  private commit(changes: Changes): void {
    const keys = keysOf(changes);
    for (const key of keys) this.pending.add(key);
    this.apply(changes);
    this.save({ put: changes, addPending: keys });
    this.onLocalChange?.();
  }

  private save(write: StorageWrite): void {
    this.saving = this.saving
      .then(() => this.storage.write(write))
      .then(() => this.onSaved?.())
      .catch((error: unknown) => {
        console.error('Could not save on this device', error);
        this.saveFailed = true;
        this.publish({ ...this.state, saveFailed: true });
      });
  }

  private fill(snapshot: Snapshot): void {
    const replace = <T extends { id: string }>(map: Map<string, T>, items: readonly T[]) => {
      map.clear();
      for (const item of items) map.set(item.id, item);
    };
    replace(this.languages, snapshot.languages);
    replace(this.wordMap, snapshot.words);
    replace(this.reviewMap, snapshot.reviews);
    this.settings = snapshot.settings;
    this.pending = new Set(snapshot.pending);
    this.cursor = snapshot.cursor;
  }

  /** Updates memory, recalculating only the languages and words that are affected. */
  private apply(changes: Changes): void {
    this.revision++;
    const wordLanguages = new Set<string>();
    for (const language of changes.languages) this.languages.set(language.id, language);
    for (const word of changes.words) {
      const before = this.wordMap.get(word.id);
      if (before) wordLanguages.add(before.languageId);
      wordLanguages.add(word.languageId);
      this.wordMap.set(word.id, word);
    }
    for (const review of changes.reviews) this.reviewMap.set(review.id, review);
    if (changes.settings) this.settings = changes.settings;

    const next = { ...this.state, ...this.simpleState() };
    if (changes.languages.length) next.languages = this.sortedLanguages();
    if (wordLanguages.size) {
      next.wordById = new Map(this.wordMap);
      next.words = new Map([...this.state.words, ...this.wordLists(wordLanguages)]);
    }
    if (changes.reviews.length) {
      const byLanguage = groupBy(changes.reviews, (r) => r.languageId);
      const byWord = groupBy(changes.reviews, (r) => r.wordId);
      next.reviews = this.withReviews(this.state.reviews, byLanguage);
      next.reviewsByWord = this.withReviews(this.state.reviewsByWord, byWord);
      const cards = new Map(this.state.cards);
      for (const id of byWord.keys()) cards.set(id, cardFromReviews(next.reviewsByWord.get(id) ?? [], WEIGHTS));
      next.cards = cards;
    }
    this.publish(next);
  }

  private withReviews(
    current: ReadonlyMap<string, readonly Review[]>,
    added: Map<string, Review[]>,
  ): Map<string, readonly Review[]> {
    const next = new Map(current);
    for (const [key, reviews] of added) {
      const merged = new Map([...(current.get(key) ?? []), ...reviews].map((r) => [r.id, r]));
      next.set(key, [...merged.values()].sort((a, b) => a.reviewedAt - b.reviewedAt));
    }
    return next;
  }

  private sortedLanguages(): Language[] {
    return [...this.languages.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  private wordLists(only?: ReadonlySet<string>): Map<string, Word[]> {
    const lists = new Map<string, Word[]>([...(only ?? [])].map((id) => [id, []]));
    const visible = [...this.wordMap.values()].filter((w) => !w.deleted && (!only || only.has(w.languageId)));
    for (const [id, words] of groupBy(visible, (w) => w.languageId)) {
      lists.set(id, words.sort((a, b) => a.createdAt - b.createdAt));
    }
    return lists;
  }

  private simpleState() {
    return {
      settings: this.settings ? normaliseSettings(this.settings.value) : DEFAULT_SETTINGS,
      pendingCount: this.pending.size,
      saveFailed: this.saveFailed,
    };
  }

  private buildState(): VocabState {
    const reviews = [...this.reviewMap.values()].sort((a, b) => a.reviewedAt - b.reviewedAt);
    const reviewsByWord = groupBy(reviews, (r) => r.wordId);
    return {
      ...this.simpleState(),
      languages: this.sortedLanguages(),
      words: this.wordLists(),
      wordById: new Map(this.wordMap),
      reviews: groupBy(reviews, (r) => r.languageId),
      reviewsByWord,
      cards: new Map([...reviewsByWord].map(([id, list]) => [id, cardFromReviews(list, WEIGHTS)])),
    };
  }

  private publish(state: VocabState): void {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}

export const cardOf = (state: VocabState, wordId: string): Card => state.cards.get(wordId) ?? NEW_CARD;
