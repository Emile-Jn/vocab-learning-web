import { describe, expect, it } from 'vitest';
import { parseBackup, parseWordList, parseWordText, readOldLocalData } from './importers';

const NOW = 1_750_000_000_000;

describe('parseWordList', () => {
  it('keeps the order, trims the text and creates missing IDs', () => {
    const { data, invalid } = parseWordList(
      [
        { id: 'a', wordA: ' un ', wordB: 'eins' },
        { wordA: 'deux', wordB: 'zwei' },
      ],
      'deutsch',
      NOW,
    );
    expect(invalid).toBe(0);
    expect(data.words.map((w) => w.wordA)).toEqual(['un', 'deux']);
    expect(data.words[0]?.id).toBe('a');
    expect(data.words[1]?.id).toMatch(/^[\da-f-]{36}$/);
    expect(data.words[0]?.createdAt).toBeLessThan(data.words[1]?.createdAt ?? 0);
  });

  it('counts unusable entries instead of failing', () => {
    const entries = [null, 7, 'x', [], {}, { wordA: 'a' }, { wordA: 1, wordB: 2 }, { wordA: ' ', wordB: 'b' }];
    expect(parseWordList(entries, 'x', NOW)).toMatchObject({ invalid: entries.length, data: { words: [] } });
  });
});

describe('parseWordText', () => {
  const pairs = (text: string) => parseWordText(text, 'deutsch', NOW)?.data.words.map((w) => [w.wordA, w.wordB]);

  it('reads the first two columns, skipping empty lines', () => {
    expect(pairs('un\teins\r\n\r\n\t\r\n deux \tzwei\tnote\n')).toEqual([
      ['un', 'eins'],
      ['deux', 'zwei'],
    ]);
  });

  it('uses a header with the column names, in any order', () => {
    const { data } = parseWordText('\uFEFFwordB\tid\tWordA\neins\ta\tun\nzwei\t\tdeux', 'deutsch', NOW) ?? {};
    expect(data?.words).toMatchObject([
      { id: 'a', wordA: 'un', wordB: 'eins' },
      { wordA: 'deux', wordB: 'zwei' },
    ]);
    expect(data?.words[1]?.id).toMatch(/^[\da-f-]{36}$/);
  });

  it('reads cells that a spreadsheet put in quotes', () => {
    expect(pairs('aller\t"gehen, laufen"\n"dire ""oui"""\t"ja\nsagen"')).toEqual([
      ['aller', 'gehen, laufen'],
      ['dire "oui"', 'ja sagen'],
    ]);
  });

  it('keeps other quotes as they are', () => {
    expect(pairs('"oui" dire\tja\n"non\tnein')).toEqual([
      ['"oui" dire', 'ja'],
      ['"non', 'nein'],
    ]);
  });

  it('counts lines without two sides', () => {
    expect(parseWordText('un\teins\ndeux\ntrois\t', 'deutsch', NOW)).toMatchObject({ invalid: 2, data: { words: [{}] } });
  });

  it('reads a JSON list', () => {
    expect(pairs('[{"wordA":"un","wordB":"eins"}]')).toEqual([['un', 'eins']]);
  });

  it.each(['', 'un eins', '{"a":1}', '{broken', '[\n\t{\n\t\t"wordA": "un"', 'wordA\twordB\n'])('refuses %j', (text) => {
    expect(parseWordText(text, 'deutsch', NOW)).toBeNull();
  });
});

describe('parseBackup', () => {
  const backup = {
    languages: ['Deutsch'],
    hiddenLanguages: ['Slovensky'],
    words: { Deutsch: [{ id: 'a', wordA: 'un', wordB: 'eins', memoryScore: 3 }], Slovensky: [] },
    logs: {
      Deutsch: [
        { wordID: 'a', dateTime: '2026-01-02T03:04:05.000Z', wasCorrect: true },
        { wordID: 'a', dateTime: 'yesterday', wasCorrect: true },
      ],
    },
  };

  it('reads the old format, with hidden languages and logs', () => {
    const { data, invalid } = parseBackup(backup, NOW) ?? {};
    expect(data?.languages.map((l) => [l.id, l.hidden])).toEqual([
      ['deutsch', false],
      ['slovensky', true],
    ]);
    expect(data?.words).toHaveLength(1);
    expect(data?.reviews).toMatchObject([
      { wordId: 'a', languageId: 'deutsch', correct: true, close: false, reviewedAt: Date.UTC(2026, 0, 2, 3, 4, 5) },
    ]);
    expect(invalid).toBe(1);
  });

  it('gives a log the same ID every time, so importing twice adds nothing', () => {
    expect(parseBackup(backup, NOW)?.data.reviews).toEqual(parseBackup(backup, NOW + 1)?.data.reviews);
  });

  it.each([null, [], {}, { languages: 'x', words: {} }, { languages: [] }])('refuses %j', (value) => {
    expect(parseBackup(value, NOW)).toBeNull();
  });
});

describe('readOldLocalData', () => {
  it('finds nothing in a clean browser', () => {
    expect(readOldLocalData(localStorage, NOW)).toBeNull();
  });

  it('reads the words, logs and settings of the old app', () => {
    localStorage.setItem('vocab:languages', '["Deutsch"]');
    localStorage.setItem('vocab:words:Deutsch', '[{"id":"a","wordA":"un","wordB":"eins"}]');
    localStorage.setItem('vocab:logs:Deutsch', '[{"wordID":"a","dateTime":"2026-01-02T00:00:00Z","wasCorrect":false}]');
    localStorage.setItem('vocab_listSize', '30');
    localStorage.setItem('vocab_soundOn', 'false');
    const data = readOldLocalData(localStorage, NOW)?.data;
    expect(data?.words).toHaveLength(1);
    expect(data?.reviews).toHaveLength(1);
    expect(data?.settings?.value).toMatchObject({ listSize: 30, soundOn: false, hintSeconds: 4 });
  });

  it('survives damaged data', () => {
    localStorage.setItem('vocab:languages', '["Deutsch", 5]');
    localStorage.setItem('vocab:words:Deutsch', '{broken');
    expect(readOldLocalData(localStorage, NOW)?.data).toMatchObject({ languages: [{ id: 'deutsch' }], words: [] });
  });
});
