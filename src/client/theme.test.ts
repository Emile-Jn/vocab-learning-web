import { describe, expect, it } from 'vitest';
import { THEMES } from '../shared/limits';
import css from './themes.css?raw';

/** The plain colours in a theme's own block. */
function colorsOf(theme: string): Record<string, string> {
  const block = new RegExp(`^\\[data-theme='${theme}'\\] \\{([^}]*)\\}`, 'm').exec(css)?.[1] ?? '';
  const colors: Record<string, string> = {};
  for (const [, name = '', value = ''] of block.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)) colors[name] = value;
  return colors;
}

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (rgb: number[]) => {
  const [r = 0, g = 0, b = 0] = rgb.map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const mix = (top: string, share: number, bottom: string) =>
  channels(top).map((c, i) => c * share + (channels(bottom)[i] ?? 0) * (1 - share));
function contrast(a: number[], b: number[]): number {
  const [light = 0, dark = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

// Obsidian is the original look, with see-through colours, and is left as it was.
describe.each(THEMES.filter((theme) => theme !== 'obsidian'))('theme %s', (theme) => {
  const colors = colorsOf(theme);
  const get = (name: string) => colors[name] ?? expect.fail(`${theme} has no --${name}`);

  it.each(['text-main', 'text-muted', 'text-dark', 'primary-ink', 'secondary-ink', 'correct', 'incorrect', 'streak-color'])(
    '--%s is readable on the page, panels and inputs',
    (text) => {
      for (const background of ['bg-main', 'surface', 'well'])
        expect(contrast(channels(get(text)), channels(get(background))), background).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('has readable buttons', () => {
    expect(contrast(channels(get('on-primary')), channels(get('primary')))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(channels(get('on-primary')), channels(get('primary-hover')))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(channels(get('bg-main')), channels(get('incorrect')))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['correct', 'incorrect'])('has readable %s messages', (name) => {
    const background = colors[`${name}-bg`];
    const behind = background ? channels(background) : mix(get(name), 0.1, get('surface'));
    expect(contrast(channels(get(name)), behind)).toBeGreaterThanOrEqual(4.5);
  });

  it('shows where inputs are', () => {
    const line = colors['input-line'] ?? get('surface-border');
    expect(contrast(channels(line), channels(get('surface')))).toBeGreaterThanOrEqual(3);
  });
});
