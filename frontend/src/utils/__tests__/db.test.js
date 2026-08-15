import { describe, it, expect, beforeEach, vi } from 'vitest';

const API_BASE = 'http://localhost:8787';

async function loadDb() {
  vi.resetModules();
  const mod = await import('../db.js');
  return mod.db;
}

function mockFetchFail() {
  globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Network request failed'));
}

function mockFetchOk(responseBody) {
  globalThis.fetch = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => responseBody,
  });
}

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('db fallback (localStorage) mode', () => {
  beforeEach(() => {
    mockFetchFail();
  });

  it('getData returns empty state when nothing is stored', async () => {
    const db = await loadDb();
    await db.init();
    expect(await db.getData()).toEqual({ languages: [], hiddenLanguages: [], words: {}, logs: {} });
  });

  it('addLanguage creates a language and initializes empty word/log lists', async () => {
    const db = await loadDb();
    await db.init();
    const res = await db.addLanguage('German');
    expect(res).toEqual({ languages: ['German'], hiddenLanguages: [] });
    const data = await db.getData();
    expect(data.languages).toEqual(['German']);
    expect(data.words.German).toEqual([]);
    expect(data.logs.German).toEqual([]);
  });

  it('addLanguage does not duplicate an existing language', async () => {
    const db = await loadDb();
    await db.init();
    await db.addLanguage('German');
    const res = await db.addLanguage('German');
    expect(res.languages).toEqual(['German']);
  });

  it('deleteLanguage moves a language to the hidden list', async () => {
    const db = await loadDb();
    await db.init();
    await db.addLanguage('German');
    await db.addLanguage('Slovensky');
    const res = await db.deleteLanguage('German');
    expect(res.languages).toEqual(['Slovensky']);
    expect(res.hiddenLanguages).toEqual(['German']);
  });

  it('addLanguage recovers a hidden language', async () => {
    const db = await loadDb();
    await db.init();
    await db.addLanguage('German');
    await db.deleteLanguage('German');
    const res = await db.addLanguage('German');
    expect(res.languages).toEqual(['German']);
    expect(res.hiddenLanguages).toEqual([]);
  });

  it('recoverLanguage restores a hidden language', async () => {
    const db = await loadDb();
    await db.init();
    await db.addLanguage('German');
    await db.deleteLanguage('German');
    const res = await db.recoverLanguage('German');
    expect(res.languages).toEqual(['German']);
    expect(res.hiddenLanguages).toEqual([]);
  });

  it('saveWord inserts a new word pair and updates an existing one', async () => {
    const db = await loadDb();
    await db.init();
    const w1 = { id: '1', wordA: 'Hallo', wordB: 'Hello' };
    const w2 = { id: '2', wordA: 'Danke', wordB: 'Thanks' };
    await db.saveWord('German', w1);
    const updated = await db.saveWord('German', w2);
    expect(updated).toEqual([w1, w2]);
    const edited = await db.saveWord('German', { ...w1, wordB: 'Hi' });
    expect(edited).toEqual([{ ...w1, wordB: 'Hi' }, w2]);
  });

  it('saveWords inserts and updates in batch', async () => {
    const db = await loadDb();
    await db.init();
    const w1 = { id: '1', wordA: 'A', wordB: 'B' };
    const w2 = { id: '2', wordA: 'C', wordB: 'D' };
    await db.saveWord('German', w1);
    const res = await db.saveWords('German', [w2, { ...w1, wordB: 'B2' }]);
    expect(res).toEqual([{ ...w1, wordB: 'B2' }, w2]);
  });

  it('deleteWord removes a word by id', async () => {
    const db = await loadDb();
    await db.init();
    const w1 = { id: '1', wordA: 'A', wordB: 'B' };
    const w2 = { id: '2', wordA: 'C', wordB: 'D' };
    await db.saveWords('German', [w1, w2]);
    const res = await db.deleteWord('German', '1');
    expect(res).toEqual([w2]);
  });

  it('saveLog appends a log and optionally updates the word pair', async () => {
    const db = await loadDb();
    await db.init();
    await db.addLanguage('German');
    const word = { id: '1', wordA: 'A', wordB: 'B', memoryScore: 0 };
    await db.saveWord('German', word);
    const logEntry = { wordID: '1', dateTime: '2026-08-05T10:00:00', wasCorrect: true };
    const res = await db.saveLog('German', logEntry, { ...word, memoryScore: 5 });

    expect(res.logs).toEqual([logEntry]);
    expect(res.words.find(w => w.id === '1').memoryScore).toBe(5);

    const data = await db.getData();
    expect(data.logs.German).toEqual([logEntry]);
    expect(data.words.German[0].memoryScore).toBe(5);
  });

  it('saveLog does not update a word when no wordPair is passed', async () => {
    const db = await loadDb();
    await db.init();
    await db.addLanguage('German');
    const word = { id: '1', wordA: 'A', wordB: 'B' };
    await db.saveWord('German', word);
    const logEntry = { wordID: '1', dateTime: '2026-08-05T10:00:00', wasCorrect: false };
    const res = await db.saveLog('German', logEntry);
    expect(res.logs).toEqual([logEntry]);
    expect(res.words).toBeNull();
  });
});

describe('db API mode (backend reachable)', () => {
  it('init detects a reachable backend and disables fallback', async () => {
    mockFetchOk({ languages: [], hiddenLanguages: [], words: {}, logs: {} });
    const db = await loadDb();
    await db.init();
    expect(db.isFallbackMode()).toBe(false);
    expect(globalThis.fetch).toHaveBeenCalledWith(`${API_BASE}/api/data`, expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  it('init falls back to localStorage when the backend is unreachable', async () => {
    mockFetchFail();
    const db = await loadDb();
    await db.init();
    expect(db.isFallbackMode()).toBe(true);
  });

  it('getData fetches from the API when reachable', async () => {
    const payload = {
      languages: ['German'],
      hiddenLanguages: [],
      words: { German: [{ id: '1', wordA: 'A', wordB: 'B' }] },
      logs: { German: [] },
    };
    mockFetchOk(payload);
    const db = await loadDb();
    await db.init();
    const data = await db.getData();
    expect(data).toEqual(payload);
    expect(globalThis.fetch).toHaveBeenCalledWith(`${API_BASE}/api/data`);
  });

  it('addLanguage POSTs to the API when reachable', async () => {
    mockFetchOk({ languages: ['German'], hiddenLanguages: [] });
    const db = await loadDb();
    await db.init();
    const res = await db.addLanguage('German');
    expect(res.languages).toEqual(['German']);
    expect(globalThis.fetch).toHaveBeenCalledWith(
      `${API_BASE}/api/languages`,
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'German' }),
      })
    );
  });

  it('saveLog POSTs to the API when reachable', async () => {
    const logEntry = { wordID: '1', dateTime: '2026-08-05T10:00:00', wasCorrect: true };
    mockFetchOk({ logs: [logEntry], words: null });
    const db = await loadDb();
    await db.init();
    const res = await db.saveLog('German', logEntry, undefined);
    expect(res.logs).toEqual([logEntry]);
    expect(globalThis.fetch).toHaveBeenCalledWith(
      `${API_BASE}/api/logs/German`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ logEntry, wordPair: undefined }),
      })
    );
  });

  it('falls back to localStorage when an API call throws mid-session', async () => {
    mockFetchOk({ languages: [], hiddenLanguages: [], words: {}, logs: {} });
    const db = await loadDb();
    await db.init();
    expect(db.isFallbackMode()).toBe(false);

    globalThis.fetch.mockRejectedValueOnce(new TypeError('boom'));
    await db.saveWord('German', { id: '1', wordA: 'A', wordB: 'B' });
    expect(db.isFallbackMode()).toBe(true);
    const data = await db.getData();
    expect(data.languages).toEqual([]);
  });
});
