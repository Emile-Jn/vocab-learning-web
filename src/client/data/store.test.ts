import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Changes, SyncResponse } from '../../shared/types';
import { backupToJson, reviewsToCsv, wordsToJson, wordsToTsv } from './exporters';
import { parseWordText } from './importers';
import { parseBackup, parseWordList } from './importers';
import { MemoryStorage, openStorage } from './storage';
import { VocabStore } from './store';

let store: VocabStore;
const words = (languageId = 'deutsch') => store.getState().words.get(languageId) ?? [];
const firstWord = () => {
  const word = words()[0];
  if (!word) throw new Error('No word');
  return word;
};
const answer = (changes: Partial<Changes> = {}, cursor = 1): SyncResponse => ({
  cursor,
  hasMore: false,
  changes: { languages: [], words: [], reviews: [], settings: null, ...changes },
});

beforeEach(async () => {
  store = await VocabStore.open(new MemoryStorage());
  store.addLanguage('Deutsch');
});

describe('languages', () => {
  it('refuses invalid names and duplicates, whatever their case', () => {
    expect(store.addLanguage('42')).toEqual({ ok: false, reason: 'invalid' });
    expect(store.addLanguage(' DEUTSCH ')).toEqual({ ok: false, reason: 'exists' });
  });

  it('keeps the words of a hidden language, and brings them back when it is added again', () => {
    store.addWord('deutsch', 'un', 'eins');
    store.setLanguageHidden('deutsch', true);
    expect(store.getState().languages[0]?.hidden).toBe(true);
    expect(store.addLanguage('deutsch')).toEqual({ ok: true, id: 'deutsch' });
    expect(store.getState().languages).toMatchObject([{ name: 'Deutsch', hidden: false }]);
    expect(words()).toHaveLength(1);
  });
});

describe('words', () => {
  it('adds, edits and deletes', () => {
    expect(store.addWord('deutsch', ' un ', 'eins')).toBe('saved');
    expect(store.editWord(firstWord().id, 'un', 'ein')).toBe('saved');
    expect(words()).toMatchObject([{ wordA: 'un', wordB: 'ein' }]);
    store.deleteWord(firstWord().id);
    expect(words()).toEqual([]);
  });

  it('refuses empty, overlong and duplicate words', () => {
    store.addWord('deutsch', 'un', 'eins');
    expect(store.addWord('deutsch', 'un', ' ')).toBe('invalid');
    expect(store.addWord('deutsch', 'un', 'a'.repeat(501))).toBe('invalid');
    expect(store.addWord('deutsch', 'un ', 'eins')).toBe('duplicate');
  });

  it('gives an edit a later time than the version it replaces, even with a slow clock', () => {
    const future = Date.now() + 1e9;
    store.addWord('deutsch', 'un', 'eins');
    const word = { ...firstWord(), updatedAt: future };
    store.applyResponse(store.nextUpload().changes, answer({ words: [word] }));
    store.editWord(word.id, 'un', 'ein');
    expect(firstWord().updatedAt).toBeGreaterThan(future);
  });
});

it('works out memory from reviews', () => {
  store.addWord('deutsch', 'un', 'eins');
  const { id } = firstWord();
  store.addReview(id, true);
  store.addReview(id, false);
  expect(store.getState().cards.get(id)).toMatchObject({ reviewCount: 2, correctCount: 1 });
  expect(store.getState().reviews.get('deutsch')).toHaveLength(2);
});

describe('importing', () => {
  const list = (...pairs: [string, string, string?][]) =>
    parseWordList(pairs.map(([wordA, wordB, id]) => ({ wordA, wordB, id })), 'deutsch').data;

  it('adds new words, updates known IDs and skips exact duplicates', () => {
    store.merge(list(['un', 'eins', 'a'], ['deux', 'zwei', 'b']), 'incoming');
    const result = store.merge(list(['un', 'ein', 'a'], ['deux', 'zwei'], ['trois', 'drei'], ['trois', 'drei']), 'incoming');
    expect(result).toMatchObject({ updated: 1, skipped: 2, added: 1 });
    expect(words().map((w) => w.wordB).sort()).toEqual(['drei', 'ein', 'zwei']);
  });

  it('brings back a deleted word', () => {
    store.merge(list(['un', 'eins', 'a']), 'incoming');
    store.deleteWord('a');
    store.merge(list(['un', 'eins', 'a']), 'incoming');
    expect(words()).toHaveLength(1);
  });

  it('does not steal an ID that a word in another language uses', () => {
    store.addLanguage('Italiano');
    store.merge(list(['un', 'eins', 'a']), 'incoming');
    store.merge(parseWordList([{ id: 'a', wordA: 'un', wordB: 'uno' }], 'italiano').data, 'incoming');
    expect(words()).toHaveLength(1);
    expect(words('italiano')).toHaveLength(1);
  });

  it('moves reviews to the word that is kept', () => {
    store.addWord('deutsch', 'un', 'eins');
    const backup = {
      languages: ['Deutsch'],
      words: { Deutsch: [{ id: 'other', wordA: 'un', wordB: 'eins' }] },
      logs: { Deutsch: [{ wordID: 'other', dateTime: '2026-01-02T00:00:00Z', wasCorrect: true }] },
    };
    const parsed = parseBackup(backup);
    if (!parsed) throw new Error('Not a backup');
    store.merge(parsed.data, 'incoming');
    expect(words()).toHaveLength(1);
    expect(store.getState().cards.get(firstWord().id)?.reviewCount).toBe(1);
  });

  it('restores a backup into an empty app, and adds nothing the second time', async () => {
    store.addWord('deutsch', 'un', 'eins');
    store.addReview(firstWord().id, true);
    store.addReview(firstWord().id, false, true);
    store.addLanguage('Latin');
    store.setLanguageHidden('latin', true);
    const parsed = parseBackup(JSON.parse(backupToJson(store.getState(), Date.now())));
    if (!parsed) throw new Error('Not a backup');

    const other = await VocabStore.open(new MemoryStorage());
    expect(other.merge(parsed.data, 'incoming')).toMatchObject({ added: 1, reviewsAdded: 2 });
    expect(other.getState().reviews).toEqual(store.getState().reviews);
    expect(other.getState().languages.map((l) => l.hidden)).toEqual([false, true]);
    expect([...other.getState().cards]).toEqual([...store.getState().cards]);
    expect(other.merge(parsed.data, 'incoming')).toMatchObject({ added: 0, updated: 0, reviewsAdded: 0 });
  });
});

describe('sync', () => {
  it('uploads changes until the server confirms them', () => {
    store.addWord('deutsch', 'un', 'eins');
    store.addReview(firstWord().id, true);
    store.updateSettings({ listSize: 30 });
    const { changes } = store.nextUpload();
    expect(changes).toMatchObject({ languages: [{}], words: [{}], reviews: [{}], settings: { value: { listSize: 30 } } });

    store.applyResponse(changes, answer({}, 7));
    expect(store.getState().pendingCount).toBe(0);
    expect(store.cursor).toBe(7);
  });

  it('keeps an edit made during the upload pending', () => {
    store.addWord('deutsch', 'un', 'eins');
    const { changes } = store.nextUpload();
    store.editWord(firstWord().id, 'un', 'ein');
    store.applyResponse(changes, answer({ words: changes.words }));
    expect(firstWord().wordB).toBe('ein');
    expect(store.nextUpload().changes.words).toMatchObject([{ wordB: 'ein' }]);
  });

  it('takes a newer version from another device over an unsent edit', () => {
    store.addWord('deutsch', 'un', 'eins');
    const theirs = { ...firstWord(), wordB: 'theirs', updatedAt: Date.now() + 1000 };
    store.applyResponse({ languages: [], words: [], reviews: [], settings: null }, answer({ words: [theirs] }));
    expect(firstWord().wordB).toBe('theirs');
    expect(store.nextUpload().changes.words).toEqual([]);
  });

  it('splits large uploads', () => {
    store.merge(parseWordList(Array.from({ length: 1200 }, (_, i) => ({ wordA: `a${i}`, wordB: 'b' })), 'deutsch').data, 'incoming');
    let uploads = 0;
    let sent = 0;
    for (let more = true; more; uploads++) {
      const upload = store.nextUpload();
      sent += upload.changes.words.length;
      expect(upload.changes.words.length).toBeLessThanOrEqual(500);
      store.applyResponse(upload.changes, answer());
      more = upload.hasMore;
    }
    expect([uploads, sent, store.getState().pendingCount]).toEqual([3, 1200, 0]);
  });
});

describe('saving on the device', () => {
  it('finds everything again after a restart, including what is still pending', async () => {
    const owner = crypto.randomUUID();
    const first = await VocabStore.open((await openStorage(owner)).storage);
    first.addLanguage('Deutsch');
    first.addWord('deutsch', 'un', 'eins');
    first.updateSettings({ soundOn: false });
    await first.saved();

    const second = await VocabStore.open((await openStorage(owner)).storage);
    expect(second.getState().words.get('deutsch')).toEqual(first.getState().words.get('deutsch'));
    expect(second.getState().settings.soundOn).toBe(false);
    expect(second.getState().pendingCount).toBe(3);

    await second.destroy();
    const third = await VocabStore.open((await openStorage(owner)).storage);
    expect(third.getState().languages).toEqual([]);
  });

  it('picks up changes from another tab without losing its own', async () => {
    const owner = crypto.randomUUID();
    const tabA = await VocabStore.open((await openStorage(owner)).storage);
    const tabB = await VocabStore.open((await openStorage(owner)).storage);
    tabA.addLanguage('Deutsch');
    await tabA.saved();
    const reloading = tabB.reload();
    tabB.addLanguage('Italiano');
    await reloading;
    expect(tabB.getState().languages.map((l) => l.name)).toEqual(['Deutsch', 'Italiano']);
  });

  it('reports when saving fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const storage = new MemoryStorage();
    const failing = await VocabStore.open(storage);
    vi.spyOn(storage, 'write').mockRejectedValue(new Error('disk full'));
    failing.addLanguage('Deutsch');
    await failing.saved();
    expect(failing.getState()).toMatchObject({ saveFailed: true, languages: [{}] });
  });
});

describe('exporting', () => {
  beforeEach(() => {
    store.addWord('deutsch', 'a\tb', 'eins');
    store.addReview(firstWord().id, true);
  });

  it('writes words as JSON with their memory state', () => {
    const [word] = JSON.parse(wordsToJson(store.getState(), 'deutsch', Date.now())) as Record<string, unknown>[];
    expect(word).toMatchObject({ wordA: 'a\tb', totalAttempts: 1, correctCount: 1, reps: 1, lapses: 0 });
    expect(word?.dueDays).toBeGreaterThan(0);
  });

  it('writes words as TSV with one line per word', () => {
    const lines = wordsToTsv(store.getState(), 'deutsch', Date.now()).trimEnd().split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]?.split('\t')).toHaveLength(8);
    expect(lines[1]).toContain('a b');
  });

  it('writes TSV that reads back as the same words', () => {
    store.addWord('deutsch', '"oui"', 'ja');
    const { data } = parseWordText(wordsToTsv(store.getState(), 'deutsch', Date.now()), 'deutsch') ?? {};
    expect(data?.words).toMatchObject([
      { id: firstWord().id, wordA: 'a b', wordB: 'eins' },
      { wordA: '"oui"', wordB: 'ja' },
    ]);
  });

  it('writes logs as CSV', () => {
    const lines = reviewsToCsv(store.getState().reviews.get('deutsch') ?? []).trimEnd().split('\n');
    expect(lines[0]).toBe('wordID,dateTime,wasCorrect,wasClose');
    expect(lines[1]).toMatch(/,\d{4}-\d\d-\d\dT.*Z,true,false$/);
  });
});
