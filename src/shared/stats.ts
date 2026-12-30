import { cardFromReviews, DAY_MS, isDue, type Card, type ReviewOutcome } from './fsrs';
import { WEIGHTS } from './weights';

function dayStart(time: number, offsetDays = 0): number {
  const date = new Date(time);
  // Going through the calendar keeps this right on days that are 23 or 25 hours long.
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offsetDays).getTime();
}

function weekStart(time: number): number {
  const day = new Date(time).getDay();
  return dayStart(time, day === 0 ? -6 : 1 - day);
}

export const weekAgo = (time: number) => time - 7 * DAY_MS;

/** Days in a row with a review, ending today, or yesterday if today has none yet. */
export function dailyStreak(reviews: readonly { reviewedAt: number }[], now: number): number {
  const days = new Set(reviews.map((r) => dayStart(r.reviewedAt)));
  let offset = days.has(dayStart(now)) ? 0 : -1;
  let streak = 0;
  while (days.has(dayStart(now, offset))) {
    streak++;
    offset--;
  }
  return streak;
}

/** Beyond this, the time between two reviews counts as a break. */
const BREAK_FROM_MS = 90_000;
/** Time for a review after a break. Half of all words take less than this, going by real reviews. */
const TYPICAL_REVIEW_MS = 7_000;

export type Timed<T> = T & {
  /** Estimated time spent, in milliseconds. */
  duration: number;
};

/**
 * Adds how long each review took: the time since the one before, in any language.
 * After a break nobody knows when the user came back, so it counts as a typical one.
 */
export function timeReviews<T extends { reviewedAt: number }>(reviews: readonly T[]): Timed<T>[] {
  const sorted = [...reviews].sort((a, b) => a.reviewedAt - b.reviewedAt);
  return sorted.map((review, i) => {
    const gap = review.reviewedAt - (sorted[i - 1]?.reviewedAt ?? -Infinity);
    return { ...review, duration: gap > BREAK_FROM_MS ? TYPICAL_REVIEW_MS : gap };
  });
}

const totalDuration = (reviews: readonly { duration: number }[]) => reviews.reduce((sum, r) => sum + r.duration, 0);

export interface PeriodCounts {
  today: number;
  yesterday: number;
  /** The last 7 days, to the minute, so that there is always a full period to compare. */
  week: number;
  /** The 7 days before those. */
  weekBefore: number;
  total: number;
}

export interface ReviewMetrics {
  words: PeriodCounts;
  reviews: PeriodCounts;
  /** In milliseconds. */
  time: PeriodCounts;
}

export function reviewMetrics(
  reviews: readonly Timed<{ wordId: string; reviewedAt: number }>[],
  now: number,
): ReviewMetrics {
  const between = (from: number, to = Infinity) => reviews.filter((r) => r.reviewedAt >= from && r.reviewedAt < to);
  const today = dayStart(now);
  const week = weekAgo(now);
  const periods = {
    today: between(today),
    yesterday: between(dayStart(now, -1), today),
    week: between(week),
    weekBefore: between(weekAgo(week), week),
    total: reviews,
  };
  const count = (measure: (list: typeof reviews) => number): PeriodCounts => ({
    today: measure(periods.today),
    yesterday: measure(periods.yesterday),
    week: measure(periods.week),
    weekBefore: measure(periods.weekBefore),
    total: measure(periods.total),
  });
  return {
    words: count((list) => new Set(list.map((r) => r.wordId)).size),
    reviews: count((list) => list.length),
    time: count(totalDuration),
  };
}

export type Trend = 'up' | 'down' | 'same';

/** Up to this share of the earlier amount, a difference counts as none. */
const SAME_WITHIN = 0.05;

/** How an amount compares with an earlier one, or null if there is nothing to compare. */
export function trend(current: number, before: number): Trend | null {
  if (!current && !before) return null;
  if (Math.abs(current - before) <= before * SAME_WITHIN) return 'same';
  return current > before ? 'up' : 'down';
}

export interface DayCount {
  /** When the day starts, in local time. */
  day: number;
  count: number;
  /** Time spent, in milliseconds. */
  duration: number;
}

/** Reviews on each day of the last weeks, from a Monday up to today. */
export function dailyCounts(
  reviews: readonly Timed<{ reviewedAt: number }>[],
  now: number,
  weeks: number,
): DayCount[] {
  const byDay = new Map<number, DayCount>();
  for (const { reviewedAt, duration } of reviews) {
    const day = dayStart(reviewedAt);
    const before = byDay.get(day);
    byDay.set(day, { day, count: (before?.count ?? 0) + 1, duration: (before?.duration ?? 0) + duration });
  }
  const days: DayCount[] = [];
  const today = dayStart(now);
  for (let day = dayStart(weekStart(now), -7 * (weeks - 1)); day <= today; day = dayStart(day, 1)) {
    days.push(byDay.get(day) ?? { day, count: 0, duration: 0 });
  }
  return days;
}

/** Reviews in a day from which each colour starts. A quiz has 20 words unless changed in the settings. */
const ACTIVITY_FROM = [1, 20, 40, 80];

/**
 * How busy a day was, from 0 for no reviews to 4. The steps are fixed, because
 * next to the busiest day so far, one huge day would make all others look idle.
 */
export function activityLevel(count: number): number {
  return ACTIVITY_FROM.filter((from) => count >= from).length;
}

/** From best known to never asked. */
export const KNOWLEDGE_LEVELS = ['known', 'familiar', 'shaky', 'unseen'] as const;
export type KnowledgeLevel = (typeof KNOWLEDGE_LEVELS)[number];

/** Stability in days from which a word counts as familiar, and as well known. */
const FAMILIAR_FROM = 7;
const KNOWN_FROM = 30;

/**
 * How firmly a word is known. This goes by stability and not by the current
 * probability of recall, which is near 100% for any word just after a review.
 */
export function knowledgeLevel(card: Card): KnowledgeLevel {
  if (card.lastReviewAt === null) return 'unseen';
  if (card.stability >= KNOWN_FROM) return 'known';
  return card.stability >= FAMILIAR_FROM ? 'familiar' : 'shaky';
}

export interface KnowledgeCounts {
  levels: Record<KnowledgeLevel, number>;
  /** Words to repeat now, whatever their level. */
  due: number;
}

export function knowledgeCounts(cards: readonly Card[], now: number): KnowledgeCounts {
  const levels = { known: 0, familiar: 0, shaky: 0, unseen: 0 };
  let due = 0;
  for (const card of cards) {
    levels[knowledgeLevel(card)]++;
    if (isDue(card, now, WEIGHTS)) due++;
  }
  return { levels, due };
}

export interface WordHistory {
  card: Card;
  reviews: readonly ReviewOutcome[];
}

/**
 * How many more or fewer words each level has than at an earlier time. This follows
 * the words there are now, so adding or deleting some is no change by itself.
 */
export function knowledgeChanges(words: readonly WordHistory[], since: number): Record<KnowledgeLevel, number> {
  const changes = { known: 0, familiar: 0, shaky: 0, unseen: 0 };
  for (const { card, reviews } of words) {
    // Only a review changes the level of a word.
    if (card.lastReviewAt === null || card.lastReviewAt < since) continue;
    const earlier = reviews.filter((r) => r.reviewedAt < since);
    changes[knowledgeLevel(cardFromReviews(earlier, WEIGHTS))]--;
    changes[knowledgeLevel(card)]++;
  }
  return changes;
}
