import { env, exports } from 'cloudflare:workers';
import { DEFAULT_SETTINGS } from '../src/shared/limits.ts';
import type { Changes, Language, Review, Word } from '../src/shared/types.ts';

export const ORIGIN = 'http://localhost:5173';

export const call = (path: string, init: RequestInit = {}) =>
  exports.default.fetch(new Request(ORIGIN + path, { redirect: 'manual', ...init }));

export const postJson = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  call(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, ...headers },
    body: JSON.stringify(body),
  });

/** The cookies a response sets, ready to send back. */
export const cookiesFrom = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ');

export async function createUser(id: string) {
  await env.DB.prepare(
    `INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?1, ?1, ?1 || '@example.test', 1, 0, 0)`,
  )
    .bind(id)
    .run();
  return id;
}

export const changes = (partial: Partial<Changes> = {}): Changes => ({
  languages: [],
  words: [],
  reviews: [],
  settings: null,
  ...partial,
});

export const language = (partial: Partial<Language> = {}): Language => ({
  id: 'deutsch',
  name: 'Deutsch',
  hidden: false,
  updatedAt: 1000,
  ...partial,
});

export const word = (partial: Partial<Word> = {}): Word => ({
  id: 'w1',
  languageId: 'deutsch',
  wordA: 'la maison',
  wordB: 'das Haus',
  createdAt: 1000,
  updatedAt: 1000,
  deleted: false,
  ...partial,
});

export const review = (partial: Partial<Review> = {}): Review => ({
  id: 'r1',
  wordId: 'w1',
  languageId: 'deutsch',
  reviewedAt: 2000,
  correct: true,
  close: false,
  ...partial,
});

export const settingsRecord = (updatedAt: number, listSize = 20) => ({
  value: { ...DEFAULT_SETTINGS, listSize },
  updatedAt,
});
