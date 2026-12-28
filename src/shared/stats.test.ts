import { describe, expect, it } from 'vitest';
import { dailyStreak, easeFactor, memoryScore, reviewMetrics } from './stats';

const HOUR_MS = 3_600_000;
const NOW = new Date(2026, 5, 17, 15).getTime(); // A Wednesday.
const day = (offset: number, hour = 12) => new Date(2026, 5, 17 + offset, hour).getTime();
const at = (reviewedAt: number, correct = true) => ({ reviewedAt, correct });

describe('easeFactor', () => {
  it('is 1 without reviews', () => {
    expect(easeFactor([])).toBe(1);
  });

  it('assumes a 6-hour gap for a single correct review', () => {
    expect(easeFactor([at(NOW)])).toBe(11 * 3600);
  });

  it('adds 5 hours per recent success to the last gap, in any order', () => {
    const reviews = [at(NOW), at(NOW - 20 * HOUR_MS, false), at(NOW - 2 * HOUR_MS)];
    expect(easeFactor(reviews)).toBe(2 * 5 * 3600 + 2 * 3600);
  });

  it('is an hour plus 30 minutes per success after a mistake', () => {
    expect(easeFactor([at(NOW, false), at(NOW - HOUR_MS), at(NOW - 2 * HOUR_MS)])).toBe(2 * 1800 + 3600);
  });
});

describe('memoryScore', () => {
  it('falls as time passes', () => {
    expect(memoryScore(3600, NOW - HOUR_MS, NOW)).toBe(1);
    expect(memoryScore(3600, NOW - 2 * HOUR_MS, NOW)).toBe(0.5);
  });

  it('copes with no review, and with one in the future', () => {
    expect(memoryScore(1, null, NOW)).toBe(0);
    expect(memoryScore(1, NOW + HOUR_MS, NOW)).toBe(10);
  });
});

describe('dailyStreak', () => {
  const streak = (...times: number[]) => dailyStreak(times.map((time) => at(time)), NOW);

  it('counts days in a row up to today, once each', () => {
    expect(streak(day(0), day(0, 13), day(-1), day(-2))).toBe(3);
  });

  it('is not lost before the first review of the day', () => {
    expect(streak(day(-1), day(-2))).toBe(2);
  });

  it('ends at a gap', () => {
    expect(streak(day(0), day(-2))).toBe(1);
    expect(streak(day(-2))).toBe(0);
    expect(streak()).toBe(0);
  });

  it('survives both clock changes of the year', () => {
    // 400 days cover them in any time zone that has them.
    const days = Array.from({ length: 400 }, (_, i) => day(-i));
    expect(streak(...days)).toBe(400);
  });
});

it('counts words and reviews per period, with weeks starting on Monday', () => {
  const review = (wordId: string, reviewedAt: number) => ({ wordId, reviewedAt });
  const reviews = [
    review('a', day(0)),
    review('a', day(0, 13)),
    review('b', day(-2)), // Monday
    review('c', day(-3)), // Sunday
  ];
  expect(reviewMetrics(reviews, NOW)).toEqual({
    words: { today: 1, week: 2, total: 3 },
    reviews: { today: 2, week: 3, total: 4 },
  });
});
