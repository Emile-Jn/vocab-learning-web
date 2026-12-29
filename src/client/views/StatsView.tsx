import { Flame } from 'lucide-react';
import { useMemo } from 'react';
import {
  dailyStreak,
  KNOWLEDGE_LEVELS,
  knowledgeCounts,
  reviewMetrics,
  timeReviews,
  type PeriodCounts,
  type Timed,
} from '../../shared/stats';
import type { Review, Word } from '../../shared/types';
import { useVocab } from '../context';
import { cardOf, type VocabState } from '../data/store';
import { useNow } from '../hooks';
import { durationFormatter, useI18n } from '../i18n';
import { ReviewCalendar } from './ReviewCalendar';

const NO_REVIEWS: readonly Timed<Review>[] = [];

interface CountsProps {
  title: string;
  counts: PeriodCounts;
  format?: (count: number) => string;
}

function Counts({ title, counts, format = String }: CountsProps) {
  const { t } = useI18n();
  return (
    <div>
      <div className="metrics-title">{title}</div>
      <div className="metrics-row">
        <span>
          {t('stats.today')} <strong>{format(counts.today)}</strong>
        </span>
        <span>
          {t('stats.week')} <strong>{format(counts.week)}</strong>
        </span>
        <span>
          {t('stats.total')} <strong>{format(counts.total)}</strong>
        </span>
      </div>
    </div>
  );
}

function Metrics({ reviews, now }: { reviews: readonly Timed<Review>[]; now: number }) {
  const { t, locale } = useI18n();
  const formatDuration = useMemo(() => durationFormatter(locale), [locale]);
  const metrics = useMemo(() => reviewMetrics(reviews, now), [reviews, now]);
  return (
    <div className="metrics-box">
      <Counts title={t('stats.uniqueWords')} counts={metrics.words} />
      <Counts title={t('stats.revisions')} counts={metrics.reviews} />
      <Counts title={t('stats.time')} counts={metrics.time} format={formatDuration} />
    </div>
  );
}

/** How many words are well known, familiar, shaky or never asked. */
function Knowledge({ words, state, now }: { words: readonly Word[]; state: VocabState; now: number }) {
  const { t, locale } = useI18n();
  const number = new Intl.NumberFormat(locale);
  const { levels, due } = useMemo(
    () => knowledgeCounts(words.map((word) => cardOf(state, word.id)), now),
    [words, state, now],
  );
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
          </li>
        ))}
      </ul>
      <div className="knowledge-due">{t('stats.due', { count: due })}</div>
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
          <Metrics reviews={all} now={now} />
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
