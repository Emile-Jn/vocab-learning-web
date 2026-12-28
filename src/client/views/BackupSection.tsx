import { Download, Upload } from 'lucide-react';
import { FileButton } from '../components/FileButton';
import { useSession, useToast, useVocab } from '../context';
import { backupToJson, download } from '../data/exporters';
import { parseBackup } from '../data/importers';
import { useI18n } from '../i18n';

export function BackupSection() {
  const { t } = useI18n();
  const { store } = useSession();
  const toast = useToast();
  const state = useVocab();

  const importBackup = async (file: File) => {
    const parsed = await file
      .text()
      .then((text) => parseBackup(JSON.parse(text)))
      .catch(() => null);
    if (!parsed) return toast(t('backup.invalid'), 'error');
    const { added, updated, reviewsAdded } = store.merge(parsed.data, 'incoming');
    toast(t('backup.imported', { words: added + updated, reviews: reviewsAdded }));
  };

  return (
    <section className="settings-section">
      <h3>{t('backup.title')}</h3>
      <p className="settings-desc">{t('backup.help')}</p>
      <div className="section-actions">
        <button
          className="btn btn-secondary"
          disabled={!state.languages.length}
          onClick={() => download('vocab_backup.json', backupToJson(state, Date.now()), 'application/json')}
        >
          <Download size={14} aria-hidden="true" /> {t('backup.export')}
        </button>
        <FileButton onFile={importBackup}>
          <Upload size={14} aria-hidden="true" /> {t('backup.import')}
        </FileButton>
      </div>
    </section>
  );
}
