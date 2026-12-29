import { beforeEach, describe, expect, it } from 'vitest';
import { DAY_MS, NEW_CARD, type Card } from '../../shared/fsrs';
import type { Word } from '../../shared/types';
import {
  answerCorrectly,
  createQuiz,
  hideAnswer,
  loadQuiz,
  noteCloseGuess,
  removeMissing,
  saveQuiz,
  selectWords,
  showAnswer,
  type Quiz,
  type QuizStep,
} from './quiz';

const words: Word[] = ['a', 'b', 'c', 'd', 'e'].map((id) => ({
  id,
  languageId: 'x',
  wordA: id,
  wordB: id,
  createdAt: 0,
  updatedAt: 0,
  deleted: false,
}));

const keepOrder = () => 0.999;
const known = () => false;
const unseen = () => true;
const ids = (quiz: Quiz) => quiz.queue.map((item) => item.wordId).join('');

/** Plays a series of actions, and collects what would be logged. */
function play(actions: ('right' | 'hint')[], quiz = createQuiz('x', words, known, keepOrder), spacing = 3) {
  const logs: QuizStep['log'][] = [];
  for (const action of actions) {
    const step = action === 'right' ? answerCorrectly(quiz) : showAnswer(quiz, spacing, 1000);
    if (step.log) logs.push(step.log);
    quiz = hideAnswer(step.quiz);
  }
  return { quiz, logs };
}

describe('a quiz', () => {
  it('gives full marks when every answer is right', () => {
    const { quiz, logs } = play(['right', 'right', 'right', 'right', 'right']);
    expect(quiz).toMatchObject({ queue: [], total: 5, completed: 5, score: 5 });
    expect(logs).toEqual(words.map((w) => ({ wordId: w.id, correct: true, close: false })));
  });

  it('repeats a word whose answer was shown, three words later', () => {
    const { quiz } = play(['hint']);
    expect(ids(quiz)).toBe('abcade');
    expect(ids(play(['hint'], undefined, 1).quiz)).toBe('aabcde');
    expect(ids(play(['right', 'right', 'right', 'right', 'hint']).quiz)).toBe('ee');
  });

  it('gives no point for a word whose answer was shown, and logs it once', () => {
    const { quiz, logs } = play(['hint', 'right', 'right', 'right', 'right', 'right', 'right']);
    expect(quiz).toMatchObject({ queue: [], completed: 5, score: 4 });
    expect(logs.filter((log) => log?.wordId === 'a')).toEqual([{ wordId: 'a', correct: false, close: false }]);
    expect(logs).toHaveLength(5);
  });

  it('logs a close guess as a miss that was close, for that word only', () => {
    const start = createQuiz('x', words, known, keepOrder);
    const { logs } = play(['hint', 'hint', 'right', 'hint'], noteCloseGuess(start));
    expect(logs).toEqual([
      { wordId: 'a', correct: false, close: true },
      { wordId: 'b', correct: false, close: false },
    ]);
  });

  it('forgets a close guess once the word is answered', () => {
    const { logs } = play(['right'], noteCloseGuess(createQuiz('x', words, known, keepOrder)));
    expect(logs).toEqual([{ wordId: 'a', correct: true, close: false }]);
  });

  it('ignores close guesses once the word is logged', () => {
    const { quiz } = play(['hint']);
    expect(noteCloseGuess(quiz)).toBe(quiz);
  });

  it('only counts the word as completed at the repeat', () => {
    expect(play(['hint', 'right']).quiz.completed).toBe(0);
  });

  it('can show the same answer twice without another repeat or log', () => {
    const once = play(['hint']);
    const twice = play(['hint', 'hint']);
    expect(ids(twice.quiz)).toBe(ids(once.quiz));
    expect(twice.logs).toEqual(once.logs);
  });

  it('keeps repeating a word until it is answered without help', () => {
    const two = createQuiz('x', words.slice(0, 2), known, keepOrder);
    const { quiz, logs } = play(['hint', 'right', 'right', 'hint', 'right', 'right'], two);
    expect(quiz).toMatchObject({ queue: [], completed: 2, score: 1 });
    expect(logs).toHaveLength(2);
  });

  it('ignores answers while the answer is visible', () => {
    const { quiz } = showAnswer(createQuiz('x', words, known, keepOrder), 3, 1000);
    expect(answerCorrectly(quiz)).toEqual({ quiz, log: null });
  });

  it('keeps the answer of a new word until the user continues, also at its repeat', () => {
    const first = showAnswer(createQuiz('x', words.slice(0, 1), unseen), 3, 1000);
    expect(first).toMatchObject({ quiz: { hintUntil: 'continue' }, log: { correct: false } });
    const repeat = answerCorrectly(hideAnswer(first.quiz)).quiz;
    expect(showAnswer(repeat, 3, 1000)).toMatchObject({ quiz: { hintUntil: 'continue' }, log: null });
  });

  it('hides the answer of a known word after a while', () => {
    expect(showAnswer(createQuiz('x', words, known), 3, 1000).quiz.hintUntil).toBe(1000);
  });

  it('drops words that were deleted meanwhile', () => {
    const { quiz } = play(['hint']);
    const next = removeMissing(quiz, (id) => id !== 'a');
    expect(ids(next)).toBe('bcde');
    expect(next.total).toBe(4);
    expect(removeMissing(quiz, () => true)).toBe(quiz);
  });
});

describe('selectWords', () => {
  const now = Date.UTC(2026, 0, 100);

  /** A word last seen `daysAgo`, whose recall falls to 90% after `stability` days. */
  const seen = (stability: number, daysAgo: number): Card => ({
    stability,
    difficulty: 5,
    lastReviewAt: now - daysAgo * DAY_MS,
    reviewCount: 3,
    correctCount: 3,
  });
  const pick = (cards: Record<string, Card>, size: number) =>
    selectWords(words, (id) => cards[id] ?? NEW_CARD, { now, size }).map((w) => w.id);

  it('takes due words before new ones, most useful first', () => {
    // Just due, solid, and mostly forgotten.
    const cards = { a: seen(10, 11), b: seen(100, 1), c: seen(2, 60) };
    expect(pick(cards, 2)).toEqual(['c', 'a']);
    expect(pick(cards, 4).slice(0, 2)).toEqual(['c', 'a']);
    expect(pick(cards, 4).slice(2).sort()).toEqual(['d', 'e']);
  });

  it('has no new words while enough known ones are due', () => {
    const due = seen(10, 11);
    expect(pick({ a: due, b: due, c: due }, 3).sort()).toEqual(['a', 'b', 'c']);
  });

  it('fills up with words that are not due yet, weakest first', () => {
    const cards = { a: seen(100, 1), b: seen(10, 9), c: seen(10, 11), d: seen(100, 1), e: seen(100, 1) };
    expect(pick(cards, 2)).toEqual(['c', 'b']);
    expect(pick(cards, 5)).toHaveLength(5);
  });

  it('varies between equally useful words', () => {
    const pickNew = (random: () => number) =>
      selectWords(words, () => NEW_CARD, { now, size: 2 }, random).map((w) => w.id);
    expect(pickNew(() => 0)).not.toEqual(pickNew(keepOrder));
  });
});

describe('saving', () => {
  beforeEach(() => localStorage.clear());

  it.each([known, unseen])('restores an unfinished quiz, including a visible answer', (isNew) => {
    const { quiz } = showAnswer(createQuiz('x', words, isNew), 3, 5000);
    saveQuiz('me', quiz);
    expect(loadQuiz('me')).toEqual(quiz);
    expect(loadQuiz('someone-else')).toBeNull();
  });

  it('restores a close guess', () => {
    saveQuiz('me', noteCloseGuess(createQuiz('x', words, known)));
    const quiz = loadQuiz('me');
    if (!quiz) throw new Error('No quiz');
    expect(showAnswer(quiz, 3, 1000).log?.close).toBe(true);
  });

  it('forgets a finished quiz', () => {
    const quiz = createQuiz('x', words, known);
    saveQuiz('me', quiz);
    saveQuiz('me', { ...quiz, queue: [] });
    expect(loadQuiz('me')).toBeNull();
  });

  it.each(['not json', '{}', '{"languageId":"x","queue":[null],"total":1,"completed":0,"score":0,"hintUntil":null}'])(
    'ignores damaged data: %s',
    (text) => {
      localStorage.setItem('vocablearning.quiz.me', text);
      expect(loadQuiz('me')).toBeNull();
    },
  );
});
