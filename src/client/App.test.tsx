import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DAY_MS } from '../shared/fsrs';
import { Dashboard, SessionRoot } from './App';
import { ToastProvider } from './components/Toasts';
import { parseWordList } from './data/importers';
import { GUEST, MemoryStorage, openStorage } from './data/storage';
import { VocabStore } from './data/store';
import { playSound } from './sounds';

vi.mock('./sounds', () => ({ loadSounds: vi.fn(), playSound: vi.fn() }));

let store: VocabStore;
let user: UserEvent;

const PAIRS: Record<string, string> = { 'la maison': 'das Haus', 'le chien': 'der Hund', 'la fleur': 'die Blume' };

function addWords(count = 3) {
  store.addLanguage('Deutsch');
  for (const [wordA, wordB] of Object.entries(PAIRS).slice(0, count)) store.addWord('deutsch', wordA, wordB);
}

/** Adds words that were asked before, so they are not new. */
function addKnownWords(count: number) {
  addWords(count);
  for (const word of store.getState().words.get('deutsch') ?? []) store.addReview(word.id, true);
}

const renderApp = (userInfo: { id: string; name: string; email: string } | null = null) =>
  render(
    <SessionRoot session={{ owner: userInfo?.id ?? GUEST, user: userInfo, store, sync: null, durable: true }}>
      <ToastProvider>
        <Dashboard />
      </ToastProvider>
    </SessionRoot>,
  );

const click = (name: string | RegExp) => user.click(screen.getByRole('button', { name }));
const openTab = async (name: string) => {
  const link = within(screen.getAllByRole('navigation')[0] as HTMLElement).getByRole('link', { name });
  await user.click(link);
};
const answerInput = () => screen.getByRole('textbox', { name: 'Enter translation' });
const askedWord = () => Object.keys(PAIRS).find((word) => screen.queryByText(word)) ?? '';
const answerRight = () => user.type(answerInput(), `${PAIRS[askedWord()]}{Enter}`);
const allReviews = () => [...store.getState().reviews.values()].flat();

beforeEach(async () => {
  vi.mocked(playSound).mockClear();
  // The settings page asks which sign-in providers exist.
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(Response.json({ providers: { google: true, github: false }, devLogin: false }))));
  user = userEvent.setup();
  store = await VocabStore.open(new MemoryStorage());
});

describe('Play', () => {
  it('runs a whole quiz: score, one log per word, results, and a new quiz with N', async () => {
    addWords();
    renderApp();
    await click('Deutsch');
    expect(answerInput()).toHaveFocus();
    await answerRight();
    expect(screen.getByText('Correct!')).toBeInTheDocument();
    expect(screen.getByText('Progress: 1 / 3')).toBeInTheDocument();
    await answerRight();
    await answerRight();
    expect(screen.getByText('Quiz Completed!')).toBeInTheDocument();
    expect(screen.getByText('out of 3')).toBeInTheDocument();
    expect(allReviews().map((r) => r.correct)).toEqual([true, true, true]);

    await user.keyboard('{Enter}');
    expect(screen.getByText('Quiz Completed!')).toBeInTheDocument();
    await user.keyboard('n');
    expect(answerInput()).toHaveValue('');
    expect(screen.getByText('Progress: 0 / 3')).toBeInTheDocument();
  });

  it('plays one sound for every answer, and none when sounds are off', async () => {
    addWords();
    renderApp();
    await click('Deutsch');
    await user.type(answerInput(), 'falsch{Enter}');
    await user.clear(answerInput());
    await answerRight();
    await answerRight();
    expect(vi.mocked(playSound).mock.calls).toEqual([['wrong'], ['applepay'], ['applepay']]);
    act(() => store.updateSettings({ soundOn: false }));
    await answerRight();
    expect(playSound).toHaveBeenCalledTimes(3);
  });

  it('explains a wrong answer and accepts a new one at once', async () => {
    addWords(1);
    renderApp();
    await click('Deutsch');
    await user.type(answerInput(), 'der Haus{Enter}');
    expect(screen.getByText('Incorrect gender!')).toBeInTheDocument();
    expect(allReviews()).toEqual([]);
    await user.clear(answerInput());
    await answerRight();
    expect(screen.getByText('Quiz Completed!')).toBeInTheDocument();
  });

  it('says when a guess is close, and records it if the answer is shown after all', async () => {
    addWords(1);
    const { unmount } = renderApp();
    await click('Deutsch');
    await user.type(answerInput(), 'das Hau{Enter}');
    expect(screen.getByText('Almost!')).toBeInTheDocument();
    await user.clear(answerInput());
    await user.type(answerInput(), 'xyz{Enter}');
    unmount();
    renderApp();
    await click(/Show Answer/);
    expect(allReviews()).toMatchObject([{ correct: false, close: true }]);
  });

  it('counts a close guess that was typed but not submitted', async () => {
    addWords(1);
    renderApp();
    await click('Deutsch');
    await user.type(answerInput(), 'das Hau');
    await click(/Show Answer/);
    expect(allReviews()).toMatchObject([{ correct: false, close: true }]);
  });

  it('does not treat a mix-up with another word as close', async () => {
    addWords(1);
    store.addWord('deutsch', 'la souris', 'die Maus');
    for (const word of store.getState().words.get('deutsch') ?? []) store.addReview(word.id, true);
    store.updateSettings({ listSize: 5 });
    renderApp();
    await click('Deutsch');
    const other = screen.queryByText('la maison') ? 'die Maus' : 'das Haus';
    await user.type(answerInput(), `${other}{Enter}`);
    expect(screen.getByText('Try again!')).toBeInTheDocument();
    await click(/Show Answer/);
    expect(allReviews().filter((r) => !r.correct)).toMatchObject([{ close: false }]);
  });

  it('ignores Enter on an empty answer', async () => {
    addWords(1);
    renderApp();
    await click('Deutsch');
    await user.keyboard('{Enter}');
    expect(screen.queryByText('Try again!')).not.toBeInTheDocument();
  });

  it('does not treat browser shortcuts as quiz shortcuts', async () => {
    addWords(1);
    renderApp();
    await click('Deutsch');
    await answerRight();
    await user.keyboard('{Meta>}s{/Meta}');
    expect(screen.getByText('Quiz Completed!')).toBeInTheDocument();
    await user.keyboard('s');
    expect(screen.getByRole('button', { name: 'Deutsch' })).toBeInTheDocument();
  });

  it('keeps an unfinished quiz while visiting another page, and after a restart', async () => {
    addWords();
    const { unmount } = renderApp();
    await click('Deutsch');
    await answerRight();
    const next = askedWord();
    await openTab('Words');
    await openTab('Play');
    expect(screen.getByText(next)).toBeInTheDocument();
    unmount();
    renderApp();
    expect(screen.getByText(next)).toBeInTheDocument();
    expect(screen.getByText('Score: 1')).toBeInTheDocument();
  });

  it('goes back to the languages after a finished quiz', async () => {
    addWords(1);
    const { unmount } = renderApp();
    await click('Deutsch');
    await answerRight();
    unmount();
    renderApp();
    expect(screen.queryByText('Quiz Completed!')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Deutsch' })).toBeInTheDocument();
  });

  it('counts the words by how well they are known', () => {
    addWords();
    const [first] = store.getState().words.get('deutsch') ?? [];
    if (first) store.addReview(first.id, true);
    renderApp();
    const counts = screen.getAllByRole('listitem').map((item) => item.querySelector('strong')?.textContent);
    expect(counts).toEqual(['0', '0', '1', '2']);
    expect(screen.getByText('To review now: 0')).toBeInTheDocument();
  });

  it('says so when a language has no words', async () => {
    store.addLanguage('Latin');
    renderApp();
    await click('Latin');
    expect(screen.getByText(/has no words yet/)).toBeInTheDocument();
  });

  describe('showing the answer', () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('shows it for 4 seconds with Ctrl+J, repeats the word, and gives no point', async () => {
      addKnownWords(1);
      renderApp();
      await click('Deutsch');
      expect(screen.queryByText('New')).not.toBeInTheDocument();
      await user.keyboard('{Control>}j{/Control}');
      expect(screen.getByText('das Haus')).toBeInTheDocument();
      expect(answerInput()).toBeDisabled();
      act(() => void vi.advanceTimersByTime(4100));
      expect(screen.queryByText('das Haus')).not.toBeInTheDocument();
      expect(answerInput()).toHaveFocus();

      await answerRight();
      expect(screen.getByText('Progress: 0 / 1')).toBeInTheDocument();
      await answerRight();
      expect(screen.getByText('Quiz Completed!')).toBeInTheDocument();
      expect(screen.getByText('0', { selector: '.score-num' })).toBeInTheDocument();
      expect(allReviews().map((r) => r.correct)).toEqual([true, false]);
    });

    it('labels a new word, and keeps its answer until the user continues', async () => {
      addWords(1);
      const { unmount } = renderApp();
      await click('Deutsch');
      expect(screen.getByText('New')).toBeInTheDocument();
      await user.keyboard('{Control>}j{/Control}');
      act(() => void vi.advanceTimersByTime(60_000));
      expect(screen.getByText('das Haus')).toBeInTheDocument();
      unmount();
      renderApp();
      expect(screen.getByText('das Haus')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Continue/ })).toHaveFocus();
      await user.keyboard('{Enter}');
      expect(screen.queryByText('das Haus')).not.toBeInTheDocument();
      expect(answerInput()).toHaveFocus();
      expect(screen.queryByText('Try again!')).not.toBeInTheDocument();
      expect(allReviews().map((r) => r.correct)).toEqual([false]);
    });

    it('cannot be escaped by leaving the page', async () => {
      addKnownWords(1);
      const { unmount } = renderApp();
      await click('Deutsch');
      await click(/Show Answer/);
      unmount();
      renderApp();
      expect(answerInput()).toBeDisabled();
      act(() => void vi.advanceTimersByTime(4100));
      expect(answerInput()).toBeEnabled();
      await answerRight();
      expect(screen.getByText('Score: 0')).toBeInTheDocument();
    });
  });
});

describe('Calendar', () => {
  it('shows the revisions of a day when pointed at or reached with the arrow keys', async () => {
    addKnownWords(2);
    renderApp();
    const days = within(screen.getByRole('group', { name: 'Revisions per day' })).getAllByRole('button');
    const [yesterday, today] = days.slice(-2) as [HTMLElement, HTMLElement];
    expect(screen.getByText('2 revisions in 18 weeks')).toBeInTheDocument();

    await user.hover(today);
    expect(screen.getByText(/: 2 revisions, 1m$/)).toBeInTheDocument();
    await user.unhover(today);
    expect(screen.getByText('2 revisions in 18 weeks')).toBeInTheDocument();

    act(() => today.focus());
    await user.keyboard('{ArrowUp}');
    expect(yesterday).toHaveFocus();
    expect(screen.getByText(/: 0 revisions$/)).toBeInTheDocument();
  });
});

it('shows the time spent, overall and for each language', () => {
  addKnownWords(2);
  renderApp();
  const times = screen.getAllByText('Time spent (approx.):').map((title) => title.parentElement);
  expect(times).toHaveLength(2);
  for (const time of times) expect(time).toHaveTextContent('Today: 1m7 days: 1mSo far: 1m');
});

describe('Comparisons', () => {
  /** Adds reviews a number of days ago, each of another word. */
  const addReviews = (count: number, daysAgo: number) => {
    const at = Date.now() - daysAgo * DAY_MS;
    const now = vi.spyOn(Date, 'now').mockReturnValue(at);
    for (const word of (store.getState().words.get('deutsch') ?? []).slice(0, count)) store.addReview(word.id, true);
    now.mockRestore();
  };

  it('shows what is left to reach yesterday when pointed at', async () => {
    addWords(3);
    addReviews(3, 1);
    addReviews(1, 0);
    renderApp();
    const [arrow] = screen.getAllByRole('button', { name: '2 more to reach yesterday’s 3' });
    expect(arrow).toHaveClass('trend-down');
    expect(screen.getAllByText('Unique words revised:')).toHaveLength(2);

    await user.hover(arrow as HTMLElement);
    expect(screen.getByText('2 more to reach yesterday’s 3')).toBeInTheDocument();
    expect(screen.getAllByText('Unique words revised:')).toHaveLength(1);
    await user.unhover(arrow as HTMLElement);
    expect(screen.getAllByText('Unique words revised:')).toHaveLength(2);
  });

  it('compares the last 7 days with the 7 before, only overall', () => {
    addWords(3);
    addReviews(1, 8);
    addReviews(3, 2);
    renderApp();
    // Words and revisions, but not again for the language.
    expect(screen.getAllByRole('button', { name: '2 more (7 days before: 1)' })).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /yesterday/ })).not.toBeInTheDocument();
  });

  it('shows how the levels of a language changed', () => {
    addWords(3);
    addReviews(1, 8);
    addReviews(3, 2);
    renderApp();
    const unseen = screen.getByText('Never seen').closest('li');
    expect(within(unseen as HTMLElement).getByRole('img', { name: '2 fewer than 7 days ago' })).toHaveTextContent('2');
    const known = screen.getByText('Well known').closest('li');
    expect(within(known as HTMLElement).getByRole('img', { name: 'As many as 7 days ago' })).toHaveTextContent('');
  });
});

describe('Languages', () => {
  it('adds one, explaining what is wrong with a bad name', async () => {
    renderApp();
    await click('Add Language');
    await user.type(screen.getByRole('textbox'), '42{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('Use letters');
    await user.clear(screen.getByRole('textbox'));
    await user.type(screen.getByRole('textbox'), 'Français{Enter}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Français' })).toBeInTheDocument();
  });

  it('removes and recovers one', async () => {
    addWords();
    renderApp();
    await click('Remove Language');
    await click('Remove Deutsch');
    expect(screen.queryByRole('button', { name: 'Deutsch' })).not.toBeInTheDocument();
    await click('Recover Language');
    await click('Recover Deutsch');
    expect(screen.getByRole('button', { name: 'Deutsch' })).toBeInTheDocument();
    expect(store.getState().words.get('deutsch')).toHaveLength(3);
  });

  it('loads a ready-made list', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(Response.json([{ wordA: 'un', wordB: 'eins' }]))));
    renderApp();
    await click('Load Deutsch');
    expect(await screen.findByRole('button', { name: 'Deutsch' })).toBeInTheDocument();
    expect(store.getState().words.get('deutsch')).toHaveLength(1);
  });

  it('adds nothing when a list cannot be loaded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('offline'))));
    renderApp();
    await click('Load Deutsch');
    expect(await screen.findByText(/could not be loaded/)).toBeInTheDocument();
    expect(store.getState().languages).toEqual([]);
  });
});

describe('Words', () => {
  const rows = () => screen.queryAllByRole('listitem');

  it('adds a word with the keyboard', async () => {
    store.addLanguage('Deutsch');
    renderApp();
    await openTab('Words');
    await user.type(screen.getByRole('textbox', { name: 'Enter word or expression' }), 'un{Enter}');
    expect(screen.getByRole('textbox', { name: 'Enter translation' })).toHaveFocus();
    await user.keyboard('eins{Enter}');
    expect(rows()).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: 'Enter word or expression' })).toHaveFocus();
  });

  it('edits a word, and can cancel', async () => {
    addWords(1);
    renderApp();
    await openTab('Words');
    await click('Edit la maison');
    await user.keyboard(' bleue{Enter}');
    expect(rows()[0]).toHaveTextContent('la maison bleue → das Haus');
    await click('Edit la maison bleue');
    await user.keyboard('xyz{Escape}');
    expect(rows()[0]).toHaveTextContent('la maison bleue → das Haus');
  });

  it('deletes only after confirmation', async () => {
    addWords(1);
    renderApp();
    await openTab('Words');
    await click('Delete la maison');
    await user.keyboard('{Escape}');
    expect(rows()).toHaveLength(1);
    await click('Delete la maison');
    await click('Delete');
    expect(rows()).toHaveLength(0);
  });

  it('searches both sides, ignoring case and accents', async () => {
    addWords();
    store.addWord('deutsch', "l'école", 'die Schule');
    renderApp();
    await openTab('Words');
    const search = screen.getByRole('textbox', { name: 'Search words…' });
    await user.type(search, 'ECOLE');
    await waitFor(() => expect(rows()).toHaveLength(1));
    await user.clear(search);
    await user.type(search, 'hund');
    await waitFor(() => expect(rows()[0]).toHaveTextContent('le chien'));
  });

  it('shows long lists in parts', async () => {
    store.addLanguage('Deutsch');
    store.merge(parseWordList(Array.from({ length: 150 }, (_, i) => ({ wordA: `a${i}`, wordB: 'b' })), 'deutsch').data, 'incoming');
    renderApp();
    await openTab('Words');
    expect(rows()).toHaveLength(100);
    await click(/Show more/);
    expect(rows()).toHaveLength(150);
  });

  it.each([
    ['words.json', '[{"wordA":"un","wordB":"eins"},{"wordA":3}]', 'Added: 1. Updated: 0. Already there: 0. Invalid: 1.'],
    ['words.tsv', 'un\teins\ndeux\tzwei\n', 'Added: 2. Updated: 0. Already there: 0. Invalid: 0.'],
    ['words.json', '{"a":1}', /^No list of words found/],
    ['words.txt', new Uint8Array([0xe9, 0x09, 0x61]), /^The text in this file can’t be read/],
  ])('imports a file: %s, %s', async (name, content, message) => {
    store.addLanguage('Deutsch');
    renderApp();
    await openTab('Words');
    await click('Import');
    await user.upload(screen.getByTestId('file-input'), new File([content], name));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it('imports pasted text, and keeps it if it is unusable', async () => {
    store.addLanguage('Deutsch');
    renderApp();
    await openTab('Words');
    await click('Import');
    const dialog = within(screen.getByRole('dialog'));
    const field = dialog.getByRole('textbox', { name: 'Words to import' });
    const submit = dialog.getByRole('button', { name: 'Import' });
    expect(submit).toBeDisabled();

    await user.click(field);
    await user.paste('la maison');
    await user.click(submit);
    expect(screen.getByText(/^No list of words found/)).toBeInTheDocument();
    expect(field).toHaveValue('la maison');

    await user.click(field);
    await user.paste('\tdas Haus\nle chien\tder Hund');
    await user.click(submit);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(rows().map((row) => row.textContent)).toEqual([
      expect.stringContaining('la maison → das Haus'),
      expect.stringContaining('le chien → der Hund'),
    ]);
  });
});

describe('Logs', () => {
  it('lists reviews newest first, and keeps those of deleted words', async () => {
    addWords(2);
    const [first, second] = store.getState().words.get('deutsch') ?? [];
    store.addReview(first?.id ?? '', true);
    await new Promise((resolve) => setTimeout(resolve, 5));
    store.addReview(second?.id ?? '', false);
    store.deleteWord(first?.id ?? '');
    renderApp();
    await openTab('Logs');
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows[0]).toHaveTextContent(/le chien → der Hund.*No/);
    expect(rows[1]).toHaveTextContent(/la maison → das Haus.*Yes/);
  });

  it('explains an empty list', async () => {
    addWords();
    renderApp();
    await openTab('Logs');
    expect(screen.getByText(/No logs available yet/)).toBeInTheDocument();
  });
});

describe('Settings', () => {
  it('changes values within their limits', async () => {
    renderApp();
    await openTab('Settings');
    await click('Increase: Incorrect answer spacing');
    await click('Increase: Incorrect answer spacing');
    expect(store.getState().settings.wordSpacing).toBe(5);
    expect(screen.getByRole('button', { name: 'Increase: Incorrect answer spacing' })).toBeDisabled();
    await click('Decrease: List size');
    expect(store.getState().settings.listSize).toBe(15);
    await user.click(screen.getByRole('switch', { name: 'Sound effects' }));
    expect(store.getState().settings.soundOn).toBe(false);
  });

  it('switches the interface language', async () => {
    renderApp();
    await openTab('Settings');
    await user.selectOptions(screen.getByRole('combobox'), 'Français');
    expect(screen.getByRole('heading', { name: 'Réglages' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('fr');
  });

  it('switches the theme, and remembers it for the next start', async () => {
    renderApp();
    expect(document.documentElement).toHaveAttribute('data-theme', 'obsidian');
    await openTab('Settings');
    expect(within(screen.getByRole('group', { name: /^Theme/ })).getAllByRole('radio')).toHaveLength(9);
    await user.click(screen.getByRole('radio', { name: 'Chalkboard' }));
    expect(screen.getByRole('radio', { name: 'Chalkboard' })).toBeChecked();
    expect(store.getState().settings.theme).toBe('chalkboard');
    expect(document.documentElement).toHaveAttribute('data-theme', 'chalkboard');
    expect(localStorage.getItem('vocablearning.theme')).toBe('chalkboard');
  });

  it('offers a guest only the sign-in methods that are set up', async () => {
    renderApp();
    await openTab('Settings');
    expect(await screen.findByRole('button', { name: 'Continue with Google' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue with GitHub' })).not.toBeInTheDocument();
  });

  it('warns before signing out with unsent changes', async () => {
    addWords();
    renderApp({ id: 'u1', name: 'Test', email: 'test@example.test' });
    await openTab('Settings');
    expect(screen.getByText('Signed in as test@example.test')).toBeInTheDocument();
    await click('Sign out');
    expect(await screen.findByRole('dialog')).toHaveTextContent('has not received 4 changes yet');
  });
});

it('offers to move guest data into the account after signing in', async () => {
  const guest = await VocabStore.open((await openStorage(GUEST)).storage);
  guest.addLanguage('Deutsch');
  guest.addWord('deutsch', 'un', 'eins');
  await guest.saved();

  renderApp({ id: 'u2', name: 'Test', email: 'test@example.test' });
  expect(await screen.findByRole('dialog')).toHaveTextContent('1 word and 0 reviews');
  await click('Add to my account');
  expect(await screen.findByText(/Added 1 word and/)).toBeInTheDocument();
  expect(store.getState().words.get('deutsch')).toHaveLength(1);
  const { storage } = await openStorage(GUEST);
  expect((await storage.load()).words).toEqual([]);
});
