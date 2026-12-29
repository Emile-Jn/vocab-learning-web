import { useMemo, useState, type KeyboardEvent } from 'react';
import { activityLevel, dailyCounts, type DayCount, type Timed } from '../../shared/stats';
import type { Review } from '../../shared/types';
import { durationFormatter, useI18n } from '../i18n';

/** As many as fit in the sidebar with squares that are still easy to point at. */
const WEEKS = 18;
/** Weeks a month's name needs, so that it does not run into the next one. */
const LABEL_WEEKS = 3;

/** Days to move for each arrow key: weeks are columns. */
const STEPS: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };

/** The weeks above which a month's name goes: the first, and each one that starts in a new month. */
function monthLabels(days: readonly DayCount[]): { week: number; day: number }[] {
  const mondays = days.filter((_, i) => i % 7 === 0).map(({ day }, week) => ({ week, day }));
  const labels = mondays.filter(({ week, day }) => {
    const before = mondays[week - 1];
    return !before || new Date(before.day).getMonth() !== new Date(day).getMonth();
  });
  const [first, second] = labels;
  return first && second && second.week - first.week < LABEL_WEEKS ? labels.slice(1) : labels;
}

/** A square for each day of the last months, in a stronger colour the more was reviewed. */
export function ReviewCalendar({ reviews, now }: { reviews: readonly Timed<Review>[]; now: number }) {
  const { t, locale } = useI18n();
  const [shownDay, setShownDay] = useState<number | null>(null);
  const days = useMemo(() => dailyCounts(reviews, now, WEEKS), [reviews, now]);
  const months = useMemo(() => monthLabels(days), [days]);
  const monthFormat = useMemo(() => new Intl.DateTimeFormat(locale, { month: 'short' }), [locale]);
  const dayFormat = useMemo(
    () => new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' }),
    [locale],
  );

  const formatDuration = useMemo(() => durationFormatter(locale), [locale]);

  const describe = ({ day, count, duration }: DayCount) => {
    const date = dayFormat.format(day);
    if (!count) return t('stats.calendarDay', { date, count });
    return t('stats.calendarDayTime', { date, count, time: formatDuration(duration) });
  };
  const shown = days.find(({ day }) => day === shownDay);
  const total = days.reduce((sum, { count }) => sum + count, 0);
  // The Tab key stops once at the calendar, and the arrow keys move inside it.
  const tabStop = shown ?? days.at(-1);

  const moveFocus = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    const target = event.currentTarget.parentElement?.children[index + step];
    if (target instanceof HTMLElement) target.focus();
  };

  return (
    <div className="calendar">
      <div className="calendar-grid calendar-months" aria-hidden="true">
        {months.map(({ week, day }) => (
          // In the last column, a name goes to the left so that it stays in the panel.
          <span key={day} style={{ gridColumn: week + 1, justifySelf: week === WEEKS - 1 ? 'end' : 'start' }}>
            {monthFormat.format(day)}
          </span>
        ))}
      </div>
      <div
        className="calendar-grid calendar-days"
        role="group"
        aria-label={t('stats.calendar')}
        onPointerLeave={() => setShownDay(null)}
        onBlur={() => setShownDay(null)}
      >
        {days.map((entry, index) => {
          const show = () => setShownDay(entry.day);
          return (
            <button
              key={entry.day}
              type="button"
              className={`calendar-day activity-${activityLevel(entry.count)}`}
              aria-label={describe(entry)}
              tabIndex={entry === tabStop ? 0 : -1}
              onPointerEnter={show}
              onFocus={show}
              onClick={show} // Safari does not focus a button that is tapped.
              onKeyDown={(event) => moveFocus(event, index)}
            />
          );
        })}
      </div>
      <div className="calendar-caption">
        {shown ? describe(shown) : t('stats.calendarTotal', { count: total, weeks: WEEKS })}
      </div>
    </div>
  );
}
