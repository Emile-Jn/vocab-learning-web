import type { ReviewOutcome } from './fsrs.ts';

const HOUR = 3600;

/** Older, simpler spacing measure (in seconds), kept because the memory score and exports use it. */
export function easeFactor(reviews: readonly ReviewOutcome[]): number {
  const newestFirst = [...reviews].sort((a, b) => b.reviewedAt - a.reviewedAt);
  const [latest, previous] = newestFirst;
  if (!latest) return 1;
  if (!latest.correct) return newestFirst.filter((r) => r.correct).length * 0.5 * HOUR + HOUR;

  const firstWrong = newestFirst.findIndex((r) => !r.correct);
  const streak = firstWrong === -1 ? newestFirst.length : firstWrong;
  const gap = previous ? (latest.reviewedAt - previous.reviewedAt) / 1000 : 6 * HOUR;
  return streak * 5 * HOUR + gap;
}

/** Ease divided by seconds since the last review: high means fresh, low means due. */
export function memoryScore(ease: number, lastReviewAt: number | null, now: number): number {
  if (lastReviewAt === null) return 0;
  return ease / Math.max((now - lastReviewAt) / 1000, 0.1);
}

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
