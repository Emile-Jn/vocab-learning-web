import type { Language } from '../../shared/types';
import { useI18n } from '../i18n';

interface Props {
  languages: readonly Language[];
  selectedId: string;
  onSelect: (id: string) => void;
}

/** A heading for one language, or a switch between several. */
export function LanguageTabs({ languages, selectedId, onSelect }: Props) {
  const { t } = useI18n();
  if (languages.length === 1) return <h2 className="view-title">{languages[0]?.name}</h2>;
  return (
    <div className="segmented-control" role="group" aria-label={t('common.languages')}>
      {languages.map((language) => (
        <button
          key={language.id}
          className={`segmented-item ${language.id === selectedId ? 'active' : ''}`}
          aria-pressed={language.id === selectedId}
          onClick={() => onSelect(language.id)}
        >
          {language.name}
        </button>
      ))}
    </div>
  );
}
