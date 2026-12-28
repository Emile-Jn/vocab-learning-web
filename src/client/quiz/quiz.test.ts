import { beforeEach, describe, expect, it } from 'vitest';
import { cardFromReviews, DAY_MS, NEW_CARD } from '../../shared/fsrs';
import type { Word } from '../../shared/types';
import {
  answerCorrectly,
  createQuiz,
  hideAnswer,
  loadQuiz,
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
const ids = (quiz: Quiz) => quiz.queue.map((item) => item.wordId).join('');

/** Plays a series of actions, and collects what would be logged. */
function play(actions: ('right' | 'hint')[], quiz = createQuiz('x', words, keepOrder), spacing = 3) {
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
    expect(logs).toEqual(words.map((w) => ({ wordId: w.id, correct: true })));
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
    expect(logs.filter((log) => log?.wordId === 'a')).toEqual([{ wordId: 'a', correct: false }]);
    expect(logs).toHaveLength(5);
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
    const two = createQuiz('x', words.slice(0, 2), keepOrder);
    const { quiz, logs } = play(['hint', 'right', 'right', 'hint', 'right', 'right'], two);
    expect(quiz).toMatchObject({ queue: [], completed: 2, score: 1 });
    expect(logs).toHaveLength(2);
  });

  it('ignores answers while the answer is visible', () => {
    const { quiz } = showAnswer(createQuiz('x', words, keepOrder), 3, 1000);
    expect(answerCorrectly(quiz)).toEqual({ quiz, log: null });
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

  it('takes the words that gain most from a review', () => {
    const fresh = cardFromReviews([0, 5, 20, 60].map((d) => ({ reviewedAt: now - (61 - d) * DAY_MS, correct: true })));
    const cards = new Map([
      ['a', fresh],
      ['c', fresh],
    ]);
    const chosen = selectWords(words, (id) => cards.get(id) ?? NEW_CARD, { now, horizonDays: 7, size: 3 });
    expect(chosen.map((w) => w.id).sort()).toEqual(['b', 'd', 'e']);
  });

  it('varies between equally useful words', () => {
    const pick = (random: () => number) =>
      selectWords(words, () => NEW_CARD, { now, horizonDays: 7, size: 2 }, random).map((w) => w.id);
    expect(pick(() => 0)).not.toEqual(pick(keepOrder));
  });
});

describe('saving', () => {
  beforeEach(() => localStorage.clear());

  it('restores an unfinished quiz, including a visible answer', () => {
    const { quiz } = showAnswer(createQuiz('x', words), 3, 5000);
    saveQuiz('me', quiz);
    expect(loadQuiz('me')).toEqual(quiz);
    expect(loadQuiz('someone-else')).toBeNull();
  });

  it('forgets a finished quiz', () => {
    const quiz = createQuiz('x', words);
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
