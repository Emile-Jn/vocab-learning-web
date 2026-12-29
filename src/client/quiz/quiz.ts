import { isDue, reviewPriority, type Card } from '../../shared/fsrs';
import type { Word } from '../../shared/types';
import { WEIGHTS } from '../../shared/weights';

export interface QuizItem {
  wordId: string;
  /** True once the word has had its one logged outcome in this quiz. */
  logged: boolean;
  /** True if the answer was shown for this appearance of the word. */
  hinted: boolean;
  /** True if the word had never been reviewed when the quiz started. */
  isNew: boolean;
  /** Set once a guess came close to the answer. */
  close?: true;
}

export interface Quiz {
  languageId: string;
  /** The first item is the one being asked. An empty queue means the quiz is finished. */
  queue: readonly QuizItem[];
  total: number;
  completed: number;
  /** Words answered correctly without ever seeing the answer. */
  score: number;
  /** While the answer is visible, the time at which it disappears, or `continue` if the user decides. */
  hintUntil: number | 'continue' | null;
}

/** The quiz after an action, and the outcome to log for the current word, if any. */
export interface QuizStep {
  quiz: Quiz;
  log: { wordId: string; correct: boolean; close: boolean } | null;
}

export type Random = () => number;

export function shuffle<T>(items: readonly T[], random: Random = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j] as T, result[i] as T];
  }
  return result;
}

/**
 * The words to ask now: first those that are due, then new ones, so new words only
 * come once the known ones are solid. If both run out, words that are not due yet
 * fill the quiz. Each group starts with the words that gain most from a review, and
 * words of equal value are mixed.
 */
export function selectWords(
  words: readonly Word[],
  cardFor: (wordId: string) => Card,
  options: { now: number; size: number },
  random: Random = Math.random,
): Word[] {
  const { now, size } = options;
  const group = (card: Card) => (isDue(card, now, WEIGHTS) ? 0 : card.lastReviewAt === null ? 1 : 2);
  return shuffle(words, random)
    .map((word) => {
      const card = cardFor(word.id);
      return { word, group: group(card), priority: reviewPriority(card, now, WEIGHTS) };
    })
    .sort((a, b) => a.group - b.group || b.priority - a.priority)
    .slice(0, size)
    .map(({ word }) => word);
}

export function createQuiz(
  languageId: string,
  words: readonly Word[],
  isNew: (wordId: string) => boolean,
  random: Random = Math.random,
): Quiz {
  return {
    languageId,
    queue: shuffle(words, random).map((word) => ({
      wordId: word.id,
      logged: false,
      hinted: false,
      isNew: isNew(word.id),
    })),
    total: words.length,
    completed: 0,
    score: 0,
    hintUntil: null,
  };
}

/** The user typed the right answer. */
export function answerCorrectly(quiz: Quiz): QuizStep {
  const [current, ...rest] = quiz.queue;
  if (!current || quiz.hintUntil !== null) return { quiz, log: null };
  // A hinted word comes back later, so it only counts as completed then.
  const firstTry = !current.logged && !current.hinted;
  return {
    quiz: {
      ...quiz,
      queue: rest,
      completed: quiz.completed + (current.hinted ? 0 : 1),
      score: quiz.score + (firstTry ? 1 : 0),
    },
    log: firstTry ? { wordId: current.wordId, correct: true, close: false } : null,
  };
}

/** The user's guess came close. This only matters if they end up asking for the answer. */
export function noteCloseGuess(quiz: Quiz): Quiz {
  const [current, ...rest] = quiz.queue;
  if (!current || current.logged || current.close || quiz.hintUntil !== null) return quiz;
  return { ...quiz, queue: [{ ...current, close: true }, ...rest] };
}

/**
 * The user asked to see the answer. The word returns `spacing` words later. The
 * answer disappears at `visibleUntil`, or for a new word when the user continues.
 */
export function showAnswer(quiz: Quiz, spacing: number, visibleUntil: number): QuizStep {
  const [current, ...rest] = quiz.queue;
  if (!current || quiz.hintUntil !== null) return { quiz, log: null };
  const hintUntil = current.isNew ? 'continue' : visibleUntil;
  if (current.hinted) return { quiz: { ...quiz, hintUntil }, log: null };

  const queue = [{ ...current, logged: true, hinted: true }, ...rest];
  queue.splice(Math.max(1, spacing), 0, { ...current, logged: true, hinted: false });
  return {
    quiz: { ...quiz, queue, hintUntil },
    log: current.logged ? null : { wordId: current.wordId, correct: false, close: current.close ?? false },
  };
}

export const hideAnswer = (quiz: Quiz): Quiz => ({ ...quiz, hintUntil: null });

/** Drops words that were deleted while the quiz was open. */
export function removeMissing(quiz: Quiz, exists: (wordId: string) => boolean): Quiz {
  const missing = new Set(quiz.queue.map((item) => item.wordId).filter((id) => !exists(id)));
  if (!missing.size) return quiz;
  return {
    ...quiz,
    queue: quiz.queue.filter((item) => !missing.has(item.wordId)),
    total: quiz.total - missing.size,
    hintUntil: missing.has(quiz.queue[0]?.wordId ?? '') ? null : quiz.hintUntil,
  };
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

const storageKey = (owner: string) => `vocablearning.quiz.${owner}`;

export function saveQuiz(owner: string, quiz: Quiz | null): void {
  try {
    if (quiz?.queue.length) localStorage.setItem(storageKey(owner), JSON.stringify(quiz));
    else localStorage.removeItem(storageKey(owner));
  } catch (error) {
    console.warn('Could not save the quiz', error);
  }
}

export function loadQuiz(owner: string): Quiz | null {
  try {
    const quiz = JSON.parse(localStorage.getItem(storageKey(owner)) ?? 'null') as Quiz | null;
    const valid =
      quiz &&
      typeof quiz.languageId === 'string' &&
      Array.isArray(quiz.queue) &&
      (quiz.queue as readonly (QuizItem | null)[]).every((item) => typeof item?.wordId === 'string') &&
      [quiz.total, quiz.completed, quiz.score].every(isNumber) &&
      (quiz.hintUntil === null || quiz.hintUntil === 'continue' || isNumber(quiz.hintUntil));
    return valid && quiz.queue.length ? quiz : null;
  } catch {
    return null;
  }
}
