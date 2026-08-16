import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import PlayView from '../PlayView';

// Context + db mocks
const { ctx } = vi.hoisted(() => {
  const ctx = {
    languages: [],
    hiddenLanguages: [],
    words: {},
    logs: {},
    selectedLanguage: null,
    setSelectedLanguage: null,
    soundOn: true,
    setSoundOn: null,
    wordSpacing: 3,
    listSize: 20,
    hintTime: 4,
    addNewLanguage: null,
    removeLanguage: null,
    recoverLanguage: null,
    logAction: null,
    importWordPairs: null,
    refreshData: null,
    _listeners: new Set(),
    notify() {
      this._listeners.forEach((fn) => fn());
    },
    setSelectedLanguageImpl(lang) {
      this.selectedLanguage = lang;
      this.notify();
    },
    reset() {
      this.languages = [];
      this.hiddenLanguages = [];
      this.words = {};
      this.logs = {};
      this.selectedLanguage = null;
      this.soundOn = true;
      this.wordSpacing = 3;
      this.listSize = 20;
      this.hintTime = 4;
      this.setSelectedLanguage.mockClear();
      this.setSoundOn.mockClear();
      this.addNewLanguage.mockClear();
      this.removeLanguage.mockClear();
      this.recoverLanguage.mockClear();
      this.logAction.mockClear();
      this.importWordPairs.mockClear();
      this.refreshData.mockClear();
    },
  };
  ctx.setSelectedLanguage = vi.fn((lang) => ctx.setSelectedLanguageImpl(lang));
  ctx.setSoundOn = vi.fn((val) => { ctx.soundOn = val; });
  ctx.addNewLanguage = vi.fn();
  ctx.removeLanguage = vi.fn();
  ctx.recoverLanguage = vi.fn();
  ctx.logAction = vi.fn();
  ctx.importWordPairs = vi.fn();
  ctx.refreshData = vi.fn();
  return { ctx };
});

const { dbMock } = vi.hoisted(() => {
  const dbMock = { getData: vi.fn() };
  return { dbMock };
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

vi.mock('../../utils/db', () => ({
  db: dbMock,
}));

const originalRandom = Math.random;

const makeWord = (id, wordA, wordB, overrides = {}) => ({
  id,
  wordA,
  wordB,
  easeFactor: 1,
  totalAttempts: 0,
  correctCount: 0,
  memoryScore: 0,
  ...overrides,
});

const germanWords = () => [
  makeWord('1', 'Hallo', 'Hello'),
  makeWord('2', 'Danke', 'Thanks'),
  makeWord('3', 'Ja', 'Yes'),
  makeWord('4', 'Nein', 'No'),
];

const renderQuiz = () => render(<PlayView />);

// Flush the microtasks queued by the async click handlers (db.getData is mocked).
const flush = async () => {
  await act(async () => {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }
  });
};

const clickLanguage = async (name) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await flush();
};

const startQuiz = async (words = germanWords(), opts = {}) => {
  ctx.languages = ['German'];
  ctx.words = { German: words };
  Object.assign(ctx, opts);
  renderQuiz();
  await clickLanguage('German');
  return screen.getByPlaceholderText('Enter translation');
};

const answerCurrent = (input, text) => {
  fireEvent.change(input, { target: { value: text } });
  fireEvent.keyDown(input, { key: 'Enter' });
};

const advance = (ms = 2000) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

const typeAndEnter = (text) => {
  const input = screen.getByPlaceholderText('Enter translation');
  answerCurrent(input, text);
};

beforeEach(() => {
  vi.useFakeTimers();
  Math.random = vi.fn(() => 0.999);
  localStorage.clear();
  ctx.reset();
  dbMock.getData.mockReset();
  dbMock.getData.mockImplementation(async () => ({
    languages: ctx.languages,
    hiddenLanguages: ctx.hiddenLanguages,
    words: ctx.words,
    logs: ctx.logs,
  }));
});

afterEach(() => {
  Math.random = originalRandom;
  cleanup();
  vi.useRealTimers();
});

describe('language selection', () => {
  it('renders the language selector when no language is selected', () => {
    ctx.languages = ['German', 'Slovensky'];
    renderQuiz();
    expect(screen.getByRole('heading', { name: 'Vocab Practice' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'German' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Slovensky' })).toBeInTheDocument();
  });

  it('shows onboarding buttons when there are no languages', () => {
    renderQuiz();
    expect(screen.getByRole('button', { name: 'Load German (Deutsch)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Load Slovak (Slovensky)' })).toBeInTheDocument();
  });

  it('warns when a selected language has no vocab', async () => {
    ctx.languages = ['German'];
    ctx.words = { German: [] };
    renderQuiz();
    await clickLanguage('German');
    expect(window.alert).toHaveBeenCalledWith(
      'This language has no vocab yet. Add vocab in the Words section.'
    );
  });

  it('starts a quiz when a language with vocab is selected', async () => {
    const input = await startQuiz();
    expect(screen.getByText('Hallo')).toBeInTheDocument();
    expect(input).toBeInTheDocument();
  });

  it('loads a default vocabulary from the bundled JSON', async () => {
    const list = [makeWord('x1', 'Haus', 'House')];
    ctx.addNewLanguage.mockResolvedValue(true);
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => list });
    renderQuiz();
    fireEvent.click(screen.getByRole('button', { name: 'Load German (Deutsch)' }));
    await flush();
    expect(ctx.addNewLanguage).toHaveBeenCalledWith('Deutsch');
    expect(ctx.importWordPairs).toHaveBeenCalledWith('Deutsch', list);
    expect(window.alert).toHaveBeenCalledWith('Successfully imported 1 words for Deutsch!');
  });
});

describe('answering', () => {
  it('advances to the next word on a correct answer and logs it', async () => {
    const input = await startQuiz();
    answerCurrent(input, 'Hello');
    await flush();
    expect(screen.getByText('Danke')).toBeInTheDocument();
    expect(ctx.logAction).toHaveBeenCalledWith('German', expect.objectContaining({ id: '1' }), true);
  });

  it('shows Correct! feedback and a correct score increment', async () => {
    await startQuiz();
    typeAndEnter('Hello');
    await flush();
    expect(screen.getByText('Correct!')).toBeInTheDocument();
    expect(screen.getByText('Score: 1')).toBeInTheDocument();
    expect(screen.getByText('Progress: 1 / 4')).toBeInTheDocument();
    advance(1500);
    expect(screen.queryByText('Correct!')).not.toBeInTheDocument();
  });

  it('does not advance on an incorrect answer and shows Try again!', async () => {
    await startQuiz();
    typeAndEnter('wrong');
    await flush();
    expect(screen.getByText('Try again!')).toBeInTheDocument();
    expect(screen.getByText('Hallo')).toBeInTheDocument(); // still on the same word
    expect(ctx.logAction).not.toHaveBeenCalled();
    advance(1000);
  });

  it('shows gender diagnostics for mismatched German determiners', async () => {
    await startQuiz([makeWord('1', 'Tisch', 'der Tisch')]);
    typeAndEnter('die Tisch');
    await flush();
    expect(screen.getByText('Incorrect gender!')).toBeInTheDocument();
    advance(1000);
  });

  it('shows "Mind the spaces!" when only whitespace differs', async () => {
    await startQuiz([makeWord('1', 'Test', 'zwei Worte')]);
    typeAndEnter('zweiWorte');
    await flush();
    expect(screen.getByText('Mind the spaces!')).toBeInTheDocument();
    advance(1000);
  });

  it('shows "Case sensitive!" when only casing differs', async () => {
    await startQuiz([makeWord('1', 'Test', 'Berlin')]);
    typeAndEnter('berlin');
    await flush();
    expect(screen.getByText('Case sensitive!')).toBeInTheDocument();
    advance(1000);
  });

  it('shows the combined spacing/case diagnostic', async () => {
    await startQuiz([makeWord('1', 'Test', 'Berlin Tag')]);
    typeAndEnter('berlintag');
    await flush();
    expect(screen.getByText('Careful with spaces and case sensitivity!')).toBeInTheDocument();
    advance(1000);
  });
});

describe('hint flow and re-insertion', () => {
  it('shows the answer, disables the input and logs a wrong attempt', async () => {
    await startQuiz();
    fireEvent.click(screen.getByRole('button', { name: /Show Answer/ }));
    await flush();
    expect(screen.getByText('Hello')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Please wait...')).toBeDisabled();
    expect(ctx.logAction).toHaveBeenCalledWith('German', expect.objectContaining({ id: '1' }), false);
    advance(4000);
    expect(screen.getByPlaceholderText('Enter translation')).not.toBeDisabled();
  });

  it('does not award a score for a correct answer after the hint was shown', async () => {
    const input = await startQuiz();
    fireEvent.click(screen.getByRole('button', { name: /Show Answer/ }));
    await flush();
    advance(4000);
    answerCurrent(input, 'Hello');
    await flush();
    expect(screen.getByText('Score: 0')).toBeInTheDocument();
    expect(screen.getByText('Danke')).toBeInTheDocument();
    advance(2000);
  });

  it('re-inserts the hinted word wordSpacing positions ahead so it repeats later', async () => {
    // wordSpacing = 3 -> insert at index 2: queue becomes [w2, w3, w1, w4]
    const input = await startQuiz();
    fireEvent.click(screen.getByRole('button', { name: /Show Answer/ }));
    await flush();
    advance(4000);

    // answer the current (hinted) word: no score
    answerCurrent(input, 'Hello');
    await flush();
    advance(2000);
    expect(screen.getByText('Danke')).toBeInTheDocument(); // w2

    answerCurrent(input, 'Thanks');
    await flush();
    advance(2000);
    expect(screen.getByText('Ja')).toBeInTheDocument(); // w3

    // 3 words later the hinted word comes back
    answerCurrent(input, 'Yes');
    await flush();
    advance(2000);
    expect(screen.getByText('Hallo')).toBeInTheDocument(); // w1 again
  });

  it('awards score when the re-inserted word is answered correctly without a hint', async () => {
    const input = await startQuiz();
    fireEvent.click(screen.getByRole('button', { name: /Show Answer/ }));
    await flush();
    advance(4000);

    answerCurrent(input, 'Hello');
    await flush();
    advance(2000);
    expect(screen.getByText('Score: 0')).toBeInTheDocument();

    answerCurrent(input, 'Thanks');
    await flush();
    advance(2000);
    answerCurrent(input, 'Yes');
    await flush();
    advance(2000); // now on w1 again

    answerCurrent(input, 'Hello');
    await flush();
    advance(2000);
    // The re-inserted word is worth a point, but the quiz is not over yet:
    // the remaining words in the queue (including the re-inserted copy) must
    // still be answered before the results screen appears.
    expect(screen.getByText('Score: 3')).toBeInTheDocument();
    expect(screen.queryByText('Quiz Completed!')).not.toBeInTheDocument();
    expect(ctx.logAction).toHaveBeenCalledWith('German', expect.objectContaining({ id: '1' }), true);
  });

  it('respects the configured wordSpacing when re-inserting', async () => {
    ctx.wordSpacing = 1; // repeats immediately as the next card
    const input = await startQuiz();
    fireEvent.click(screen.getByRole('button', { name: /Show Answer/ }));
    await flush();
    advance(4000);
    answerCurrent(input, 'Hello');
    await flush();
    advance(2000);
    expect(screen.getByText('Hallo')).toBeInTheDocument(); // w1 immediately again
  });
});

describe('quiz completion and restart', () => {
  const smallWords = () => [
    makeWord('1', 'Hallo', 'Hello'),
    makeWord('2', 'Danke', 'Thanks'),
    makeWord('3', 'Ja', 'Yes'),
  ];

  const playThroughQuiz = () => {
    typeAndEnter('Hello');
    advance(2000);
    typeAndEnter('Thanks');
    advance(2000);
    typeAndEnter('Yes');
    advance(2000);
  };

  it('shows the results screen with the final score out of the quiz size', async () => {
    await startQuiz(smallWords(), { listSize: 3 });
    playThroughQuiz();
    expect(screen.getByText('Quiz Completed!')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('out of 3')).toBeInTheDocument();
  });

  it('runs through the full queue including re-inserted words before showing results', async () => {
    const twentyWords = Array.from({ length: 20 }, (_, i) =>
      makeWord(String(i + 1), `W${i + 1}`, `T${i + 1}`)
    );
    await startQuiz(twentyWords, { listSize: 20 });

    // Hint the first word so a copy is re-inserted into the review queue. The
    // quiz must keep going past the 20th word: repeated words only stop the
    // quiz once the whole queue (including the re-inserted copy) is exhausted.
    fireEvent.click(screen.getByRole('button', { name: /Show Answer/ }));
    await flush();
    advance(4000);

    // Answer every presented card (reading its wordA from the DOM) until the
    // quiz ends. The queue holds 21 cards: 20 words + the re-inserted copy.
    let answered = 0;
    while (screen.queryByPlaceholderText('Enter translation')) {
      const wordA = document.querySelector('.word-a').textContent;
      typeAndEnter(`T${wordA.slice(1)}`);
      advance(2000);
      answered++;
    }

    expect(answered).toBe(21);
    expect(screen.getByText('Quiz Completed!')).toBeInTheDocument();
    expect(screen.getByText('out of 20')).toBeInTheDocument();
  });

  it('does not restart the quiz when Enter is pressed on the results screen', async () => {
    await startQuiz(smallWords(), { listSize: 3 });
    playThroughQuiz();
    expect(screen.getByText('Quiz Completed!')).toBeInTheDocument();

    // When the quiz ends, the input unmounts and focus falls to <body>.
    // Pressing Enter here must NOT start a new quiz and reset the progress bar.
    fireEvent.keyDown(window, { key: 'Enter' });
    await flush();

    expect(screen.getByText('Quiz Completed!')).toBeInTheDocument();
    expect(screen.queryByText(/Progress: 0 \/ 3/)).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Enter translation')).not.toBeInTheDocument();
  });

  it('starts a new quiz from the results screen without a vocab warning', async () => {
    await startQuiz(smallWords(), { listSize: 3 });
    playThroughQuiz();

    window.alert.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /Start New Quiz/ }));
    await flush();
    expect(window.alert).not.toHaveBeenCalled();
    expect(screen.getByText('Hallo')).toBeInTheDocument();
    expect(screen.getByText('Progress: 0 / 3')).toBeInTheDocument();
  });

  it('switches language from the results screen back to the selector', async () => {
    await startQuiz(smallWords(), { listSize: 3 });
    playThroughQuiz();

    fireEvent.click(screen.getByRole('button', { name: /Switch Language/ }));
    expect(screen.getByRole('heading', { name: 'Vocab Practice' })).toBeInTheDocument();
  });

  it('does not show a 0/max progress label on the results screen', async () => {
    await startQuiz(smallWords(), { listSize: 3 });
    playThroughQuiz();
    // Bug lock: the progress indicator must not regress to 0/N on completion
    expect(screen.queryByText(/Progress: 0 \/ 3/)).not.toBeInTheDocument();
  });

  it('restarts the quiz from the restart button during a quiz', async () => {
    await startQuiz(smallWords(), { listSize: 3 });
    typeAndEnter('Hello');
    advance(2000);
    expect(screen.getByText('Danke')).toBeInTheDocument();
    expect(screen.getByText('Progress: 1 / 3')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /restart/i }));
    await flush();
    expect(screen.getByText('Hallo')).toBeInTheDocument();
    expect(screen.getByText('Progress: 0 / 3')).toBeInTheDocument();
  });
});

describe('quiz state persistence', () => {
  it('restores an in-progress quiz from localStorage when remounting', async () => {
    ctx.languages = ['German'];
    ctx.words = { German: germanWords() };
    const { unmount } = renderQuiz();
    await clickLanguage('German');
    expect(screen.getByText('Hallo')).toBeInTheDocument();

    // Simulate navigating to another view: PlayView unmounts and remounts.
    unmount();
    renderQuiz();

    expect(screen.getByText('Hallo')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Enter translation')).toBeInTheDocument();
    expect(screen.getByText('Progress: 0 / 4')).toBeInTheDocument();
  });

  it('does not resume a completed quiz after navigating away and back', async () => {
    ctx.languages = ['German'];
    ctx.words = { German: germanWords() };
    ctx.listSize = 4;
    const { unmount } = renderQuiz();
    await clickLanguage('German');

    typeAndEnter('Hello');
    advance(2000);
    typeAndEnter('Thanks');
    advance(2000);
    typeAndEnter('Yes');
    advance(2000);
    typeAndEnter('No');
    advance(2000);
    expect(screen.getByText('Quiz Completed!')).toBeInTheDocument();

    // Simulate navigating to another view and back. A finished quiz must not
    // be resurrected from localStorage with more cards to answer.
    unmount();
    renderQuiz();

    expect(screen.queryByPlaceholderText('Enter translation')).not.toBeInTheDocument();
    expect(screen.getByText('Quiz Completed!')).toBeInTheDocument();
  });
});

describe('quiz sizing and ordering', () => {
  it('limits the quiz to listSize words', async () => {
    await startQuiz(germanWords(), { listSize: 2 });
    expect(screen.getByText('Progress: 0 / 2')).toBeInTheDocument();
  });

  it('picks the highest retention-gain words first', async () => {
    const words = [
      makeWord('1', 'High', 'x', { fsrsPriority: 10 }),
      makeWord('2', 'Low', 'y', { fsrsPriority: 1 }),
      makeWord('3', 'Mid', 'z', { fsrsPriority: 5 }),
    ];
    await startQuiz(words, { listSize: 2 });
    // Sorted descending by fsrsPriority -> High, Mid; first word is High.
    expect(screen.getByText('High')).toBeInTheDocument();
    expect(screen.getByText('Progress: 0 / 2')).toBeInTheDocument();
  });
});

describe('keyboard shortcuts', () => {
  it('triggers the hint with Cmd+J', async () => {
    await startQuiz();
    fireEvent.keyDown(window, { key: 'j', metaKey: true });
    expect(screen.getByText('Hello')).toBeInTheDocument();
    expect(ctx.logAction).toHaveBeenCalledWith('German', expect.objectContaining({ id: '1' }), false);
    advance(4000);
  });

  it('starts a new quiz from the results screen with N', async () => {
    await startQuiz(germanWords(), { listSize: 1 });
    typeAndEnter('Hello');
    advance(2000);
    expect(screen.getByText('Quiz Completed!')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'n' });
    await flush();
    expect(screen.getByText('Hallo')).toBeInTheDocument();
  });
});
