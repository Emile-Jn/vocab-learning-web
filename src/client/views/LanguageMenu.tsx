import { Play, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Modal } from '../components/Modal';
import { useSession, useToast, useVocab } from '../context';
import { parseWordList } from '../data/importers';
import { useI18n } from '../i18n';

const STARTER_LISTS = [
  { name: 'Deutsch', url: '/data/Deutsch.json' },
  { name: 'Slovensky', url: '/data/slovensky_raw.json' },
];

type Dialog = 'add' | 'remove' | 'recover' | null;

function AddLanguageDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const { store } = useSession();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const result = store.addLanguage(name);
    if (result.ok) onClose();
    else setError(result.reason === 'exists' ? t('play.nameExists', { name: name.trim() }) : t('play.invalidName'));
  };

  return (
    <Modal
      title={t('play.addTitle')}
      onClose={onClose}
      actions={
        <>
          <button className="btn btn-secondary" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button className="btn btn-primary" onClick={submit}>
            {t('play.create')}
          </button>
        </>
      }
    >
      <label>
        <p>{t('play.addText')}</p>
        <input
          type="text"
          value={name}
          placeholder={t('play.addPlaceholder')}
          autoFocus
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => event.key === 'Enter' && submit()}
        />
      </label>
      <p className="error-text" role="alert">
        {error}
      </p>
    </Modal>
  );
}

export function LanguageMenu({ onStart }: { onStart: (languageId: string) => void }) {
  const { t } = useI18n();
  const { store } = useSession();
  const toast = useToast();
  const { languages } = useVocab();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [loading, setLoading] = useState(false);

  const visible = languages.filter((language) => !language.hidden);
  const hidden = languages.filter((language) => language.hidden);

  const loadStarter = async (name: string, url: string) => {
    setLoading(true);
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${url} answered ${response.status}`);
      const list = (await response.json()) as unknown[];
      const added = store.addLanguage(name);
      if (!added.ok) return;
      const { data, invalid } = parseWordList(list, added.id);
      const { added: count, updated, skipped } = store.merge(data, 'newest');
      toast(t('words.importDone', { added: count, updated, skipped, invalid }));
    } catch (error) {
      console.error(error);
      toast(t('play.starterFailed'), 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="selector-main">
      <h2>{t('play.title')}</h2>
      <p className="subtitle">{visible.length ? t('play.choose') : t('play.empty')}</p>

      <div className="languages-grid">
        {visible.map((language) => (
          <button key={language.id} className="btn btn-language" onClick={() => onStart(language.id)}>
            <Play size={18} fill="currentColor" aria-hidden="true" />
            {language.name}
          </button>
        ))}
      </div>

      {!visible.length && (
        <div className="onboarding-box glass">
          <h3>{t('play.starterTitle')}</h3>
          <p>{t('play.starterText')}</p>
          {STARTER_LISTS.map(({ name, url }) => (
            <button key={name} className="btn btn-primary" disabled={loading} onClick={() => loadStarter(name, url)}>
              {loading ? t('play.starterLoading') : t('play.starterButton', { name })}
            </button>
          ))}
        </div>
      )}

      <div className="selector-actions">
        <button className="btn btn-secondary" onClick={() => setDialog('add')}>
          <Plus size={16} aria-hidden="true" /> {t('play.addLanguage')}
        </button>
        {visible.length > 0 && (
          <button className="btn btn-danger-outline" onClick={() => setDialog('remove')}>
            <Trash2 size={16} aria-hidden="true" /> {t('play.removeLanguage')}
          </button>
        )}
        {hidden.length > 0 && (
          <button className="btn btn-secondary" onClick={() => setDialog('recover')}>
            <RotateCcw size={16} aria-hidden="true" /> {t('play.recoverLanguage')}
          </button>
        )}
      </div>

      {dialog === 'add' && <AddLanguageDialog onClose={() => setDialog(null)} />}
      {(dialog === 'remove' || dialog === 'recover') && (
        <Modal
          title={dialog === 'remove' ? t('play.removeLanguage') : t('play.recoverLanguage')}
          onClose={() => setDialog(null)}
          actions={
            <button className="btn btn-secondary" onClick={() => setDialog(null)}>
              {t('common.cancel')}
            </button>
          }
        >
          <p>{dialog === 'remove' ? t('play.removeText') : t('play.recoverText')}</p>
          <div className="modal-list">
            {(dialog === 'remove' ? visible : hidden).map((language) => (
              <button
                key={language.id}
                className={`btn ${dialog === 'remove' ? 'btn-danger-outline' : 'btn-secondary'}`}
                onClick={() => {
                  store.setLanguageHidden(language.id, dialog === 'remove');
                  setDialog(null);
                }}
              >
                {t(dialog === 'remove' ? 'play.removeItem' : 'play.recoverItem', { name: language.name })}
              </button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
