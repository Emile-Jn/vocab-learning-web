import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import App from '../App';

const { ctx } = vi.hoisted(() => {
  const ctx = {
    languages: ['German'],
    hiddenLanguages: [],
    words: { German: [] },
    logs: {},
    loading: false,
    selectedLanguage: null,
    setSelectedLanguage: vi.fn(),
    soundOn: true,
    setSoundOn: vi.fn(),
    wordSpacing: 3,
    setWordSpacing: vi.fn(),
    listSize: 20,
    setListSize: vi.fn(),
    hintTime: 4,
    setHintTime: vi.fn(),
    interfaceLanguage: 'English',
    setInterfaceLanguage: vi.fn(),
    addNewLanguage: vi.fn(),
    removeLanguage: vi.fn(),
    recoverLanguage: vi.fn(),
    newWordPair: vi.fn(),
    removeWordPair: vi.fn(),
    changeWordPair: vi.fn(),
    logAction: vi.fn(),
    importWordPairs: vi.fn(),
    refreshData: vi.fn(),
    isFallbackMode: true,
  };
  return { ctx };
});

vi.mock('../context/AppDataContext', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    AppDataProvider: ({ children }) => children,
    useAppData: () => ctx,
  };
});

vi.mock('../utils/db', () => ({
  db: { getData: vi.fn(), init: vi.fn() },
}));

beforeEach(() => {
  ctx.loading = false;
  ctx.selectedLanguage = null;
});

afterEach(() => {
  cleanup();
});

// Scope to the desktop header nav (the mobile bottom nav duplicates the buttons).
const headerNavButton = (name) =>
  within(document.querySelector('.header-nav')).getByRole('button', { name });

describe('App navigation', () => {
  it('shows the loading screen while data is loading', () => {
    ctx.loading = true;
    render(<App />);
    expect(screen.getByText(/Syncing vocab data/)).toBeInTheDocument();
  });

  it('renders the header and defaults to the Play view', () => {
    render(<App />);
    expect(screen.getByText('VocabLearning')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Vocab Practice' })).toBeInTheDocument();
  });

  it('navigates to the Words view', () => {
    render(<App />);
    fireEvent.click(headerNavButton(/Words/));
    expect(screen.getByText(/words$/)).toBeInTheDocument();
  });

  it('navigates to the Logs view', () => {
    render(<App />);
    fireEvent.click(headerNavButton(/Logs/));
    expect(screen.getByText(/No logs available yet/)).toBeInTheDocument();
  });

  it('navigates to the Settings view', () => {
    render(<App />);
    fireEvent.click(headerNavButton(/Settings/));
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
  });

  it('marks the active nav tab', () => {
    render(<App />);
    const wordsTab = headerNavButton(/Words/);
    fireEvent.click(wordsTab);
    expect(wordsTab).toHaveClass('active');
  });
});
