import { Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Review } from '../../shared/types';
import { LanguageTabs } from '../components/LanguageTabs';
import { useVocab } from '../context';
import { download, reviewsToCsv, reviewsToJson } from '../data/exporters';
import { usePaged } from '../hooks';
import { useI18n } from '../i18n';

const NO_REVIEWS: readonly Review[] = [];

export function LogsView() {
  const { t, locale } = useI18n();
  const state = useVocab();
  const [chosenId, setChosenId] = useState<string | null>(null);

  const languages = state.languages.filter((l) => state.reviews.get(l.id)?.length || state.words.get(l.id)?.length);
  const withLogs = languages.filter((l) => state.reviews.get(l.id)?.length);
  const language = languages.find((l) => l.id === chosenId) ?? withLogs[0];
  const reviews = (language && state.reviews.get(language.id)) ?? NO_REVIEWS;
  const newestFirst = useMemo(() => [...reviews].reverse(), [reviews]);
  const { visible, remaining, showMore } = usePaged(newestFirst, language?.id ?? '');
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'medium' }), [locale]);

  if (!language) return <div className="empty-state glass">{t('logs.none')}</div>;

  return (
    <div className="view-content">
      <LanguageTabs languages={languages} selectedId={language.id} onSelect={setChosenId} />
      <div className="actions-bar">
        <button
          className="btn btn-secondary"
          disabled={!reviews.length}
          onClick={() => download(`${language.name}_logs.json`, reviewsToJson(reviews), 'application/json')}
        >
          <Download size={14} aria-hidden="true" /> {t('words.exportJson')}
        </button>
        <button
          className="btn btn-secondary"
          disabled={!reviews.length}
          onClick={() => download(`${language.name}_logs.csv`, reviewsToCsv(reviews), 'text/csv')}
        >
          <Download size={14} aria-hidden="true" /> {t('logs.exportCsv')}
        </button>
        <div className="count">{t('logs.count', { count: reviews.length })}</div>
      </div>

      {!reviews.length ? (
        <p className="no-results">{t('logs.noneForLanguage')}</p>
      ) : (
        <table className="logs-table glass">
          <thead>
            <tr>
              <th>{t('logs.word')}</th>
              <th>{t('logs.date')}</th>
              <th>{t('logs.correct')}</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((review) => {
              const word = state.wordById.get(review.wordId);
              return (
                <tr key={review.id}>
                  <td className={word && !word.deleted ? '' : 'unknown-word'}>
                    {word ? `${word.wordA} → ${word.wordB}` : t('logs.unknown')}
                  </td>
                  <td className="col-date">{dateFormat.format(review.reviewedAt)}</td>
                  <td>
                    <span className={`status-badge ${review.correct ? 'correct' : 'incorrect'}`}>
                      {review.correct ? t('logs.yes') : t('logs.no')}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {remaining > 0 && (
        <button className="btn btn-secondary show-more" onClick={showMore}>
          {t('common.showMore', { count: remaining })}
        </button>
      )}
    </div>
  );
}
