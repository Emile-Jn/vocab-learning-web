import { ArrowDown, ArrowUp, Equal, Flame } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  dailyStreak,
  KNOWLEDGE_LEVELS,
  knowledgeChanges,
  knowledgeCounts,
  reviewMetrics,
  timeReviews,
  trend,
  weekAgo,
  type KnowledgeLevel,
  type PeriodCounts,
  type Timed,
} from '../../shared/stats';
import type { Review, Word } from '../../shared/types';
import { useVocab } from '../context';
import { cardOf, type VocabState } from '../data/store';
import { useNow } from '../hooks';
import { durationFormatter, roundDuration, useI18n } from '../i18n';
import { ReviewCalendar } from './ReviewCalendar';

const NO_REVIEWS: readonly Timed<Review>[] = [];

const TREND_ICONS = { up: ArrowUp, down: ArrowDown, same: Equal };

interface CountsProps {
  title: string;
  counts: PeriodCounts;
  format?: (count: number) => string;
  /** Whether to show how today and the last 7 days compare with the time before. */
  compared?: boolean;
}

function Counts({ title, counts, format = String, compared = false }: CountsProps) {
  const { t } = useI18n();
  const [shown, setShown] = useState<'today' | 'week' | null>(null);

  const describe = (period: 'today' | 'week') => {
    const before = period === 'today' ? counts.yesterday : counts.weekBefore;
    const difference = counts[period] - before;
    const params = { difference: format(Math.abs(difference)), before: format(before) };
    if (period === 'today') {
      if (difference < 0) return t('stats.toReachYesterday', params);
      return t(difference ? 'stats.moreThanYesterday' : 'stats.sameAsYesterday', params);
    }
    if (!difference) return t('stats.sameAsWeekBefore', params);
    return t(difference > 0 ? 'stats.moreThanWeekBefore' : 'stats.lessThanWeekBefore', params);
  };

  const comparison = (period: 'today' | 'week') => {
    const direction = trend(counts[period], period === 'today' ? counts.yesterday : counts.weekBefore);
    if (!compared || !direction) return null;
    const Icon = TREND_ICONS[direction];
    const show = () => setShown(period);
    const hide = () => setShown(null);
    return (
      <button
        type="button"
        className={`trend trend-${direction}`}
        aria-label={describe(period)}
        onPointerEnter={show}
        onPointerLeave={hide}
        onFocus={show}
        onBlur={hide}
        onClick={(event) => {
          event.currentTarget.focus(); // Safari does not focus a button that is tapped.
          show();
        }}
      >
        <Icon size={12} strokeWidth={3} aria-hidden="true" />
      </button>
    );
  };

  return (
    <div>
      <div className="metrics-title">
        {shown ? <span className="metrics-comparison">{describe(shown)}</span> : title}
      </div>
      <div className="metrics-row">
        <span>
          {t('stats.today')}{' '}
          <span className="metrics-value">
            <strong>{format(counts.today)}</strong>
            {comparison('today')}
          </span>
        </span>
        <span>
          {t('stats.week')}{' '}
          <span className="metrics-value">
            <strong>{format(counts.week)}</strong>
            {comparison('week')}
          </span>
        </span>
        <span>
          {t('stats.total')} <strong>{format(counts.total)}</strong>
        </span>
      </div>
    </div>
  );
}

interface MetricsProps {
  reviews: readonly Timed<Review>[];
  now: number;
  compared?: boolean;
}

function Metrics({ reviews, now, compared }: MetricsProps) {
  const { t, locale } = useI18n();
  const formatDuration = useMemo(() => durationFormatter(locale), [locale]);
  const { words, reviews: revisions, time } = useMemo(() => reviewMetrics(reviews, now), [reviews, now]);
  const shownTime = {
    today: roundDuration(time.today),
    yesterday: roundDuration(time.yesterday),
    week: roundDuration(time.week),
    weekBefore: roundDuration(time.weekBefore),
    total: roundDuration(time.total),
  };
  return (
    <div className="metrics-box">
      <Counts title={t('stats.uniqueWords')} counts={words} compared={compared} />
      <Counts title={t('stats.revisions')} counts={revisions} compared={compared} />
      <Counts title={t('stats.time')} counts={shownTime} format={formatDuration} compared={compared} />
    </div>
  );
}

/** How many more or fewer words a level has than 7 days ago. */
function LevelChange({ level, change }: { level: KnowledgeLevel; change: number }) {
  const { t, locale } = useI18n();
  const direction = change > 0 ? 'up' : change < 0 ? 'down' : 'same';
  const Icon = TREND_ICONS[direction];
  const count = Math.abs(change);
  const text = t(change > 0 ? 'stats.moreWords' : change < 0 ? 'stats.fewerWords' : 'stats.sameWords', { count });
  // Only this level is clearly good or bad: a familiar word less may be a well-known one more.
  const tone = level === 'known' ? `trend-${direction}` : '';
  return (
    <span className={`level-change ${tone}`} role="img" aria-label={text} title={text}>
      <Icon size={12} strokeWidth={3} aria-hidden="true" />
      {count > 0 && new Intl.NumberFormat(locale).format(count)}
    </span>
  );
}

/** How many words are well known, familiar, shaky or never asked, and how that changed. */
function Knowledge({ words, state, now }: { words: readonly Word[]; state: VocabState; now: number }) {
  const { t, locale } = useI18n();
  const number = new Intl.NumberFormat(locale);
  const { levels, due } = useMemo(
    () => knowledgeCounts(words.map((word) => cardOf(state, word.id)), now),
    [words, state, now],
  );
  const changes = useMemo(() => {
    const histories = words.map(({ id }) => ({ card: cardOf(state, id), reviews: state.reviewsByWord.get(id) ?? [] }));
    return knowledgeChanges(histories, weekAgo(now));
  }, [words, state, now]);
  return (
    <div className="knowledge">
      <div className="knowledge-bar" aria-hidden="true">
        {KNOWLEDGE_LEVELS.filter((level) => levels[level] > 0).map((level) => (
          <span key={level} className={`level-${level}`} style={{ flexGrow: levels[level] }} />
        ))}
      </div>
      <ul className="knowledge-levels">
        {KNOWLEDGE_LEVELS.map((level) => (
          <li key={level}>
            <span className={`level-swatch level-${level}`} aria-hidden="true" />
            <span>{t(`stats.${level}`)}</span>
            <strong>{number.format(levels[level])}</strong>
            <LevelChange level={level} change={changes[level]} />
          </li>
        ))}
      </ul>
      <div className="knowledge-notes">
        <span>{t('stats.due', { count: due })}</span>
        <span className="section-note">{t('stats.changePeriod')}</span>
      </div>
    </div>
  );
}

export function StatsView() {
  const { t } = useI18n();
  const state = useVocab();
  const { languages, reviews } = state;
  const now = useNow();
  const all = useMemo(() => timeReviews([...reviews.values()].flat()), [reviews]);
  // Timed together, so that the times of the languages add up to the overall time.
  const timed = useMemo(
    () => new Map([...reviews.keys()].map((id) => [id, all.filter((review) => review.languageId === id)])),
    [reviews, all],
  );
  const streak = useMemo(() => dailyStreak(all, now), [all, now]);
  const tone = streak > 0 ? 'active' : 'inactive';
  const shown = languages.filter((language) => !language.hidden || reviews.get(language.id)?.length);

  return (
    <aside className="stats-sidebar">
      <div className="streak-container">
        <span>{t('stats.streak')}</span>
        <span className={`streak-number ${tone}`}>{streak}</span>
        <Flame className={`streak-icon ${tone}`} size={28} aria-hidden="true" />
      </div>
      <ReviewCalendar reviews={all} now={now} />
      <div className="stats-scrollable">
        <section className="stats-section">
          <h3>{t('stats.overall')}</h3>
          <Metrics reviews={all} now={now} compared />
        </section>
        {shown.map((language) => {
          const words = state.words.get(language.id);
          return (
            <section key={language.id} className="stats-section">
              <h4>
                {language.name}{' '}
                <span className="section-note">
                  {language.hidden ? t('stats.removed') : t('words.count', { count: words?.length ?? 0 })}
                </span>
              </h4>
              {!language.hidden && words && <Knowledge words={words} state={state} now={now} />}
              <Metrics reviews={timed.get(language.id) ?? NO_REVIEWS} now={now} />
            </section>
          );
        })}
      </div>
    </aside>
  );
}
