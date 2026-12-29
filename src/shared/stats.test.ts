import { describe, expect, it } from 'vitest';
import { DAY_MS, NEW_CARD, type Card } from './fsrs';
import { activityLevel, dailyCounts, dailyStreak, knowledgeCounts, knowledgeLevel, reviewMetrics } from './stats';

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

describe('dailyCounts', () => {
  const counts = (weeks: number, ...times: number[]) =>
    dailyCounts(times.map((reviewedAt) => ({ reviewedAt })), NOW, weeks);

  it('has every day from a Monday up to today, and nothing outside', () => {
    const days = counts(2, day(0), day(0, 0), day(-1, 23), day(-9), day(-10), day(1));
    expect(days.map((d) => d.count)).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 1, 2]);
    expect(days[0]?.day).toBe(day(-9, 0));
    expect(days.at(-1)?.day).toBe(day(0, 0));
  });

  it('has each day once, also when the clock changes', () => {
    const days = counts(60);
    expect(days).toHaveLength(59 * 7 + 3);
    expect(days.every((d, i) => d.day === day(i - days.length + 1, 0))).toBe(true);
  });
});

it('has fixed steps for how busy a day was', () => {
  expect([0, 1, 19, 20, 39, 40, 79, 80, 500].map(activityLevel)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
});

describe('knowledge levels', () => {
  const card = (stability: number, daysAgo = 0): Card => ({
    ...NEW_CARD,
    stability,
    difficulty: 5,
    lastReviewAt: NOW - daysAgo * DAY_MS,
    reviewCount: 1,
  });

  it('go by how long a word will be remembered', () => {
    expect(knowledgeLevel(NEW_CARD)).toBe('unseen');
    expect(knowledgeLevel(card(6.9))).toBe('shaky');
    expect(knowledgeLevel(card(7))).toBe('familiar');
    expect(knowledgeLevel(card(29.9))).toBe('familiar');
    expect(knowledgeLevel(card(30))).toBe('known');
  });

  it('are counted once per word, with due words apart', () => {
    const cards = [NEW_CARD, NEW_CARD, card(1), card(1, 2), card(10), card(50), card(50, 60)];
    expect(knowledgeCounts(cards, NOW)).toEqual({ levels: { known: 2, familiar: 1, shaky: 2, unseen: 2 }, due: 2 });
  });
});
