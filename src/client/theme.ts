import type { Theme } from '../shared/types';

/** Also read by `public/theme.js`, before the app and its data have loaded. */
const THEME_KEY = 'vocablearning.theme';

/** Colours the browser's own toolbar like the page. */
export function updateThemeColor(): void {
  const color = getComputedStyle(document.documentElement).getPropertyValue('--bg-main').trim();
  if (color) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  updateThemeColor();
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage is blocked: the theme still works, but may flash on the next visit.
  }
}
