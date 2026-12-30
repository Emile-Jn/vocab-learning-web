import { createContext, useContext } from 'react';
import { LOCALES } from '../../shared/limits';
import type { InterfaceLocale } from '../../shared/types';
import { de } from './de';
import { en, type MessageKey, type Messages } from './en';
import { es } from './es';
import { fr } from './fr';
import { it } from './it';

export const MESSAGES: Record<InterfaceLocale, Messages> = { en, fr, de, it, es };

/** Each language in its own name. */
export const LOCALE_NAMES: Record<InterfaceLocale, string> = {
  en: 'English',
  fr: 'Français',
  de: 'Deutsch',
  it: 'Italiano',
  es: 'Español',
};

export type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;

export function browserLocale(preferred: readonly string[] = navigator.languages): InterfaceLocale {
  for (const tag of preferred) {
    const match = LOCALES.find((locale) => locale === tag.slice(0, 2).toLowerCase());
    if (match) return match;
  }
  return 'en';
}

/**
 * Messages contain placeholders such as `{name}`. `{count|word|words}` stands
 * for the number followed by the form that fits it: "1 word", "2 words".
 */
export function translator(locale: InterfaceLocale): Translate {
  const numbers = new Intl.NumberFormat(locale);
  const plurals = new Intl.PluralRules(locale);
  return (key, params = {}) =>
    MESSAGES[locale][key].replace(
      /\{(\w+)(?:\|([^|}]+)\|([^|}]+))?\}/g,
      (placeholder, name: string, one?: string, other?: string) => {
        const value = params[name];
        if (value === undefined) return placeholder;
        if (typeof value === 'string') return value;
        const number = numbers.format(value);
        return other ? `${number} ${plurals.select(value) === 'one' ? one : other}` : number;
      },
    );
}

const wholeMinutes = (ms: number) => (ms > 0 ? Math.max(1, Math.round(ms / 60_000)) : 0);

/** The time as it is shown, so that a difference fits the two times next to it. */
export const roundDuration = (ms: number) => wholeMinutes(ms) * 60_000;

/**
 * Formats milliseconds, such as "1h 5m". Any time at all is at least a minute,
 * and from 10 hours on, the minutes are left out.
 */
export function durationFormatter(locale: InterfaceLocale): (ms: number) => string {
  const unit = (name: 'hour' | 'minute') =>
    new Intl.NumberFormat(locale, { style: 'unit', unit: name, unitDisplay: 'narrow' });
  const hourFormat = unit('hour');
  const minuteFormat = unit('minute');
  return (ms) => {
    const minutes = wholeMinutes(ms);
    if (minutes < 60) return minuteFormat.format(minutes);
    if (minutes >= 600) return hourFormat.format(Math.round(minutes / 60));
    const hours = hourFormat.format(Math.floor(minutes / 60));
    return minutes % 60 ? `${hours} ${minuteFormat.format(minutes % 60)}` : hours;
  };
}

export interface I18n {
  locale: InterfaceLocale;
  t: Translate;
}

export const I18nContext = createContext<I18n>({ locale: 'en', t: translator('en') });

export const useI18n = () => useContext(I18nContext);
