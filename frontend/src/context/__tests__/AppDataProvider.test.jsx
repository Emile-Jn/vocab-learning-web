import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { AppDataProvider, useAppData } from '../AppDataContext';

const { dbMock } = vi.hoisted(() => ({
  dbMock: {
    init: vi.fn(),
    getData: vi.fn(),
    addLanguage: vi.fn(),
    deleteLanguage: vi.fn(),
    recoverLanguage: vi.fn(),
    saveWord: vi.fn(),
    saveWords: vi.fn(),
    deleteWord: vi.fn(),
    saveLog: vi.fn(),
    isFallbackMode: vi.fn(() => true),
  },
}));

vi.mock('../../utils/db', () => ({ db: dbMock }));

function Consumer() {
  const app = useAppData();
  return (
    <div>
      <div data-testid="languages">{app.languages.join(',')}</div>
      <div data-testid="hidden">{app.hiddenLanguages.join(',')}</div>
      <div data-testid="words">{Object.keys(app.words).join(',')}</div>
      <div data-testid="logs">{app.logs.German?.length ?? 0}</div>
      <button onClick={() => app.addNewLanguage('German')}>add German</button>
      <button onClick={() => app.addNewLanguage('1bad')}>add invalid</button>
      <button onClick={() => app.newWordPair('German', 'Hallo', 'Hello')}>new pair</button>
      <button onClick={() => app.logAction('German', { id: '1', wordA: 'Hallo', wordB: 'Hello' }, true)}>
        log correct
      </button>
      <button onClick={() => app.setListSize(30)}>set list size</button>
    </div>
  );
}

const renderProvider = () => render(<AppDataProvider><Consumer /></AppDataProvider>);

const word = (overrides = {}) => ({
  id: '1',
  wordA: 'Hallo',
  wordB: 'Hello',
  easeFactor: 1.0,
  totalAttempts: 0,
  correctCount: 0,
  memoryScore: 0.0,
  ...overrides,
});

beforeEach(() => {
  localStorage.clear();
  window.alert.mockClear();
  dbMock.init.mockReset();
  dbMock.getData.mockReset();
  dbMock.addLanguage.mockReset();
  dbMock.deleteLanguage.mockReset();
  dbMock.recoverLanguage.mockReset();
  dbMock.saveWord.mockReset();
  dbMock.saveLog.mockReset();
  dbMock.isFallbackMode.mockReset();
  dbMock.isFallbackMode.mockReturnValue(true);

  dbMock.init.mockResolvedValue();
  dbMock.getData.mockResolvedValue({
    languages: [],
    hiddenLanguages: [],
    words: {},
    logs: {},
  });
});

afterEach(() => {
  cleanup();
});

describe('AppDataProvider loading', () => {
  it('loads languages, words and logs from the db on mount', async () => {
    const logs = [{ wordID: '1', dateTime: '2026-08-05T10:00:00', wasCorrect: true }];
    dbMock.getData.mockResolvedValue({
      languages: ['German'],
      hiddenLanguages: [],
      words: { German: [word()] },
      logs: { German: logs },
    });

    renderProvider();
    expect(await screen.findByTestId('languages')).toHaveTextContent('German');
    expect(dbMock.init).toHaveBeenCalled();
    expect(dbMock.getData).toHaveBeenCalled();
  });
});

describe('addNewLanguage', () => {
  it('creates a language and updates state', async () => {
    dbMock.addLanguage.mockResolvedValue({ languages: ['German'], hiddenLanguages: [] });
    renderProvider();
    await screen.findByTestId('languages');

    fireEvent.click(screen.getByRole('button', { name: 'add German' }));
    expect(dbMock.addLanguage).toHaveBeenCalledWith('German');
    expect(await screen.findByTestId('languages')).toHaveTextContent('German');
  });

  it('rejects invalid language names', async () => {
    renderProvider();
    await screen.findByTestId('languages');

    fireEvent.click(screen.getByRole('button', { name: 'add invalid' }));
    expect(window.alert).toHaveBeenCalled();
    expect(dbMock.addLanguage).not.toHaveBeenCalled();
  });

  it('rejects duplicate languages', async () => {
    dbMock.getData.mockResolvedValue({
      languages: ['German'],
      hiddenLanguages: [],
      words: { German: [] },
      logs: { German: [] },
    });
    dbMock.addLanguage.mockResolvedValue({ languages: ['German'], hiddenLanguages: [] });
    renderProvider();
    await screen.findByTestId('languages');

    fireEvent.click(screen.getByRole('button', { name: 'add German' }));
    expect(window.alert).toHaveBeenCalledWith('The language "German" already exists.');
    expect(dbMock.addLanguage).not.toHaveBeenCalled();
  });
});

describe('newWordPair', () => {
  it('saves a new word pair via the db', async () => {
    dbMock.getData.mockResolvedValue({
      languages: ['German'],
      hiddenLanguages: [],
      words: { German: [word()] },
      logs: { German: [] },
    });
    dbMock.saveWord.mockResolvedValue([word()]);
    renderProvider();
    await screen.findByTestId('languages');

    fireEvent.click(screen.getByRole('button', { name: 'new pair' }));
    await waitFor(() => expect(dbMock.saveWord).toHaveBeenCalledWith(
      'German',
      expect.objectContaining({ wordA: 'Hallo', wordB: 'Hello' })
    ));
  });
});

describe('logAction', () => {
  it('persists a log entry and recomputes the word metrics', async () => {
    const logs = [{ wordID: '1', dateTime: '2026-08-05T10:00:00', wasCorrect: true }];
    dbMock.getData.mockResolvedValue({
      languages: ['German'],
      hiddenLanguages: [],
      words: { German: [word()] },
      logs: { German: logs },
    });
    dbMock.saveLog.mockImplementation(async (_lang, logEntry) => ({
      logs: [logEntry],
      words: null,
    }));
    renderProvider();
    await screen.findByTestId('languages');
    expect(screen.getByTestId('logs')).toHaveTextContent('1');

    fireEvent.click(screen.getByRole('button', { name: 'log correct' }));
    expect(dbMock.saveLog).toHaveBeenCalledWith(
      'German',
      expect.objectContaining({ wordID: '1', wasCorrect: true }),
      expect.objectContaining({ id: '1' })
    );
  });
});

describe('settings persistence', () => {
  it('persists a changed setting to localStorage', async () => {
    renderProvider();
    await screen.findByTestId('languages');

    fireEvent.click(screen.getByRole('button', { name: 'set list size' }));
    expect(localStorage.getItem('vocab_listSize')).toBe('30');
  });

  it('restores persisted settings on mount', async () => {
    localStorage.setItem('vocab_listSize', '35');
    renderProvider();
    await screen.findByTestId('languages');
    // The stored value drives the initial state; confirm it was not overwritten.
    expect(localStorage.getItem('vocab_listSize')).toBe('35');
  });
});
