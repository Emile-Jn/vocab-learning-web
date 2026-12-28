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
