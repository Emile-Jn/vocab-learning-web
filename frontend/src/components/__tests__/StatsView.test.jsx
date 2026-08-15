import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import StatsView from '../StatsView';

const NOW = new Date('2026-08-05T12:00:00');

const { ctx } = vi.hoisted(() => {
  const ctx = {
    logs: {},
    words: {},
    _listeners: new Set(),
    notify() {
      this._listeners.forEach((fn) => fn());
    },
    reset() {
      this.logs = {};
      this.words = {};
    },
  };
  return { ctx };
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

const log = (id, dateTime, wasCorrect = true) => ({ wordID: id, dateTime, wasCorrect });

const streakNumber = () => document.querySelector('.streak-number').textContent;
const streakActive = () => document.querySelector('.streak-number').classList.contains('active');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  ctx.reset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('streak', () => {
  it('shows an inactive streak of 0 with no logs', () => {
    render(<StatsView />);
    expect(streakNumber()).toBe('0');
    expect(streakActive()).toBe(false);
  });

  it('shows an active streak when there are logs today and consecutive days', () => {
    ctx.logs = {
      German: [
        log('a', '2026-08-05T10:00:00'),
        log('b', '2026-08-04T10:00:00'),
        log('c', '2026-08-03T10:00:00'),
      ],
    };
    ctx.words = { German: [] };
    render(<StatsView />);
    expect(streakNumber()).toBe('3');
    expect(streakActive()).toBe(true);
  });

  it('starts the streak from yesterday when there is no log today', () => {
    ctx.logs = {
      German: [log('a', '2026-08-04T10:00:00'), log('b', '2026-08-03T10:00:00')],
    };
    ctx.words = { German: [] };
    render(<StatsView />);
    expect(streakNumber()).toBe('2');
  });
});

describe('metrics', () => {
  it('shows overall metrics across all languages', () => {
    ctx.logs = {
      German: [
        log('a', '2026-08-05T10:00:00'),
        log('a', '2026-08-05T11:00:00'),
        log('b', '2026-08-04T10:00:00'),
      ],
      Slovensky: [log('c', '2026-08-01T10:00:00')],
    };
    ctx.words = { German: [] };
    render(<StatsView />);

    const overall = screen.getByText('Overall').closest('.stats-section');
    expect(overall).toHaveTextContent('Today:');
    expect(overall).toHaveTextContent('This week:');
    expect(overall).toHaveTextContent('So far:');
  });

  it('renders a section per language with logs', () => {
    ctx.logs = {
      German: [log('a', '2026-08-05T10:00:00')],
      Slovensky: [log('b', '2026-08-04T10:00:00')],
    };
    ctx.words = { German: [], Slovensky: [] };
    render(<StatsView />);
    expect(screen.getByRole('heading', { name: 'German' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Slovensky' })).toBeInTheDocument();
  });

  it('tags a language as deleted when words are gone but logs remain', () => {
    ctx.logs = { German: [log('a', '2026-08-05T10:00:00')] };
    ctx.words = {};
    render(<StatsView />);
    expect(screen.getByText('(Deleted)')).toBeInTheDocument();
  });
});
