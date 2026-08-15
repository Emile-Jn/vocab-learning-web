import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  calculateEaseFactor,
  calculateMemoryScore,
  getDailyStreak,
  getLogsMetrics,
} from '../AppDataContext';

// Pin the clock to Wednesday 2026-08-05 12:00 local time for deterministic
// tests of the date-dependent helpers.
const NOW = new Date('2026-08-05T12:00:00');

const asLogs = (wordId, dateTime, wasCorrect) => ({ wordID: wordId, dateTime, wasCorrect });

describe('calculateEaseFactor', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns 1.0 when the word has no logs', () => {
    expect(calculateEaseFactor({ German: [] }, 'w1')).toBe(1.0);
  });

  it('returns 1.0 when the word id does not appear in any log', () => {
    const logs = { German: [asLogs('other', '2026-08-05T11:00:00', true)] };
    expect(calculateEaseFactor(logs, 'w1')).toBe(1.0);
  });

  it('computes ease from the consecutive correct streak and the gap to the previous log', () => {
    const logs = {
      German: [
        asLogs('w1', '2026-08-05T12:00:00', true),
        asLogs('w1', '2026-08-05T10:00:00', true),
        asLogs('w1', '2026-08-05T08:00:00', true),
      ],
    };
    // n1 = 3 consecutive correct; t2 = 7200s gap; ease = 3*5h + 7200
    expect(calculateEaseFactor(logs, 'w1')).toBe(3 * 5 * 60 * 60 + 7200);
  });

  it('counts only the trailing streak of correct answers', () => {
    const logs = {
      German: [
        asLogs('w1', '2026-08-05T12:00:00', true),
        asLogs('w1', '2026-08-05T10:00:00', true),
        asLogs('w1', '2026-08-05T08:00:00', false),
      ],
    };
    // n1 = 2 (correct, correct, then wrong stops it); t2 = 7200s
    expect(calculateEaseFactor(logs, 'w1')).toBe(2 * 5 * 60 * 60 + 7200);
  });

  it('uses the default 6h gap when there is only one log', () => {
    const logs = { German: [asLogs('w1', '2026-08-05T12:00:00', true)] };
    expect(calculateEaseFactor(logs, 'w1')).toBe(1 * 5 * 60 * 60 + 6 * 60 * 60);
  });

  it('sorts logs newest-first regardless of insertion order', () => {
    const logs = {
      German: [
        asLogs('w1', '2026-08-05T08:00:00', true),
        asLogs('w1', '2026-08-05T12:00:00', false),
        asLogs('w1', '2026-08-05T10:00:00', true),
      ],
    };
    // latest (12:00) is incorrect -> n2 = number of correct = 2
    expect(calculateEaseFactor(logs, 'w1')).toBe(2 * 30 * 60 + 60 * 60);
  });

  it('uses n2 * 30min + 1h when the latest attempt was incorrect', () => {
    const logs = {
      German: [
        asLogs('w1', '2026-08-05T12:00:00', false),
        asLogs('w1', '2026-08-05T10:00:00', true),
        asLogs('w1', '2026-08-05T08:00:00', true),
      ],
    };
    // n2 = 2 correct total
    expect(calculateEaseFactor(logs, 'w1')).toBe(2 * 30 * 60 + 60 * 60);
  });

  it('uses n2 * 30min + 1h when the only attempt was incorrect', () => {
    const logs = { German: [asLogs('w1', '2026-08-05T12:00:00', false)] };
    expect(calculateEaseFactor(logs, 'w1')).toBe(0 * 30 * 60 + 60 * 60);
  });
});

describe('calculateMemoryScore', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns 0 for a word with no logs', () => {
    expect(calculateMemoryScore(100, [])).toBe(0);
  });

  it('returns 0 when passed null or undefined logs', () => {
    expect(calculateMemoryScore(100, null)).toBe(0);
    expect(calculateMemoryScore(100, undefined)).toBe(0);
  });

  it('divides ease factor by time (seconds) since last revision', () => {
    const logs = [asLogs('w1', '2026-08-05T10:00:00', true)]; // 2h = 7200s ago
    expect(calculateMemoryScore(7200, logs)).toBeCloseTo(1.0);
  });

  it('returns ease/0.1 when the last revision is in the future or now', () => {
    const logs = [asLogs('w1', '2026-08-05T12:00:00', true)]; // exactly now
    expect(calculateMemoryScore(500, logs)).toBe(500 / 0.1);
  });

  it('uses the most recent revision date when several exist', () => {
    const logs = [
      asLogs('w1', '2026-08-05T08:00:00', true),
      asLogs('w1', '2026-08-05T11:00:00', true), // 1h = 3600s ago
    ];
    expect(calculateMemoryScore(3600, logs)).toBeCloseTo(1.0);
  });
});

describe('getDailyStreak', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const days = (dates) => dates.map(d => ({ wordID: 'w', dateTime: `${d}T09:00:00`, wasCorrect: true }));

  it('returns 0 for no logs', () => {
    expect(getDailyStreak([])).toBe(0);
  });

  it('counts consecutive days including today', () => {
    const logs = days(['2026-08-05', '2026-08-04', '2026-08-03', '2026-08-02']);
    expect(getDailyStreak(logs)).toBe(4);
  });

  it('starts the streak from yesterday when there is no log today', () => {
    const logs = days(['2026-08-04', '2026-08-03']);
    expect(getDailyStreak(logs)).toBe(2);
  });

  it('returns 0 when the most recent log is older than yesterday', () => {
    const logs = days(['2026-08-03', '2026-08-02']);
    expect(getDailyStreak(logs)).toBe(0);
  });

  it('breaks the streak at a gap and does not count the older block', () => {
    const logs = days(['2026-08-05', '2026-08-04', '2026-08-02', '2026-08-01']);
    expect(getDailyStreak(logs)).toBe(2);
  });

  it('deduplicates multiple logs on the same day', () => {
    const logs = [
      ...days(['2026-08-05', '2026-08-04']),
      { wordID: 'w', dateTime: '2026-08-04T18:00:00', wasCorrect: false },
    ];
    expect(getDailyStreak(logs)).toBe(2);
  });
});

describe('getLogsMetrics', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns zeroed metrics for an empty log list', () => {
    expect(getLogsMetrics([])).toEqual({
      unique: { today: 0, week: 0, total: 0 },
      revisions: { today: 0, week: 0, total: 0 },
    });
  });

  it('counts unique words and revisions for today, this week and total', () => {
    const logs = [
      { wordID: 'a', dateTime: '2026-08-05T10:00:00', wasCorrect: true }, // today
      { wordID: 'a', dateTime: '2026-08-05T11:00:00', wasCorrect: false }, // today
      { wordID: 'b', dateTime: '2026-08-04T10:00:00', wasCorrect: true }, // this week
      { wordID: 'c', dateTime: '2026-08-01T10:00:00', wasCorrect: true }, // older
    ];
    expect(getLogsMetrics(logs)).toEqual({
      unique: { today: 1, week: 2, total: 3 },
      revisions: { today: 2, week: 3, total: 4 },
    });
  });

  it('excludes logs from before this week from the week counters', () => {
    const logs = [{ wordID: 'x', dateTime: '2026-07-01T10:00:00', wasCorrect: true }];
    expect(getLogsMetrics(logs)).toEqual({
      unique: { today: 0, week: 0, total: 1 },
      revisions: { today: 0, week: 0, total: 1 },
    });
  });
});
