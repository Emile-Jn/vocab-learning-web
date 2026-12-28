import { Flame } from 'lucide-react';
import { useMemo } from 'react';
import { dailyStreak, reviewMetrics, type PeriodCounts } from '../../shared/stats';
import type { Review } from '../../shared/types';
import { useVocab } from '../context';
import { useNow } from '../hooks';
import { useI18n } from '../i18n';

const NO_REVIEWS: readonly Review[] = [];

function Counts({ title, counts }: { title: string; counts: PeriodCounts }) {
  const { t } = useI18n();
  return (
    <div>
      <div className="metrics-title">{title}</div>
      <div className="metrics-row">
        <span>
          {t('stats.today')} <strong>{counts.today}</strong>
        </span>
        <span>
          {t('stats.week')} <strong>{counts.week}</strong>
        </span>
        <span>
          {t('stats.total')} <strong>{counts.total}</strong>
        </span>
      </div>
    </div>
  );
}

function Metrics({ reviews, now }: { reviews: readonly Review[]; now: number }) {
  const { t } = useI18n();
  const metrics = useMemo(() => reviewMetrics(reviews, now), [reviews, now]);
  return (
    <div className="metrics-box">
      <Counts title={t('stats.uniqueWords')} counts={metrics.words} />
      <Counts title={t('stats.revisions')} counts={metrics.reviews} />
    </div>
  );
}

export function StatsView() {
  const { t } = useI18n();
  const { languages, reviews } = useVocab();
  const now = useNow();
  const all = useMemo(() => [...reviews.values()].flat(), [reviews]);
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
      <div className="stats-scrollable">
        <section className="stats-section">
          <h3>{t('stats.overall')}</h3>
          <Metrics reviews={all} now={now} />
        </section>
        {shown.map((language) => (
          <section key={language.id} className="stats-section">
            <h4>
              {language.name} {language.hidden && <span className="deleted-tag">{t('stats.removed')}</span>}
            </h4>
            <Metrics reviews={reviews.get(language.id) ?? NO_REVIEWS} now={now} />
          </section>
        ))}
      </div>
    </aside>
  );
}
