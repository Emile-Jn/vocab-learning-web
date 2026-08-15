import { describe, it, expect, beforeEach } from 'vitest';
import worker from '../src/index.js';

// In-memory mock of the Cloudflare KV namespace used by the worker.
function createKV(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    get: async (key) => (store.has(key) ? store.get(key) : null),
    put: async (key, value) => {
      store.set(key, value);
    },
    _store: store,
  };
}

let kv;

beforeEach(() => {
  kv = createKV();
});

async function call(path, { method = 'GET', body } = {}) {
  const init = { method };
  if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body);
  }
  const request = new Request(`http://localhost${path}`, init);
  return worker.fetch(request, { VOCAB_KV: kv }, {});
}

const json = async (res) => res.json();
const seedLanguage = (name, words = [], logs = []) => {
  kv._store.set(`vocab:words:${name}`, JSON.stringify(words));
  kv._store.set(`vocab:logs:${name}`, JSON.stringify(logs));
  kv._store.set('vocab:languages', JSON.stringify([name]));
};

describe('CORS', () => {
  it('answers preflight requests with CORS headers', async () => {
    const res = await call('/api/data', { method: 'OPTIONS' });
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('Access-Control-Allow-Methods')).toContain('POST');
  });

  it('sets CORS headers on normal responses', async () => {
    const res = await call('/api/data');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
});

describe('GET /api/data', () => {
  it('returns empty state on an empty KV', async () => {
    const res = await call('/api/data');
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ languages: [], hiddenLanguages: [], words: {}, logs: {} });
  });

  it('returns languages, words and logs, including hidden languages', async () => {
    const word = { id: '1', wordA: 'Hallo', wordB: 'Hello' };
    const logEntry = { wordID: '1', dateTime: '2026-08-05T10:00:00', wasCorrect: true };
    kv._store.set('vocab:languages', JSON.stringify(['German']));
    kv._store.set('vocab:hidden_languages', JSON.stringify(['Slovensky']));
    kv._store.set('vocab:words:German', JSON.stringify([word]));
    kv._store.set('vocab:logs:German', JSON.stringify([logEntry]));
    kv._store.set('vocab:words:Slovensky', JSON.stringify([]));
    kv._store.set('vocab:logs:Slovensky', JSON.stringify([]));

    const res = await call('/api/data');
    const data = await json(res);
    expect(data.languages).toEqual(['German']);
    expect(data.hiddenLanguages).toEqual(['Slovensky']);
    expect(data.words.German).toEqual([word]);
    expect(data.logs.German).toEqual([logEntry]);
    expect(data.words.Slovensky).toEqual([]);
  });
});

describe('POST /api/languages', () => {
  it('creates a new language and initializes its keys', async () => {
    const res = await call('/api/languages', { method: 'POST', body: { name: 'German' } });
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ languages: ['German'], hiddenLanguages: [] });
    expect(JSON.parse(kv._store.get('vocab:words:German'))).toEqual([]);
    expect(JSON.parse(kv._store.get('vocab:logs:German'))).toEqual([]);
  });

  it('rejects an invalid language name', async () => {
    const res = await call('/api/languages', { method: 'POST', body: { name: 123 } });
    expect(res.status).toBe(400);

    const res2 = await call('/api/languages', { method: 'POST', body: {} });
    expect(res2.status).toBe(400);
  });

  it('rejects duplicate languages with 409', async () => {
    await call('/api/languages', { method: 'POST', body: { name: 'German' } });
    const res = await call('/api/languages', { method: 'POST', body: { name: 'German' } });
    expect(res.status).toBe(409);
  });

  it('recovers a hidden language without re-initializing its data', async () => {
    kv._store.set('vocab:languages', JSON.stringify([]));
    kv._store.set('vocab:hidden_languages', JSON.stringify(['German']));
    kv._store.set('vocab:words:German', JSON.stringify([{ id: '1' }]));
    kv._store.set('vocab:logs:German', JSON.stringify([]));

    const res = await call('/api/languages', { method: 'POST', body: { name: 'German' } });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.languages).toEqual(['German']);
    expect(body.hiddenLanguages).toEqual([]);
    // Data preserved, not wiped
    expect(JSON.parse(kv._store.get('vocab:words:German'))).toEqual([{ id: '1' }]);
  });
});

describe('DELETE /api/languages/:name', () => {
  it('hides an existing language', async () => {
    kv._store.set('vocab:languages', JSON.stringify(['German', 'Slovensky']));
    const res = await call('/api/languages/German', { method: 'DELETE' });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.languages).toEqual(['Slovensky']);
    expect(body.hiddenLanguages).toEqual(['German']);
  });

  it('returns 404 for an unknown language', async () => {
    const res = await call('/api/languages/Missing', { method: 'DELETE' });
    expect(res.status).toBe(404);
  });
});

describe('POST /api/languages/:name/recover', () => {
  it('recovers a hidden language', async () => {
    kv._store.set('vocab:languages', JSON.stringify([]));
    kv._store.set('vocab:hidden_languages', JSON.stringify(['German']));
    const res = await call('/api/languages/German/recover', { method: 'POST' });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.languages).toEqual(['German']);
    expect(body.hiddenLanguages).toEqual([]);
  });

  it('returns 404 when the language is not hidden', async () => {
    const res = await call('/api/languages/German/recover', { method: 'POST' });
    expect(res.status).toBe(404);
  });
});

describe('POST /api/words/:language', () => {
  it('inserts a new word pair', async () => {
    const res = await call('/api/words/German', {
      method: 'POST',
      body: { wordPair: { id: '1', wordA: 'Hallo', wordB: 'Hello' } },
    });
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual([{ id: '1', wordA: 'Hallo', wordB: 'Hello' }]);
  });

  it('updates an existing word pair by id', async () => {
    seedLanguage('German', [{ id: '1', wordA: 'Hallo', wordB: 'Hello' }]);
    const res = await call('/api/words/German', {
      method: 'POST',
      body: { wordPair: { id: '1', wordA: 'Hallo', wordB: 'Hi' } },
    });
    expect(await json(res)).toEqual([{ id: '1', wordA: 'Hallo', wordB: 'Hi' }]);
  });

  it('rejects an invalid word pair', async () => {
    const res = await call('/api/words/German', {
      method: 'POST',
      body: { wordPair: { id: '1' } },
    });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/words/:language/batch', () => {
  it('inserts and updates pairs in one request', async () => {
    seedLanguage('German', [{ id: '1', wordA: 'Hallo', wordB: 'Hello' }]);
    const res = await call('/api/words/German/batch', {
      method: 'POST',
      body: {
        wordPairs: [
          { id: '2', wordA: 'Danke', wordB: 'Thanks' },
          { id: '1', wordA: 'Hallo', wordB: 'Hi' },
        ],
      },
    });
    expect(await json(res)).toEqual([
      { id: '1', wordA: 'Hallo', wordB: 'Hi' },
      { id: '2', wordA: 'Danke', wordB: 'Thanks' },
    ]);
  });

  it('rejects a non-array wordPairs body', async () => {
    const res = await call('/api/words/German/batch', {
      method: 'POST',
      body: { wordPairs: 'nope' },
    });
    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/words/:language/:id', () => {
  it('deletes a word by id', async () => {
    seedLanguage('German', [{ id: '1', wordA: 'A', wordB: 'B' }, { id: '2', wordA: 'C', wordB: 'D' }]);
    const res = await call('/api/words/German/1', { method: 'DELETE' });
    expect(await json(res)).toEqual([{ id: '2', wordA: 'C', wordB: 'D' }]);
  });

  it('returns 400 when parameters are missing', async () => {
    const res = await call('/api/words/German', { method: 'DELETE' });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/logs/:language', () => {
  it('appends a log entry and updates the word pair', async () => {
    const word = { id: '1', wordA: 'Hallo', wordB: 'Hello', memoryScore: 0 };
    seedLanguage('German', [word]);
    const logEntry = { wordID: '1', dateTime: '2026-08-05T10:00:00', wasCorrect: true };

    const res = await call('/api/logs/German', {
      method: 'POST',
      body: { logEntry, wordPair: { ...word, memoryScore: 5 } },
    });
    const body = await json(res);
    expect(body.logs).toEqual([logEntry]);
    expect(body.words[0].memoryScore).toBe(5);
    expect(JSON.parse(kv._store.get('vocab:logs:German'))).toEqual([logEntry]);
  });

  it('rejects an invalid log entry', async () => {
    const res = await call('/api/logs/German', {
      method: 'POST',
      body: { logEntry: { wordID: '1' } },
    });
    expect(res.status).toBe(400);
  });

  it('does not update words when wordPair is omitted', async () => {
    const logEntry = { wordID: '1', dateTime: '2026-08-05T10:00:00', wasCorrect: false };
    const res = await call('/api/logs/German', {
      method: 'POST',
      body: { logEntry },
    });
    const body = await json(res);
    expect(body.words).toBeNull();
  });
});

describe('routing and errors', () => {
  it('returns 404 for an unknown route', async () => {
    const res = await call('/api/nope');
    expect(res.status).toBe(404);
  });

  it('returns a JSON error response when storage throws', async () => {
    kv.put = async () => {
      throw new Error('kv exploded');
    };
    const res = await call('/api/languages', { method: 'POST', body: { name: 'German' } });
    expect(res.status).toBe(500);
    const body = await json(res);
    expect(body.error).toBe('kv exploded');
  });
});
