export type AnswerResult =
  | 'correct'
  | 'empty'
  | 'gender'
  | 'spaces'
  | 'case'
  | 'spacesAndCase'
  | 'accents'
  | 'close'
  | 'wrong';

/** Articles that differ only by gender, for German, French, Spanish, Italian and Portuguese. */
const ARTICLE_GROUPS = [
  ['der', 'die', 'das'],
  ['ein', 'eine'],
  ['le', 'la'],
  ['un', 'une'],
  ['el', 'la'],
  ['los', 'las'],
  ['un', 'una', 'uno', "un'"],
  ['il', 'lo', 'la'],
  ['i', 'gli', 'le'],
  ['o', 'a'],
  ['os', 'as'],
  ['um', 'uma'],
];

// The same letter can be typed as one character or as a letter plus an accent.
const normalise = (text: string) => text.normalize('NFC').replace(/[’‘`´]/g, "'").trim();
const withoutSpaces = (text: string) => text.replace(/\s+/g, '');
const withoutAccents = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '');

function onlyGenderDiffers(input: string, expected: string): boolean {
  const [inputArticle = '', ...inputRest] = input.toLowerCase().split(/\s+/);
  const [article = '', ...rest] = expected.toLowerCase().split(/\s+/);
  return (
    rest.length > 0 &&
    inputArticle !== article &&
    inputRest.join(' ') === rest.join(' ') &&
    ARTICLE_GROUPS.some((group) => group.includes(inputArticle) && group.includes(article))
  );
}

const ARTICLES = new Set(ARTICLE_GROUPS.flat());
/** One mistake is allowed for every this many letters, so short words need an exact match. */
const LETTERS_PER_MISTAKE = 4;
const MAX_MISTAKES = 3;

/** The letters that matter for a near miss: no article, accents, capitals or spaces. */
function core(text: string): string {
  const [first = '', ...rest] = normalise(text).toLowerCase().split(/\s+/);
  const words = rest.length > 0 && ARTICLES.has(first) ? rest : [first.replace(/^(l|un)'(?=.)/, ''), ...rest];
  return withoutAccents(words.join(''));
}

/** Letters to add, remove, replace or swap with their neighbour to turn one text into the other. */
function countMistakes(a: readonly string[], b: readonly string[]): number {
  let beforePrevious: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const replaced = (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      let best = Math.min(replaced, (previous[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, (beforePrevious[j - 2] ?? 0) + 1);
      }
      row.push(best);
    }
    beforePrevious = previous;
    previous = row;
  }
  return previous[b.length] ?? 0;
}

function isNearMiss(input: string, expected: string, otherAnswers: readonly string[]): boolean {
  const typed = core(input);
  const target = core(expected);
  if (typed === target) return true;
  const [a, b] = [[...typed], [...target]];
  const allowed = Math.min(MAX_MISTAKES, Math.floor(b.length / LETTERS_PER_MISTAKE));
  if (Math.abs(a.length - b.length) > allowed || countMistakes(a, b) > allowed) return false;
  // Another word from the list is a mix-up, not a typo.
  return !otherAnswers.some((other) => core(other) === typed);
}

/**
 * Compares an answer with the expected text, and says what is wrong if it is close.
 *
 * @param otherAnswers the answers to the other words, which never count as close
 */
export function checkAnswer(
  rawInput: string,
  rawExpected: string,
  otherAnswers: readonly string[] = [],
): AnswerResult {
  const input = normalise(rawInput);
  const expected = normalise(rawExpected);
  if (!input) return 'empty';
  if (input === expected) return 'correct';
  if (onlyGenderDiffers(input, expected)) return 'gender';
  if (withoutSpaces(input) === withoutSpaces(expected)) return 'spaces';
  if (input.toLowerCase() === expected.toLowerCase()) return 'case';
  const looseInput = withoutSpaces(input).toLowerCase();
  const looseExpected = withoutSpaces(expected).toLowerCase();
  if (looseInput === looseExpected) return 'spacesAndCase';
  if (withoutAccents(looseInput) === withoutAccents(looseExpected)) return 'accents';
  return isNearMiss(input, expected, otherAnswers) ? 'close' : 'wrong';
}

/** Whether an answer shows that the word was nearly remembered. */
export const isClose = (result: AnswerResult): boolean => result !== 'wrong' && result !== 'empty';
