import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act, cleanup, within } from '@testing-library/react';
import WordsView from '../WordsView';

const { ctx } = vi.hoisted(() => {
  const ctx = {
    languages: [],
    words: {},
    newWordPair: null,
    removeWordPair: null,
    changeWordPair: null,
    importWordPairs: null,
    _listeners: new Set(),
    notify() {
      this._listeners.forEach((fn) => fn());
    },
    reset() {
      this.languages = [];
      this.words = {};
    },
  };
  ctx.newWordPair = vi.fn();
  ctx.removeWordPair = vi.fn();
  ctx.changeWordPair = vi.fn();
  ctx.importWordPairs = vi.fn();
  return { ctx };
});

vi.mock('../../context/AppDataContext', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    useAppData: () => {
      const [, forceRender] = React.useReducer((x) => x + 1, 0);
      React.useEffect(() => {
        ctx._listeners.add(forceRender);
        return () => ctx._listeners.delete(forceRender);
      }, []);
      return ctx;
    },
  };
});

const makeWord = (id, wordA, wordB, overrides = {}) => ({
  id,
  wordA,
  wordB,
  easeFactor: 1,
  totalAttempts: 2,
  correctCount: 1,
  memoryScore: 3.5,
  stability: 0,
  difficulty: 0,
  fsrsReviewed: false,
  lastReview: null,
  reps: 0,
  lapses: 0,
  retrievability: 0,
  fsrsPriority: 0,
  dueDays: null,
  ...overrides,
});

const renderWords = () => render(<WordsView />);

// Find a word row by its display text ("Hallo → Hello").
const wordRow = (wordA) => screen.getByText(new RegExp(wordA)).closest('.word-list-row');

// Capture the real jsdom FileReader before it is replaced by the test mock below.
const RealFileReader = globalThis.FileReader;

let mockFileResult = '';

beforeEach(() => {
  ctx.reset();
  ctx.newWordPair.mockClear();
  ctx.removeWordPair.mockClear();
  ctx.changeWordPair.mockClear();
  ctx.importWordPairs.mockClear();
  window.alert.mockClear();
  window.confirm.mockReturnValue(true);

  // Synchronous FileReader so import flows are deterministic in tests.
  mockFileResult = '';
  globalThis.FileReader = vi.fn().mockImplementation(function () {
    this.onload = null;
    this.readAsText = vi.fn(() => {
      if (this.onload) this.onload({ target: { result: mockFileResult } });
    });
  });
});

afterEach(() => {
  cleanup();
});

describe('rendering', () => {
  it('shows the empty state when there are no languages', () => {
    renderWords();
    expect(screen.getByText(/There are no words yet/)).toBeInTheDocument();
  });

  it('shows a single language as a title', () => {
    ctx.languages = ['German'];
    ctx.words = { German: [makeWord('1', 'Hallo', 'Hello')] };
    renderWords();
    expect(screen.getByRole('heading', { name: 'German' })).toBeInTheDocument();
    expect(screen.getByText(/Hallo/)).toBeInTheDocument();
  });

  it('shows a segmented control for multiple languages', () => {
    ctx.languages = ['German', 'Slovensky'];
    ctx.words = {
      German: [makeWord('1', 'Hallo', 'Hello')],
      Slovensky: [makeWord('2', 'Ahoj', 'Hello')],
    };
    renderWords();
    expect(screen.getByRole('button', { name: 'German' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Slovensky' })).toBeInTheDocument();
    expect(screen.getByText(/Hallo/)).toBeInTheDocument();
  });

  it('switches the displayed list when another language is selected', () => {
    ctx.languages = ['German', 'Slovensky'];
    ctx.words = {
      German: [makeWord('1', 'Hallo', 'Hello')],
      Slovensky: [makeWord('2', 'Ahoj', 'Ahoj')],
    };
    renderWords();
    fireEvent.click(screen.getByRole('button', { name: 'Slovensky' }));
    expect(screen.getByText(/Ahoj/)).toBeInTheDocument();
    expect(screen.queryByText(/Hallo/)).not.toBeInTheDocument();
  });

  it('renders word stats and memory score per row', () => {
    ctx.languages = ['German'];
    ctx.words = { German: [makeWord('1', 'Hallo', 'Hello')] };
    renderWords();
    expect(screen.getByText(/Revised 2 times/)).toBeInTheDocument();
    expect(screen.getByText(/Correctly remembered 1 times/)).toBeInTheDocument();
    expect(screen.getByText('3.50')).toBeInTheDocument();
  });
});

describe('adding words', () => {
  it('focuses wordB after Enter on wordA', () => {
    ctx.languages = ['German'];
    ctx.words = { German: [] };
    renderWords();
    const wordA = screen.getByPlaceholderText('Enter word or expression');
    fireEvent.keyDown(wordA, { key: 'Enter' });
    expect(screen.getByPlaceholderText('Enter translation')).toHaveFocus();
  });

  it('adds a word pair on Enter in the translation field', () => {
    ctx.languages = ['German'];
    ctx.words = { German: [] };
    renderWords();
    const wordA = screen.getByPlaceholderText('Enter word or expression');
    const wordB = screen.getByPlaceholderText('Enter translation');
    fireEvent.change(wordA, { target: { value: 'Hallo' } });
    fireEvent.change(wordB, { target: { value: 'Hello' } });
    fireEvent.keyDown(wordB, { key: 'Enter' });
    expect(ctx.newWordPair).toHaveBeenCalledWith('German', 'Hallo', 'Hello');
    expect(wordA.value).toBe('');
    expect(wordB.value).toBe('');
  });

  it('does not add when a field is empty', () => {
    ctx.languages = ['German'];
    ctx.words = { German: [] };
    renderWords();
    const wordB = screen.getByPlaceholderText('Enter translation');
    fireEvent.keyDown(wordB, { key: 'Enter' });
    expect(ctx.newWordPair).not.toHaveBeenCalled();
  });
});

describe('search', () => {
  const setup = () => {
    ctx.languages = ['German'];
    ctx.words = {
      German: [makeWord('1', 'Hallo', 'Hello'), makeWord('2', 'Danke', 'Thanks')],
    };
    renderWords();
    return screen.getByPlaceholderText('Search words...');
  };

  it('filters by wordA', () => {
    const search = setup();
    fireEvent.change(search, { target: { value: 'hall' } });
    expect(screen.getByText(/Hallo/)).toBeInTheDocument();
    expect(screen.queryByText(/Danke/)).not.toBeInTheDocument();
  });

  it('filters by wordB', () => {
    const search = setup();
    fireEvent.change(search, { target: { value: 'THANKS' } });
    expect(screen.getByText(/Danke/)).toBeInTheDocument();
    expect(screen.queryByText(/Hallo/)).not.toBeInTheDocument();
  });

  it('shows a no-results message when nothing matches', () => {
    const search = setup();
    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(screen.getByText('No words found.')).toBeInTheDocument();
  });
});

describe('editing', () => {
  const setup = () => {
    ctx.languages = ['German'];
    ctx.words = { German: [makeWord('1', 'Hallo', 'Hello')] };
    renderWords();
  };

  it('saves edits via the save button', () => {
    setup();
    const row = wordRow('Hallo');
    fireEvent.click(within(row).getAllByRole('button')[0]); // edit

    const inputs = within(row).getAllByRole('textbox');
    fireEvent.change(inputs[0], { target: { value: 'Hallo!' } });
    fireEvent.click(within(row).getAllByRole('button')[0]); // save (Check icon)

    expect(ctx.changeWordPair).toHaveBeenCalledWith(
      'German',
      expect.objectContaining({ id: '1', wordA: 'Hallo!', wordB: 'Hello' })
    );
  });

  it('saves edits on Enter', () => {
    setup();
    const row = wordRow('Hallo');
    fireEvent.click(within(row).getAllByRole('button')[0]); // edit

    const inputs = within(row).getAllByRole('textbox');
    fireEvent.change(inputs[0], { target: { value: 'Servus' } });
    fireEvent.keyDown(inputs[0], { key: 'Enter' });

    expect(ctx.changeWordPair).toHaveBeenCalledWith(
      'German',
      expect.objectContaining({ id: '1', wordA: 'Servus' })
    );
  });

  it('cancels edits without saving', () => {
    setup();
    const row = wordRow('Hallo');
    fireEvent.click(within(row).getAllByRole('button')[0]); // edit

    const inputs = within(row).getAllByRole('textbox');
    fireEvent.change(inputs[0], { target: { value: 'Nope' } });
    fireEvent.click(within(row).getAllByRole('button')[1]); // cancel (X icon)

    expect(ctx.changeWordPair).not.toHaveBeenCalled();
    expect(screen.getByText(/Hallo/)).toBeInTheDocument();
  });

  it('does not save blank edits', () => {
    setup();
    const row = wordRow('Hallo');
    fireEvent.click(within(row).getAllByRole('button')[0]); // edit

    const inputs = within(row).getAllByRole('textbox');
    fireEvent.change(inputs[0], { target: { value: '   ' } });
    fireEvent.click(within(row).getAllByRole('button')[0]); // save

    expect(ctx.changeWordPair).not.toHaveBeenCalled();
  });
});

describe('deleting', () => {
  it('removes a word after confirmation', () => {
    ctx.languages = ['German'];
    ctx.words = { German: [makeWord('1', 'Hallo', 'Hello')] };
    renderWords();

    const row = wordRow('Hallo');
    const buttons = within(row).getAllByRole('button');
    fireEvent.click(buttons[buttons.length - 1]); // trash

    expect(window.confirm).toHaveBeenCalled();
    expect(ctx.removeWordPair).toHaveBeenCalledWith('German', '1');
  });

  it('does not remove when the confirmation is dismissed', () => {
    window.confirm.mockReturnValue(false);
    ctx.languages = ['German'];
    ctx.words = { German: [makeWord('1', 'Hallo', 'Hello')] };
    renderWords();

    const row = wordRow('Hallo');
    const buttons = within(row).getAllByRole('button');
    fireEvent.click(buttons[buttons.length - 1]); // trash

    expect(ctx.removeWordPair).not.toHaveBeenCalled();
  });
});

describe('import', () => {
  const importRaw = async (raw) => {
    mockFileResult = raw;
    const file = new File([raw], 'words.json', { type: 'application/json' });
    const fileInput = document.querySelector('input[type="file"]');
    await act(async () => {
      fireEvent.change(fileInput, { target: { files: [file] } });
    });
  };

  const setup = () => {
    ctx.languages = ['German'];
    ctx.words = { German: [] };
    renderWords();
  };

  it('imports a valid JSON array', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: /Import File/ }));
    await importRaw(JSON.stringify([{ wordA: 'Haus', wordB: 'House' }]));
    expect(ctx.importWordPairs).toHaveBeenCalled();
    const [, list] = ctx.importWordPairs.mock.calls[0];
    expect(list).toEqual([expect.objectContaining({ wordA: 'Haus', wordB: 'House' })]);
  });

  it('warns when the file is not an array', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: /Import File/ }));
    await importRaw(JSON.stringify({ wordA: 'Haus' }));
    expect(window.alert).toHaveBeenCalledWith('Error: File must be a JSON array.');
    expect(ctx.importWordPairs).not.toHaveBeenCalled();
  });

  it('warns when the JSON cannot be parsed', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: /Import File/ }));
    await importRaw('{not json');
    expect(window.alert).toHaveBeenCalledWith(expect.stringContaining('Error parsing JSON'));
    expect(ctx.importWordPairs).not.toHaveBeenCalled();
  });

  it('does not open the file picker when the import confirmation is declined', () => {
    window.confirm.mockReturnValue(false);
    setup();
    const clickSpy = vi.spyOn(window.HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByRole('button', { name: /Import File/ }));
    expect(clickSpy).not.toHaveBeenCalled();
    clickSpy.mockRestore();
  });
});

describe('export', () => {
  let lastCreatedBlob;

  beforeEach(() => {
    URL.createObjectURL = vi.fn((blob) => {
      lastCreatedBlob = blob;
      return 'blob:mock:export';
    });
    URL.revokeObjectURL = vi.fn();
  });

  // jsdom Blob only exposes slice/size/type here, so read via the real FileReader.
  const readBlobText = (blob) =>
    new Promise((resolve, reject) => {
      const reader = new RealFileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsText(blob);
    });

  const setup = () => {
    ctx.languages = ['German'];
    ctx.words = {
      German: [makeWord('1', 'Hallo', 'Hello', { memoryScore: 9.99 })],
    };
    renderWords();
  };

  it('exports words as JSON with the expected fields', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: /Export \(JSON\)/ }));
    const content = JSON.parse(await readBlobText(lastCreatedBlob));
    expect(content).toEqual([
      {
        id: '1',
        wordA: 'Hallo',
        wordB: 'Hello',
        easeFactor: 1,
        totalAttempts: 2,
        correctCount: 1,
        stability: 0,
        difficulty: 0,
        retrievability: 0,
        fsrsPriority: 0,
        dueDays: null,
        lastReview: null,
        reps: 0,
        lapses: 0,
      },
    ]);
  });

  it('exports words as TSV with a header row', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: /Export \(TSV\)/ }));
    const content = await readBlobText(lastCreatedBlob);
    expect(content.split('\n')[0]).toBe(
      'id\twordA\twordB\teaseFactor\ttotalAttempts\tcorrectCount\tstability\tdifficulty\tretrievability'
    );
    expect(content).toContain('1\tHallo\tHello\t1\t2\t1');
  });

  it('disables export buttons when there are no words', () => {
    ctx.languages = ['German'];
    ctx.words = { German: [] };
    renderWords();
    expect(screen.getByRole('button', { name: /Export \(JSON\)/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Export \(TSV\)/ })).toBeDisabled();
  });
});
