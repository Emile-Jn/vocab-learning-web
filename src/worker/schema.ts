import * as v from 'valibot';
import {
  DEFAULT_SETTINGS,
  isValidLanguageName,
  languageIdFromName,
  LOCALES,
  MAX_ID_LENGTH,
  MAX_ITEMS_PER_PUSH,
  MAX_WORD_LENGTH,
  SETTING_RANGES,
  THEMES,
  type NumericSetting,
} from '../shared/limits.ts';

const id = v.pipe(v.string(), v.minLength(1), v.maxLength(MAX_ID_LENGTH));
const time = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
const text = v.pipe(v.string(), v.maxLength(MAX_WORD_LENGTH), v.trim(), v.minLength(1));
const list = <T extends v.GenericSchema>(item: T) => v.pipe(v.array(item), v.maxLength(MAX_ITEMS_PER_PUSH));

const setting = (key: NumericSetting) =>
  v.pipe(v.number(), v.minValue(SETTING_RANGES[key].min), v.maxValue(SETTING_RANGES[key].max));

const language = v.pipe(
  v.object({ id, name: v.pipe(v.string(), v.check(isValidLanguageName)), hidden: v.boolean(), updatedAt: time }),
  v.check((item) => item.id === languageIdFromName(item.name), 'Language ID does not match its name'),
);

const word = v.object({
  id,
  languageId: id,
  wordA: text,
  wordB: text,
  createdAt: time,
  updatedAt: time,
  deleted: v.boolean(),
});

const review = v.object({
  id,
  wordId: id,
  languageId: id,
  reviewedAt: time,
  correct: v.boolean(),
  // Optional, so devices with reviews from before this was recorded can still sync.
  close: v.optional(v.boolean(), false),
});

const settings = v.object({
  value: v.object({
    soundOn: v.boolean(),
    wordSpacing: setting('wordSpacing'),
    listSize: setting('listSize'),
    hintSeconds: setting('hintSeconds'),
    locale: v.nullable(v.picklist(LOCALES)),
    // Optional, so devices with changes from before themes existed can still sync.
    theme: v.optional(v.picklist(THEMES), DEFAULT_SETTINGS.theme),
  }),
  updatedAt: time,
});

export const syncRequestSchema = v.object({
  cursor: time,
  changes: v.object({
    languages: list(language),
    words: list(word),
    reviews: list(review),
    settings: v.nullable(settings),
  }),
});
