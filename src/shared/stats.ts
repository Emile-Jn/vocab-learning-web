import { isDue, type Card } from './fsrs';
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

export interface PeriodCounts {
  today: number;
  week: number;
  total: number;
}

export interface ReviewMetrics {
  words: PeriodCounts;
  reviews: PeriodCounts;
}

export function reviewMetrics(reviews: readonly { wordId: string; reviewedAt: number }[], now: number): ReviewMetrics {
  const today = dayStart(now);
  const week = weekStart(now);
  const todays = reviews.filter((r) => r.reviewedAt >= today);
  const weeks = reviews.filter((r) => r.reviewedAt >= week);
  const unique = (list: readonly { wordId: string }[]) => new Set(list.map((r) => r.wordId)).size;
  return {
    words: { today: unique(todays), week: unique(weeks), total: unique(reviews) },
    reviews: { today: todays.length, week: weeks.length, total: reviews.length },
  };
}

export interface DayCount {
  /** When the day starts, in local time. */
  day: number;
  count: number;
}

/** Reviews on each day of the last weeks, from a Monday up to today. */
export function dailyCounts(reviews: readonly { reviewedAt: number }[], now: number, weeks: number): DayCount[] {
  const counts = new Map<number, number>();
  for (const { reviewedAt } of reviews) {
    const day = dayStart(reviewedAt);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  const days: DayCount[] = [];
  const today = dayStart(now);
  for (let day = dayStart(weekStart(now), -7 * (weeks - 1)); day <= today; day = dayStart(day, 1)) {
    days.push({ day, count: counts.get(day) ?? 0 });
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
