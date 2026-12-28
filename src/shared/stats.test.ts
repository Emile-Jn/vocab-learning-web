import { describe, expect, it } from 'vitest';
import { dailyStreak, reviewMetrics } from './stats';

const NOW = new Date(2026, 5, 17, 15).getTime(); // A Wednesday.
const day = (offset: number, hour = 12) => new Date(2026, 5, 17 + offset, hour).getTime();

describe('dailyStreak', () => {
  const streak = (...times: number[]) => dailyStreak(times.map((reviewedAt) => ({ reviewedAt })), NOW);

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
