import { describe, it, expect } from 'vitest';
import {
  DEFAULT_PARAMETERS,
  powerForgettingCurve,
  initStability,
  initDifficulty,
  replayHistory,
  step,
  expectedRetentionGain,
  nextInterval,
} from '../fsrs';

const DAY_MS = 86400000;
const W = DEFAULT_PARAMETERS;

describe('FSRS core equations (ported from fsrs-rs)', () => {
  it('power forgetting curve equals 0.9 when t equals stability', () => {
    expect(powerForgettingCurve(5, 5, W)).toBeCloseTo(0.9, 4);
    expect(powerForgettingCurve(10, 10, W)).toBeCloseTo(0.9, 4);
  });

  it('power forgetting curve decreases as time passes', () => {
    const r0 = powerForgettingCurve(0, 5, W);
    const r1 = powerForgettingCurve(5, 5, W);
    const r2 = powerForgettingCurve(20, 5, W);
    expect(r0).toBeCloseTo(1.0, 4);
    expect(r1).toBeCloseTo(0.9, 4);
    expect(r2).toBeLessThan(r1);
  });

  it('initial stability / difficulty match the published defaults', () => {
    expect(initStability(1, W)).toBeCloseTo(0.212, 6);
    expect(initStability(3, W)).toBeCloseTo(2.3065, 4);
    expect(initDifficulty(1, W)).toBeCloseTo(6.4133, 4);
    expect(initDifficulty(3, W)).toBeCloseTo(2.118104, 4);
  });

  it('replayHistory reproduces the reference memory state', () => {
    // ratings [1,3,3,3,3,3] at deltas [0,0,1,3,8,21] -> stability 53.62691, difficulty 6.3574867
    const base = Date.UTC(2026, 0, 1);
    const cumulative = [0, 0, 1, 4, 12, 33].map((d) => base + d * DAY_MS);
    const ratings = [false, true, true, true, true, true];
    const logs = cumulative.map((t, i) => ({
      wordID: 'w',
      dateTime: new Date(t).toISOString(),
      wasCorrect: ratings[i],
    }));
    const card = replayHistory(logs, W);
    expect(card.stability).toBeCloseTo(53.62691, 2);
    expect(card.difficulty).toBeCloseTo(6.3574867, 2);
    expect(card.reps).toBe(6);
    expect(card.lapses).toBe(1);
  });

  it('a successful review increases stability and a failure decreases it', () => {
    const state = { stability: 10, difficulty: 5 };
    const r = powerForgettingCurve(3, 10, W); // retrievability before review
    const afterGood = step(3, 3, state, 5, W);
    const afterAgain = step(3, 1, state, 5, W);
    expect(afterGood.stability).toBeGreaterThan(state.stability);
    expect(afterAgain.stability).toBeLessThan(state.stability);
    expect(r).toBeGreaterThan(0.9); // just reviewed, still well retained
  });

  it('nextInterval is positive and grows with stability', () => {
    expect(nextInterval(5, 0.9, W)).toBeGreaterThan(0);
    expect(nextInterval(50, 0.9, W)).toBeGreaterThan(nextInterval(5, 0.9, W));
  });
});

describe('retention-gain priority (selection metric)', () => {
  const opts = { horizonDays: 7, desiredRetention: 0.9 };

  it('gives new words a high, positive gain', () => {
    const newCard = { stability: 0, difficulty: 0, reviewed: false, lastReview: null, reps: 0, lapses: 0 };
    const gain = expectedRetentionGain(newCard, Date.now(), opts, W);
    expect(gain).toBeGreaterThan(0.5);
  });

  it('favors about-to-lapse words over easy and forgotten ones', () => {
    const now = Date.now();
    // Easy: very stable, reviewed recently -> high current retention.
    const easy = {
      stability: 200, difficulty: 2, reviewed: true,
      lastReview: new Date(now - 1 * DAY_MS).toISOString(), reps: 10, lapses: 0,
    };
    // About to lapse: moderate stability, not reviewed for a while.
    const lapsing = {
      stability: 12, difficulty: 5, reviewed: true,
      lastReview: new Date(now - 10 * DAY_MS).toISOString(), reps: 8, lapses: 1,
    };
    // Forgotten: tiny stability, long untouched -> would mostly lapse.
    const forgotten = {
      stability: 1.2, difficulty: 9, reviewed: true,
      lastReview: new Date(now - 60 * DAY_MS).toISOString(), reps: 12, lapses: 8,
    };
    const gEasy = expectedRetentionGain(easy, now, opts, W);
    const gLapsing = expectedRetentionGain(lapsing, now, opts, W);
    const gForgotten = expectedRetentionGain(forgotten, now, opts, W);

    expect(gLapsing).toBeGreaterThan(gEasy);
    expect(gLapsing).toBeGreaterThan(gForgotten);
  });
});
