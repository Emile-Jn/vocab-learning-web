import { MAX_ITEMS_PER_PUSH, normaliseSettings } from '../shared/limits.ts';
import type { Changes, SyncRequest, SyncResponse } from '../shared/types.ts';

/**
 * Most rows of each kind in one response. Must stay above MAX_ITEMS_PER_PUSH:
 * one upload shares a single seq, and a page can only be cut between seqs.
 */
export const PULL_PAGE_SIZE = MAX_ITEMS_PER_PUSH * 2;

interface LanguageRow { id: string; name: string; hidden: number; updated_at: number; seq: number }
interface WordRow {
  id: string;
  language_id: string;
  word_a: string;
  word_b: string;
  created_at: number;
  updated_at: number;
  deleted: number;
  seq: number;
}
interface ReviewRow {
  id: string;
  word_id: string;
  language_id: string;
  reviewed_at: number;
  correct: number;
  close: number;
  seq: number;
}
interface SettingsRow { value: string; updated_at: number; seq: number }

const NEXT_SEQ = '(SELECT seq FROM sync_state WHERE user_id = ?1)';

// Each upload is one JSON parameter, so 500 rows need one statement instead of 500.
const PUSH_LANGUAGES = `
  INSERT INTO languages (user_id, id, name, hidden, updated_at, seq)
  SELECT ?1, value->>'id', value->>'name', value->>'hidden', value->>'updatedAt', ${NEXT_SEQ}
  FROM json_each(?2) WHERE true
  ON CONFLICT (user_id, id) DO UPDATE SET
    name = excluded.name, hidden = excluded.hidden, updated_at = excluded.updated_at, seq = excluded.seq
  WHERE excluded.updated_at > languages.updated_at`;

const PUSH_WORDS = `
  INSERT INTO words (user_id, id, language_id, word_a, word_b, created_at, updated_at, deleted, seq)
  SELECT ?1, value->>'id', value->>'languageId', value->>'wordA', value->>'wordB',
    value->>'createdAt', value->>'updatedAt', value->>'deleted', ${NEXT_SEQ}
  FROM json_each(?2) WHERE true
  ON CONFLICT (user_id, id) DO UPDATE SET
    language_id = excluded.language_id, word_a = excluded.word_a, word_b = excluded.word_b,
    updated_at = excluded.updated_at, deleted = excluded.deleted, seq = excluded.seq
  WHERE excluded.updated_at > words.updated_at`;

const PUSH_REVIEWS = `
  INSERT INTO reviews (user_id, id, word_id, language_id, reviewed_at, correct, close, seq)
  SELECT ?1, value->>'id', value->>'wordId', value->>'languageId', value->>'reviewedAt', value->>'correct',
    coalesce(value->>'close', 0), ${NEXT_SEQ}
  FROM json_each(?2) WHERE true
  ON CONFLICT (user_id, id) DO NOTHING`;

const PUSH_SETTINGS = `
  INSERT INTO settings (user_id, value, updated_at, seq)
  VALUES (?1, ?2, ?3, ${NEXT_SEQ})
  ON CONFLICT (user_id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, seq = excluded.seq
  WHERE excluded.updated_at > settings.updated_at`;

const pull = (table: string) => `SELECT * FROM ${table} WHERE user_id = ?1 AND seq > ?2 ORDER BY seq LIMIT ?3`;

/** Stops a device whose clock runs ahead from winning every future conflict. */
function capTimes(changes: Changes, now: number): Changes {
  const cap = (time: number) => Math.min(time, now);
  return {
    languages: changes.languages.map((l) => ({ ...l, updatedAt: cap(l.updatedAt) })),
    words: changes.words.map((w) => ({ ...w, createdAt: cap(w.createdAt), updatedAt: cap(w.updatedAt) })),
    reviews: changes.reviews.map((r) => ({ ...r, reviewedAt: cap(r.reviewedAt) })),
    settings: changes.settings && { ...changes.settings, updatedAt: cap(changes.settings.updatedAt) },
  };
}

/** Stores a user's changes and returns everything after their cursor, in one transaction. */
export async function syncUser(
  db: D1Database,
  userId: string,
  request: SyncRequest,
  now = Date.now(),
): Promise<SyncResponse> {
  const { languages, words, reviews, settings } = capTimes(request.changes, now);
  const statements: D1PreparedStatement[] = [];
  const add = (sql: string, ...params: (string | number)[]) => statements.push(db.prepare(sql).bind(userId, ...params));

  if (languages.length || words.length || reviews.length || settings) {
    add('INSERT INTO sync_state (user_id, seq) VALUES (?1, 1) ON CONFLICT (user_id) DO UPDATE SET seq = seq + 1');
    if (languages.length) add(PUSH_LANGUAGES, JSON.stringify(languages));
    if (words.length) add(PUSH_WORDS, JSON.stringify(words));
    if (reviews.length) add(PUSH_REVIEWS, JSON.stringify(reviews));
    if (settings) add(PUSH_SETTINGS, JSON.stringify(settings.value), settings.updatedAt);
  }

  const firstPull = statements.length;
  add('SELECT seq FROM sync_state WHERE user_id = ?1');
  for (const table of ['languages', 'words', 'reviews', 'settings']) {
    add(pull(table), request.cursor, PULL_PAGE_SIZE + 1);
  }

  const results = (await db.batch(statements)).slice(firstPull);
  const rows = <T>(index: number) => (results[index]?.results ?? []) as T[];

  const latest = rows<{ seq: number }>(0)[0]?.seq ?? 0;
  const pulled = {
    languages: rows<LanguageRow>(1),
    words: rows<WordRow>(2),
    reviews: rows<ReviewRow>(3),
    settings: rows<SettingsRow>(4),
  };

  // If a page is full, stop just before the first seq that may be incomplete.
  const cuts = Object.values(pulled).flatMap((list) => {
    const overflow = list[PULL_PAGE_SIZE];
    return overflow ? [overflow.seq - 1] : [];
  });
  const cursor = cuts.length ? Math.min(...cuts) : latest;
  const complete = <T extends { seq: number }>(list: T[]) => (cuts.length ? list.filter((r) => r.seq <= cursor) : list);
  const settingsRow = complete(pulled.settings)[0];

  return {
    cursor,
    hasMore: cuts.length > 0,
    changes: {
      languages: complete(pulled.languages).map((r) => ({
        id: r.id,
        name: r.name,
        hidden: r.hidden === 1,
        updatedAt: r.updated_at,
      })),
      words: complete(pulled.words).map((r) => ({
        id: r.id,
        languageId: r.language_id,
        wordA: r.word_a,
        wordB: r.word_b,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        deleted: r.deleted === 1,
      })),
      reviews: complete(pulled.reviews).map((r) => ({
        id: r.id,
        wordId: r.word_id,
        languageId: r.language_id,
        reviewedAt: r.reviewed_at,
        correct: r.correct === 1,
        close: r.close === 1,
      })),
      settings: settingsRow
        ? { value: normaliseSettings(JSON.parse(settingsRow.value)), updatedAt: settingsRow.updated_at }
        : null,
    },
  };
}
