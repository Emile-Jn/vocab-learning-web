import { Check, Download, Edit2, Search, Trash2, Upload, X } from 'lucide-react';
import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { DAY_MS, nextInterval, retention } from '../../shared/fsrs';
import { easeFactor, memoryScore } from '../../shared/stats';
import type { Word } from '../../shared/types';
import { WEIGHTS } from '../../shared/weights';
import { FileButton } from '../components/FileButton';
import { LanguageTabs } from '../components/LanguageTabs';
import { Modal } from '../components/Modal';
import { useSession, useToast, useVocab } from '../context';
import { download, wordsToJson, wordsToTsv } from '../data/exporters';
import { parseWordList } from '../data/importers';
import { cardOf, type VocabState } from '../data/store';
import { useNow, usePaged } from '../hooks';
import { useI18n } from '../i18n';

const NO_WORDS: readonly Word[] = [];

/** Lets "ecole" find "école". */
const searchable = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function WordStats({ word, state, now }: { word: Word; state: VocabState; now: number }) {
  const { t, locale } = useI18n();
  const card = cardOf(state, word.id);
  const recall = retention(card, now, WEIGHTS);
  const percent = new Intl.NumberFormat(locale, { style: 'percent' });
  const due =
    card.lastReviewAt === null
      ? null
      : card.lastReviewAt / DAY_MS + nextInterval(card.stability, state.settings.targetRetention, WEIGHTS) - now / DAY_MS;
  return (
    <div className="word-stats-row">
      <span>{t('words.revised', { count: card.reviewCount })}</span>
      <span>{t('words.remembered', { count: card.correctCount })}</span>
      <span>{t('words.retention', { value: recall === null ? '—' : percent.format(recall) })}</span>
      <span>{t('words.difficulty', { value: recall === null ? '—' : card.difficulty.toFixed(1) })}</span>
      {due !== null && <span>{due <= 0 ? t('words.dueNow') : t('words.dueIn', { days: Math.ceil(due) })}</span>}
    </div>
  );
}

function EditWord({ word, onClose }: { word: Word; onClose: () => void }) {
  const { t } = useI18n();
  const { store } = useSession();
  const toast = useToast();
  const [wordA, setWordA] = useState(word.wordA);
  const [wordB, setWordB] = useState(word.wordB);

  const save = () => {
    const result = store.editWord(word.id, wordA, wordB);
    if (result === 'saved') onClose();
    else toast(t(`words.${result}`), 'error');
  };
  const handleKey = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter') save();
    if (event.key === 'Escape') onClose();
  };

  return (
    <>
      <div className="word-edit-inputs" onKeyDown={handleKey}>
        <input type="text" aria-label={t('words.wordA')} value={wordA} autoFocus onChange={(e) => setWordA(e.target.value)} />
        <span className="arrow">→</span>
        <input type="text" aria-label={t('words.wordB')} value={wordB} onChange={(e) => setWordB(e.target.value)} />
      </div>
      <div className="word-right-actions">
        <button className="btn-icon btn-save" onClick={save} aria-label={t('words.save')} title={t('words.save')}>
          <Check size={16} />
        </button>
        <button className="btn-icon" onClick={onClose} aria-label={t('common.cancel')} title={t('common.cancel')}>
          <X size={16} />
        </button>
      </div>
    </>
  );
}

function AddWord({ languageId }: { languageId: string }) {
  const { t } = useI18n();
  const { store } = useSession();
  const toast = useToast();
  const [wordA, setWordA] = useState('');
  const [wordB, setWordB] = useState('');
  const refA = useRef<HTMLInputElement>(null);
  const refB = useRef<HTMLInputElement>(null);

  const submit = () => {
    if (!wordA.trim()) return refA.current?.focus();
    if (!wordB.trim()) return refB.current?.focus();
    const result = store.addWord(languageId, wordA, wordB);
    if (result !== 'saved') return toast(t(`words.${result}`), 'error');
    toast(t('words.added', { word: wordA.trim() }));
    setWordA('');
    setWordB('');
    refA.current?.focus();
  };

  return (
    <form
      className="add-word-form glass"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <input ref={refA} type="text" placeholder={t('words.wordA')} aria-label={t('words.wordA')} value={wordA} onChange={(e) => setWordA(e.target.value)} />
      <input ref={refB} type="text" placeholder={t('words.wordB')} aria-label={t('words.wordB')} value={wordB} onChange={(e) => setWordB(e.target.value)} />
      <button type="submit" className="btn btn-primary">
        {t('words.add')}
      </button>
    </form>
  );
}

export function WordsView() {
  const { t } = useI18n();
  const { store } = useSession();
  const toast = useToast();
  const state = useVocab();
  const now = useNow();
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Word | null>(null);
  const [importing, setImporting] = useState(false);

  const languages = state.languages.filter((language) => !language.hidden);
  const language = languages.find((l) => l.id === chosenId) ?? languages[0];
  const words = (language && state.words.get(language.id)) ?? NO_WORDS;
  const query = searchable(useDeferredValue(search).trim());
  const matches = useMemo(
    () => (query ? words.filter((w) => searchable(w.wordA).includes(query) || searchable(w.wordB).includes(query)) : words),
    [words, query],
  );
  const { visible, remaining, showMore } = usePaged(matches, `${language?.id}:${query}`);

  if (!language) {
    return <div className="empty-state glass">{t('words.none')}</div>;
  }

  const importFile = async (file: File) => {
    setImporting(false);
    let list: unknown;
    try {
      list = JSON.parse(await file.text());
    } catch {
      return toast(t('words.importUnreadable'), 'error');
    }
    if (!Array.isArray(list)) return toast(t('words.importNotList'), 'error');
    const { data, invalid } = parseWordList(list, language.id);
    const { added, updated, skipped } = store.merge(data, 'incoming');
    toast(t('words.importDone', { added, updated, skipped, invalid }));
  };

  return (
    <div className="view-content">
      <LanguageTabs languages={languages} selectedId={language.id} onSelect={setChosenId} />
      <AddWord key={language.id} languageId={language.id} />

      <div className="actions-bar">
        <button className="btn btn-secondary" onClick={() => setImporting(true)}>
          <Upload size={14} aria-hidden="true" /> {t('words.import')}
        </button>
        <button
          className="btn btn-secondary"
          disabled={!words.length}
          onClick={() => download(`${language.name}_words.json`, wordsToJson(state, language.id, Date.now()), 'application/json')}
        >
          <Download size={14} aria-hidden="true" /> {t('words.exportJson')}
        </button>
        <button
          className="btn btn-secondary"
          disabled={!words.length}
          onClick={() => download(`${language.name}_words.tsv`, wordsToTsv(state, language.id, Date.now()), 'text/tab-separated-values')}
        >
          <Download size={14} aria-hidden="true" /> {t('words.exportTsv')}
        </button>
        <div className="count">{t('words.count', { count: words.length })}</div>
      </div>

      <div className="search-input-wrapper">
        <Search size={16} className="search-icon" aria-hidden="true" />
        <input type="text" placeholder={t('words.search')} aria-label={t('words.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {!matches.length && <p className="no-results">{t('words.noResults')}</p>}
      <ul className="words-list">
        {visible.map((word) => (
          <li key={word.id} className="word-list-row glass">
            {editingId === word.id ? (
              <EditWord word={word} onClose={() => setEditingId(null)} />
            ) : (
              <>
                <div className="word-display-info">
                  <div className="words-translation">
                    {word.wordA} <span className="arrow">→</span> {word.wordB}
                  </div>
                  <WordStats word={word} state={state} now={now} />
                </div>
                <div className="word-right-actions">
                  <div className="memory-score-tag">
                    {t('words.score')}{' '}
                    <strong>
                      {memoryScore(
                        easeFactor(state.reviewsByWord.get(word.id) ?? []),
                        cardOf(state, word.id).lastReviewAt,
                        now,
                      ).toFixed(2)}
                    </strong>
                  </div>
                  <button className="btn-icon btn-edit" aria-label={t('words.edit', { word: word.wordA })} onClick={() => setEditingId(word.id)}>
                    <Edit2 size={14} />
                  </button>
                  <button className="btn-icon btn-trash" aria-label={t('words.delete', { word: word.wordA })} onClick={() => setDeleting(word)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      {remaining > 0 && (
        <button className="btn btn-secondary show-more" onClick={showMore}>
          {t('common.showMore', { count: remaining })}
        </button>
      )}

      {importing && (
        <Modal
          title={t('words.importTitle')}
          onClose={() => setImporting(false)}
          actions={
            <>
              <button className="btn btn-secondary" onClick={() => setImporting(false)}>
                {t('common.cancel')}
              </button>
              <FileButton className="btn btn-primary" onFile={importFile}>
                {t('words.chooseFile')}
              </FileButton>
            </>
          }
        >
          <p>{t('words.importText')}</p>
        </Modal>
      )}
      {deleting && (
        <Modal
          title={t('words.deleteTitle')}
          onClose={() => setDeleting(null)}
          actions={
            <>
              <button className="btn btn-secondary" onClick={() => setDeleting(null)}>
                {t('common.cancel')}
              </button>
              <button
                className="btn btn-danger"
                onClick={() => {
                  store.deleteWord(deleting.id);
                  setDeleting(null);
                }}
              >
                {t('words.deleteButton')}
              </button>
            </>
          }
        >
          <p>
            {deleting.wordA} → {deleting.wordB}
          </p>
        </Modal>
      )}
    </div>
  );
}
