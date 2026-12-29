import { nextInterval, retention, reviewPriority, TARGET_RETENTION } from '../../shared/fsrs';
import type { Review, Word } from '../../shared/types';
import { WEIGHTS } from '../../shared/weights';
import { cardOf, type VocabState } from './store';

function exportWord(state: VocabState, word: Word, now: number) {
  const card = cardOf(state, word.id);
  const reviewed = card.lastReviewAt !== null;
  return {
    id: word.id,
    wordA: word.wordA,
    wordB: word.wordB,
    totalAttempts: card.reviewCount,
    correctCount: card.correctCount,
    stability: card.stability,
    difficulty: card.difficulty,
    retrievability: retention(card, now, WEIGHTS) ?? 0,
    fsrsPriority: reviewPriority(card, now, WEIGHTS),
    dueDays: reviewed ? nextInterval(card.stability, TARGET_RETENTION, WEIGHTS) : null,
    lastReview: card.lastReviewAt === null ? null : new Date(card.lastReviewAt).toISOString(),
    reps: card.reviewCount,
    lapses: card.reviewCount - card.correctCount,
  };
}

const exportReview = (review: Review) => ({
  id: review.id,
  wordID: review.wordId,
  dateTime: new Date(review.reviewedAt).toISOString(),
  wasCorrect: review.correct,
  wasClose: review.close ?? false,
});

const wordsOf = (state: VocabState, languageId: string, now: number) =>
  (state.words.get(languageId) ?? []).map((word) => exportWord(state, word, now));

const toJson = (value: unknown) => JSON.stringify(value, null, 2);

export const wordsToJson = (state: VocabState, languageId: string, now: number) =>
  toJson(wordsOf(state, languageId, now));

/** One line per word. A cell that starts with a quote is quoted, so that it isn't mistaken for a quoted cell. */
const tsvCell = (value: unknown) => {
  const text = String(value).replace(/[\t\r\n]+/g, ' ');
  return text.startsWith('"') ? `"${text.replaceAll('"', '""')}"` : text;
};

export function wordsToTsv(state: VocabState, languageId: string, now: number): string {
  const columns = [
    'id',
    'wordA',
    'wordB',
    'totalAttempts',
    'correctCount',
    'stability',
    'difficulty',
    'retrievability',
  ] as const;
  const rows = wordsOf(state, languageId, now).map((word) =>
    columns.map((column) => tsvCell(word[column])).join('\t'),
  );
  return [columns.join('\t'), ...rows, ''].join('\n');
}

export const reviewsToJson = (reviews: readonly Review[]) => toJson(reviews.map(exportReview));

export const reviewsToCsv = (reviews: readonly Review[]) =>
  [
    'wordID,dateTime,wasCorrect,wasClose',
    ...reviews.map(exportReview).map((r) => `${r.wordID},${r.dateTime},${r.wasCorrect},${r.wasClose}`),
    '',
  ].join('\n');

/** Everything, in the format that the import and scripts/trainFsrs.ts read. */
export function backupToJson(state: VocabState, now: number): string {
  const names = (hidden: boolean) => state.languages.filter((l) => l.hidden === hidden).map((l) => l.name);
  return toJson({
    languages: names(false),
    hiddenLanguages: names(true),
    words: Object.fromEntries(state.languages.map((l) => [l.name, wordsOf(state, l.id, now)])),
    logs: Object.fromEntries(state.languages.map((l) => [l.name, (state.reviews.get(l.id) ?? []).map(exportReview)])),
  });
}

export function download(filename: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
