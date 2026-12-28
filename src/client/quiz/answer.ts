export type AnswerResult =
  | 'correct'
  | 'empty'
  | 'gender'
  | 'spaces'
  | 'case'
  | 'spacesAndCase'
  | 'accents'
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

/** Compares an answer with the expected text, and says what is wrong if it is close. */
export function checkAnswer(rawInput: string, rawExpected: string): AnswerResult {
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
  return 'wrong';
}
