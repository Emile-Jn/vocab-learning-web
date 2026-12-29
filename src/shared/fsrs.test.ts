import { describe, expect, it } from 'vitest';
import {
  cardFromReviews,
  CLOSE_CREDIT,
  DAY_MS,
  DEFAULT_WEIGHTS,
  forgettingCurve,
  isDue,
  NEW_CARD,
  nextInterval,
  retention,
  reviewPriority,
  step,
  stepOutcome,
  type Card,
} from './fsrs';
import { WEIGHTS } from './weights';

const NOW = Date.UTC(2026, 5, 1);
const reviewsAt = (days: number[], correct: boolean[]) =>
  days.map((day, i) => ({ reviewedAt: NOW + day * DAY_MS, correct: correct[i] ?? true }));
const card = (partial: Partial<Card>): Card => ({ ...NEW_CARD, reviewCount: 5, ...partial });

describe('forgetting curve', () => {
  it('is 1 at first, 0.9 at the stability, and keeps falling', () => {
    expect(forgettingCurve(0, 5)).toBeCloseTo(1, 6);
    expect(forgettingCurve(5, 5)).toBeCloseTo(0.9, 6);
    expect(forgettingCurve(20, 5)).toBeLessThan(0.9);
  });

  it('has nextInterval as its inverse', () => {
    expect(nextInterval(10, 0.9)).toBeCloseTo(10, 6);
    expect(forgettingCurve(nextInterval(10, 0.8), 10)).toBeCloseTo(0.8, 6);
  });
});

describe('memory state', () => {
  it('matches the reference implementation', () => {
    // From the fsrs-rs test suite: ratings 1,3,3,3,3,3 after 0,0,1,3,8,21 days.
    const reviews = reviewsAt([0, 0, 1, 4, 12, 33], [false, true, true, true, true, true]);
    const result = cardFromReviews(reviews);
    expect(result.stability).toBeCloseTo(53.62691, 2);
    expect(result.difficulty).toBeCloseTo(6.3574867, 2);
    expect(result).toMatchObject({ reviewCount: 6, correctCount: 5, lastReviewAt: reviews[5]?.reviewedAt });
  });

  it('does not depend on the order of the reviews', () => {
    const reviews = reviewsAt([0, 2, 9], [true, false, true]);
    expect(cardFromReviews([...reviews].reverse())).toEqual(cardFromReviews(reviews));
  });

  it('gives a new card for no reviews', () => {
    expect(cardFromReviews([])).toBe(NEW_CARD);
  });

  it('grows after a success and shrinks after a failure', () => {
    const state = { stability: 10, difficulty: 5 };
    expect(step(state, 3, 3).stability).toBeGreaterThan(10);
    expect(step(state, 3, 1).stability).toBeLessThan(10);
  });

  it('treats every repeat within a day as short-term', () => {
    const state = { stability: 10, difficulty: 5 };
    expect(step(state, 0.5, 1)).toEqual(step(state, 0, 1));
    expect(step(state, 1.5, 1)).not.toEqual(step(state, 0, 1));
  });
});

describe('a close miss', () => {
  const close = { correct: false, close: true };
  const states = [null, ...[0.5, 3, 10, 100].map((stability) => ({ stability, difficulty: 5 }))];

  it.each(states)('lies between wrong and right, nearer to wrong, from %j', (state) => {
    for (const days of [0, 1, 10, 200]) {
      const [wrong, middle, right] = [step(state, days, 1), stepOutcome(state, days, close), step(state, days, 3)];
      const share = Math.log(middle.stability / wrong.stability) / Math.log(right.stability / wrong.stability);
      expect(share).toBeCloseTo(CLOSE_CREDIT, 6);
      expect(middle.difficulty).toBeLessThan(wrong.difficulty);
      expect(middle.difficulty).toBeGreaterThan((wrong.difficulty + right.difficulty) / 2);
    }
  });

  it('still shortens the interval of a word reviewed when due', () => {
    const state = { stability: 10, difficulty: 5 };
    expect(stepOutcome(state, 10, close).stability).toBeCloseTo(3.05, 2);
    expect(stepOutcome(state, 10, close).difficulty).toBeCloseTo(7.5, 1);
  });

  it('counts as a miss, and changes nothing for a right answer', () => {
    expect(cardFromReviews([{ reviewedAt: NOW, ...close }])).toMatchObject({ reviewCount: 1, correctCount: 0 });
    const right = { reviewedAt: NOW, correct: true };
    expect(cardFromReviews([{ ...right, close: true }])).toEqual(cardFromReviews([right]));
  });
});

describe('review priority', () => {
  const priority = (partial: Partial<Card>, daysAgo: number) =>
    reviewPriority(card({ ...partial, lastReviewAt: NOW - daysAgo * DAY_MS }), NOW);

  it('ranks forgotten words above fading ones, and those above solid ones', () => {
    const forgotten = priority({ stability: 1.2, difficulty: 9 }, 60);
    const fading = priority({ stability: 12, difficulty: 5 }, 10);
    const solid = priority({ stability: 200, difficulty: 2 }, 1);
    expect(forgotten).toBeGreaterThan(fading);
    expect(fading).toBeGreaterThan(solid);
  });
});

describe('due words', () => {
  // Recall is 90% when as many days have passed as the stability.
  const dueAfter = (days: number) => isDue(card({ stability: 10, difficulty: 5, lastReviewAt: NOW - days * DAY_MS }), NOW);

  it('are those whose recall fell below 90%', () => {
    expect(dueAfter(9.9)).toBe(false);
    expect(dueAfter(10.1)).toBe(true);
  });

  it('do not include new words', () => {
    expect(isDue(NEW_CARD, NOW)).toBe(false);
  });
});

it('has no retention for a word that was never reviewed', () => {
  expect(retention(NEW_CARD, NOW)).toBeNull();
});

it('uses a complete set of weights', () => {
  expect(WEIGHTS).toHaveLength(DEFAULT_WEIGHTS.length);
});
