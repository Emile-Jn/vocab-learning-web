import { useState } from 'react';
import { FileButton } from '../components/FileButton';
import { Modal } from '../components/Modal';
import { useSession, useToast } from '../context';
import { parseWordText } from '../data/importers';
import { useI18n } from '../i18n';

const FILE_TYPES = '.tsv,.txt,.json,text/tab-separated-values,text/plain,application/json';

/** Adds words from a file or from pasted text. Stays open if there is nothing usable. */
export function ImportWords({ languageId, onClose }: { languageId: string; onClose: () => void }) {
  const { t } = useI18n();
  const { store } = useSession();
  const toast = useToast();
  const [pasted, setPasted] = useState('');

  const importText = (text: string) => {
    const parsed = parseWordText(text, languageId);
    if (!parsed) return toast(t('words.importUnreadable'), 'error');
    const { added, updated, skipped } = store.merge(parsed.data, 'incoming');
    toast(t('words.importDone', { added, updated, skipped, invalid: parsed.invalid }));
    onClose();
  };

  const importFile = async (file: File) => {
    const text = await file.text();
    // What bytes that aren't UTF-8 turn into. Importing them would garble accents.
    if (text.includes('\uFFFD')) return toast(t('words.importEncoding'), 'error');
    importText(text);
  };

  return (
    <Modal
      title={t('words.importTitle')}
      onClose={onClose}
      actions={
        <>
          <button className="btn btn-secondary" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <FileButton accept={FILE_TYPES} onFile={importFile}>
            {t('words.chooseFile')}
          </FileButton>
          <button className="btn btn-primary" disabled={!pasted.trim()} onClick={() => importText(pasted)}>
            {t('words.import')}
          </button>
        </>
      }
    >
      <p>{t('words.importText')}</p>
      <textarea
        aria-label={t('words.importLabel')}
        placeholder={'la maison\tdas Haus\nle chien\tder Hund'}
        spellCheck={false}
        value={pasted}
        onChange={(event) => setPasted(event.target.value)}
      />
    </Modal>
  );
}
