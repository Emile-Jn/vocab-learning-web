import { cleanText } from '../../shared/limits';
import type { Changes, Language, Review, Word } from '../../shared/types';

export interface MergeTarget {
  languages: ReadonlyMap<string, Language>;
  words: ReadonlyMap<string, Word>;
  reviews: ReadonlyMap<string, Review>;
}

export interface MergeResult {
  changes: Changes;
  added: number;
  updated: number;
  /** Words that were already there. */
  skipped: number;
  reviewsAdded: number;
}

const pairKey = (languageId: string, wordA: string, wordB: string) =>
  JSON.stringify([languageId, cleanText(wordA), cleanText(wordB)]);

/**
 * Works out what to store to add `incoming` to existing data. Used for file
 * imports, backups, and moving guest data into an account.
 *
 * Words match by ID, or by having exactly the same two sides; a review of a
 * word that matched by its sides is moved to the word that is kept.
 *
 * @param prefer which version of a word with the same ID to keep
 */
export function mergeData(
  target: MergeTarget,
  incoming: Changes,
  prefer: 'incoming' | 'newest',
  now: number,
): MergeResult {
  const changes: Changes = { languages: [], words: [], reviews: [], settings: null };
  let added = 0;
  let updated = 0;
  let skipped = 0;

  for (const language of incoming.languages) {
    const existing = target.languages.get(language.id);
    if (!existing) changes.languages.push(language);
    else if (existing.hidden && !language.hidden) {
      changes.languages.push({ ...existing, hidden: false, updatedAt: Math.max(now, existing.updatedAt + 1) });
    }
  }

  const byPair = new Map<string, string>();
  for (const word of target.words.values()) {
    if (!word.deleted) byPair.set(pairKey(word.languageId, word.wordA, word.wordB), word.id);
  }

  const keptId = new Map<string, string>();
  const taken = new Set<string>();
  for (const word of incoming.words) {
    const existing = target.words.get(word.id);
    if (existing?.languageId === word.languageId) {
      const same = existing.wordA === word.wordA && existing.wordB === word.wordB && existing.deleted === word.deleted;
      if (same || (prefer === 'newest' && existing.updatedAt >= word.updatedAt)) {
        skipped++;
        continue;
      }
      changes.words.push({
        ...word,
        createdAt: existing.createdAt,
        updatedAt: Math.max(prefer === 'incoming' ? now : word.updatedAt, existing.updatedAt + 1),
      });
      taken.add(word.id);
      if (!word.deleted) byPair.set(pairKey(word.languageId, word.wordA, word.wordB), word.id);
      updated++;
      continue;
    }

    if (word.deleted) continue;

    const key = pairKey(word.languageId, word.wordA, word.wordB);
    const twin = byPair.get(key);
    if (twin !== undefined) {
      keptId.set(word.id, twin);
      skipped++;
      continue;
    }
    // The ID may already belong to a word in another language, or appear twice in the file.
    const id = existing || taken.has(word.id) ? crypto.randomUUID() : word.id;
    if (id !== word.id) keptId.set(word.id, id);
    taken.add(id);
    changes.words.push({ ...word, id });
    byPair.set(key, id);
    added++;
  }

  const seenReviews = new Set<string>();
  for (const review of incoming.reviews) {
    if (target.reviews.has(review.id) || seenReviews.has(review.id)) continue;
    seenReviews.add(review.id);
    changes.reviews.push({ ...review, wordId: keptId.get(review.wordId) ?? review.wordId });
  }

  return { changes, added, updated, skipped, reviewsAdded: changes.reviews.length };
}
