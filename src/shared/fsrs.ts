/**
 * FSRS (Free Spaced Repetition Scheduler) core, following the FSRS-6 reference
 * implementations (open-spaced-repetition/fsrs-rs and py-fsrs).
 *
 * The app only records right or wrong, mapped to the FSRS ratings 3 (Good) and
 * 1 (Again). Hard and Easy never occur, so their terms are left out. Hard means
 * remembered with effort, so it does not fit a wrong answer that came close: see
 * CLOSE_CREDIT.
 */

export type Weights = readonly number[];
export type Rating = 1 | 3;

export interface MemoryState {
  stability: number;
  difficulty: number;
}

export interface Card extends MemoryState {
  /** Time of the last review, or null for a new word. */
  lastReviewAt: number | null;
  reviewCount: number;
  correctCount: number;
}

export interface ReviewOutcome {
  reviewedAt: number;
  correct: boolean;
  /** True if the answer was wrong but close. Missing in reviews from before this was recorded. */
  close?: boolean;
}

/** Published FSRS-6 default parameters. */
export const DEFAULT_WEIGHTS: Weights = [
  0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483,
  0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542,
];

const STABILITY_MIN = 0.1;
const STABILITY_MAX = 36500;
const DIFFICULTY_MIN = 1;
const DIFFICULTY_MAX = 10;
export const DAY_MS = 86_400_000;

/** A word is due once its probability of recall falls below this. */
export const TARGET_RETENTION = 0.9;
/** How far a close miss lies from wrong (0) to right (1). An estimate, not fitted to data. */
export const CLOSE_CREDIT = 0.25;
/** Days ahead at which the gain from a review is measured. */
const PLANNING_HORIZON = 7;

export const NEW_CARD: Card = { stability: 0, difficulty: 0, lastReviewAt: null, reviewCount: 0, correctCount: 0 };

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
const at = (w: Weights, index: number) => w[index] ?? 0;
const curveFactor = (w: Weights) => Math.exp(Math.log(0.9) / -at(w, 20)) - 1;

/** Probability of recall after `days`. Equals 0.9 when `days` equals the stability. */
export function forgettingCurve(days: number, stability: number, w: Weights = DEFAULT_WEIGHTS): number {
  return Math.pow((days / stability) * curveFactor(w) + 1, -at(w, 20));
}

/** Days until the probability of recall falls to `desiredRetention`. */
export function nextInterval(stability: number, desiredRetention = TARGET_RETENTION, w: Weights = DEFAULT_WEIGHTS): number {
  return (stability / curveFactor(w)) * (Math.pow(desiredRetention, -1 / at(w, 20)) - 1);
}

function initialDifficulty(rating: number, w: Weights): number {
  return at(w, 4) - Math.exp(at(w, 5) * (rating - 1)) + 1;
}

function firstState(rating: Rating, w: Weights): MemoryState {
  return {
    stability: clamp(at(w, rating - 1), STABILITY_MIN, STABILITY_MAX),
    difficulty: clamp(initialDifficulty(rating, w), DIFFICULTY_MIN, DIFFICULTY_MAX),
  };
}

/** The memory state after one review. Pass null as the state for a word's first review. */
export function step(state: MemoryState | null, days: number, rating: Rating, w: Weights = DEFAULT_WEIGHTS): MemoryState {
  if (!state) return firstState(rating, w);

  const s = clamp(state.stability, STABILITY_MIN, STABILITY_MAX);
  const d = clamp(state.difficulty, DIFFICULTY_MIN, DIFFICULTY_MAX);

  let stability: number;
  if (days < 1) {
    // Repeats within a day follow the short-term formula, as in the reference implementations.
    const increase = Math.exp(at(w, 17) * (rating - 3 + at(w, 18))) * Math.pow(s, -at(w, 19));
    stability = s * (rating === 3 ? Math.max(increase, 1) : increase);
  } else {
    const recall = forgettingCurve(days, s, w);
    if (rating === 3) {
      stability =
        s *
        (1 + Math.exp(at(w, 8)) * (11 - d) * Math.pow(s, -at(w, 9)) * (Math.exp((1 - recall) * at(w, 10)) - 1));
    } else {
      const afterLapse =
        at(w, 11) *
        Math.pow(d, -at(w, 12)) *
        (Math.pow(s + 1, at(w, 13)) - 1) *
        Math.exp((1 - recall) * at(w, 14));
      stability = Math.min(afterLapse, s / Math.exp(at(w, 17) * at(w, 18)));
    }
  }

  const change = -at(w, 6) * (rating - 3);
  const damped = d + ((10 - d) * change) / 9;
  const difficulty = at(w, 7) * (initialDifficulty(4, w) - damped) + damped;

  return {
    stability: clamp(stability, STABILITY_MIN, STABILITY_MAX),
    difficulty: clamp(difficulty, DIFFICULTY_MIN, DIFFICULTY_MAX),
  };
}

/** The memory state after a review, where a close miss does less damage than a plain one. */
export function stepOutcome(
  state: MemoryState | null,
  days: number,
  { correct, close }: Pick<ReviewOutcome, 'correct' | 'close'>,
  w: Weights = DEFAULT_WEIGHTS,
): MemoryState {
  if (correct) return step(state, days, 3, w);
  const wrong = step(state, days, 1, w);
  if (!close) return wrong;
  const right = step(state, days, 3, w);
  return {
    // Stability spans orders of magnitude, so it is mixed by ratio.
    stability: wrong.stability * Math.pow(right.stability / wrong.stability, CLOSE_CREDIT),
    difficulty: wrong.difficulty + (right.difficulty - wrong.difficulty) * CLOSE_CREDIT,
  };
}

const daysSince = (from: number, to: number) => Math.max(0, (to - from) / DAY_MS);

/** Works out a word's memory state from its reviews, in any order. */
export function cardFromReviews(reviews: readonly ReviewOutcome[], w: Weights = DEFAULT_WEIGHTS): Card {
  let state: MemoryState | null = null;
  let lastReviewAt: number | null = null;
  let correctCount = 0;
  for (const review of [...reviews].sort((a, b) => a.reviewedAt - b.reviewedAt)) {
    const days = lastReviewAt === null ? 0 : daysSince(lastReviewAt, review.reviewedAt);
    state = stepOutcome(state, days, review, w);
    lastReviewAt = review.reviewedAt;
    if (review.correct) correctCount++;
  }
  return state ? { ...state, lastReviewAt, reviewCount: reviews.length, correctCount } : NEW_CARD;
}

/** Current probability of recall, or null for a word that was never reviewed. */
export function retention(card: Card, now: number, w: Weights = DEFAULT_WEIGHTS): number | null {
  if (card.lastReviewAt === null) return null;
  return forgettingCurve(daysSince(card.lastReviewAt, now), card.stability, w);
}

/** Whether a word seen before is no longer known well enough. New words are not due. */
export function isDue(card: Card, now: number, w: Weights = DEFAULT_WEIGHTS): boolean {
  const recall = retention(card, now, w);
  return recall !== null && recall < TARGET_RETENTION;
}

/**
 * How much a review now would raise the probability of recall a week from now.
 * Among words seen before, it is highest for forgotten ones and lowest for solid
 * ones. New words always score high, so quizzes don't compare them with the rest.
 */
export function reviewPriority(card: Card, now: number, w: Weights = DEFAULT_WEIGHTS): number {
  if (card.lastReviewAt === null) return forgettingCurve(PLANNING_HORIZON, firstState(3, w).stability, w);
  const elapsed = daysSince(card.lastReviewAt, now);
  const recall = forgettingCurve(elapsed, card.stability, w);
  const withoutReview = forgettingCurve(elapsed + PLANNING_HORIZON, card.stability, w);
  const withReview =
    recall * forgettingCurve(PLANNING_HORIZON, step(card, elapsed, 3, w).stability, w) +
    (1 - recall) * forgettingCurve(PLANNING_HORIZON, step(card, elapsed, 1, w).stability, w);
  return withReview - withoutReview;
}
