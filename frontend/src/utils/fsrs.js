// FSRS-5 (Free Spaced Repetition Scheduler) core, ported 1:1 from the
// reference implementation (open-spaced-repetition/fsrs-rs, src/model.rs).
//
// The app records only binary outcomes (correct / incorrect), which we map to
// FSRS ratings: incorrect -> 1 (Again), correct -> 3 (Good). Hard (2) and
// Easy (4) are never produced, so the hard-penalty / easy-bonus terms below
// always evaluate to 1.0.
//
// This module is pure (no JSON import) so it can be reused by the offline
// training script (scripts/trainFsrs.mjs) under Node. Runtime weights live in
// fsrsWeights.js; pass them explicitly, or rely on the DEFAULT_PARAMETERS
// fallback baked into each function's default argument.

// Published FSRS-5 default parameters (21 values). Shared by the app and the
// training script so a reset always returns to a known-good baseline.
export const DEFAULT_PARAMETERS = [
  0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722,
  0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425,
  0.0912, 0.0658, 0.1542,
];

// Bounds used by the simulator (mirrors fsrs-rs simulation constants).
export const S_MIN = 0.1;
export const S_MAX = 36500;
export const D_MIN = 1;
export const D_MAX = 10;

const DAY_MS = 86400000;

const clamp = (x, lo, hi) => Math.min(Math.max(x, lo), hi);

// Power-law forgetting curve: retrievability after `t` days given stability `s`.
// R = (t / s * factor + 1) ^ decay, with decay = -w[20].
// Property: R == 0.9 exactly when t == s (stability = time at 90% retention).
export function powerForgettingCurve(t, s, w = DEFAULT_PARAMETERS) {
  const decay = -w[20];
  const factor = Math.exp(Math.log(0.9) / decay) - 1.0;
  return Math.pow((t / s) * factor + 1.0, decay);
}

export function initStability(rating, w = DEFAULT_PARAMETERS) {
  const idx = clamp(rating - 1, 0, 3);
  return w[idx];
}

export function initDifficulty(rating, w = DEFAULT_PARAMETERS) {
  return w[4] - Math.exp(w[5] * (rating - 1)) + 1.0;
}

function meanReversion(newD, w = DEFAULT_PARAMETERS) {
  return w[7] * (initDifficulty(4, w) - newD) + newD;
}

function linearDamping(deltaD, oldD) {
  return ((10.0 - oldD) * deltaD) / 9.0;
}

export function nextDifficulty(difficulty, rating, w = DEFAULT_PARAMETERS) {
  const deltaD = -w[6] * (rating - 3.0);
  return difficulty + linearDamping(deltaD, difficulty);
}

function stabilityAfterSuccess(lastS, lastD, r, rating, w = DEFAULT_PARAMETERS) {
  const hardPenalty = rating === 2 ? w[15] : 1.0;
  const easyBonus = rating === 4 ? w[16] : 1.0;
  return (
    lastS *
    (Math.exp(w[8]) *
      (11.0 - lastD) *
      Math.pow(lastS, -w[9]) *
      (Math.exp((1.0 - r) * w[10]) - 1.0) *
      hardPenalty *
      easyBonus +
      1.0)
  );
}

function stabilityAfterFailure(lastS, lastD, r, w = DEFAULT_PARAMETERS) {
  const newS =
    w[11] *
    Math.pow(lastD, -w[12]) *
    (Math.pow(lastS + 1.0, w[13]) - 1.0) *
    Math.exp((1.0 - r) * w[14]);
  const newSMin = lastS / Math.exp(w[17] * w[18]);
  return Math.min(newS, newSMin);
}

function stabilityShortTerm(lastS, rating, w = DEFAULT_PARAMETERS) {
  const sinc = Math.exp(w[17] * (rating - 3.0 + w[18])) * Math.pow(lastS, -w[19]);
  return lastS * (rating >= 2.0 ? Math.max(sinc, 1.0) : sinc);
}

// Advance one memory state by a single review.
//   deltaT : days since the previous review
//   rating : 1 (Again) or 3 (Good) in this app
//   state  : { stability, difficulty }
//   nth    : index of this review in the word's history (0 == first review)
export function step(deltaT, rating, state, nth, w = DEFAULT_PARAMETERS) {
  const lastS = clamp(state.stability, S_MIN, S_MAX);
  const lastD = clamp(state.difficulty, D_MIN, D_MAX);

  const r = powerForgettingCurve(deltaT, lastS, w);
  const sAfterSuccess = stabilityAfterSuccess(lastS, lastD, r, rating, w);
  const sAfterFailure = stabilityAfterFailure(lastS, lastD, r, w);
  const sShort = stabilityShortTerm(lastS, rating, w);

  let newS = rating === 1.0 ? sAfterFailure : sAfterSuccess;
  if (deltaT === 0.0) newS = sShort;

  let newD = nextDifficulty(lastD, rating, w);
  newD = clamp(meanReversion(newD, w), D_MIN, D_MAX);

  const initRating = clamp(Math.round(rating), 1, 4);
  if (nth === 0 && state.stability === 0.0) {
    newS = initStability(initRating, w);
    newD = clamp(initDifficulty(initRating, w), D_MIN, D_MAX);
  }

  if (rating === 0.0) {
    newS = lastS;
    newD = lastD;
  }

  return {
    stability: clamp(newS, S_MIN, S_MAX),
    difficulty: newD,
  };
}

// Replay a word's full log history into its current memory state.
// Returns { stability, difficulty, reviewed, lastReview, reps, lapses }.
export function replayHistory(logs, w = DEFAULT_PARAMETERS) {
  if (!logs || logs.length === 0) {
    return {
      stability: 0,
      difficulty: 0,
      reviewed: false,
      lastReview: null,
      reps: 0,
      lapses: 0,
    };
  }

  const sorted = [...logs].sort(
    (a, b) => new Date(a.dateTime) - new Date(b.dateTime)
  );

  let state = { stability: 0, difficulty: 0 };
  let lastTime = null;
  let reps = 0;
  let lapses = 0;

  sorted.forEach((log, i) => {
    const rating = log.wasCorrect ? 3 : 1;
    const t = new Date(log.dateTime).getTime();
    const deltaT = lastTime === null ? 0 : Math.max(0, (t - lastTime) / DAY_MS);
    state = step(deltaT, rating, state, i, w);
    if (!log.wasCorrect) lapses++;
    reps++;
    lastTime = t;
  });

  return {
    stability: state.stability,
    difficulty: state.difficulty,
    reviewed: true,
    lastReview: sorted[sorted.length - 1].dateTime,
    reps,
    lapses,
  };
}

export function cardFromWord(word) {
  return {
    stability: word.stability || 0,
    difficulty: word.difficulty || 0,
    reviewed: !!word.fsrsReviewed,
    lastReview: word.lastReview || null,
    reps: word.reps || 0,
    lapses: word.lapses || 0,
  };
}

// Current retrievability (probability of recall) for a card at time `now`.
export function retrievability(card, now, w = DEFAULT_PARAMETERS) {
  if (!card.reviewed) return 0;
  const nowMs = now instanceof Date ? now.getTime() : now;
  const elapsed = Math.max(
    0,
    (nowMs - new Date(card.lastReview).getTime()) / DAY_MS
  );
  return powerForgettingCurve(elapsed, card.stability, w);
}

// Interval (days) at which retrievability equals `desiredRetention`.
export function nextInterval(stability, desiredRetention, w = DEFAULT_PARAMETERS) {
  const decay = -w[20];
  const factor = Math.exp(Math.log(0.9) / decay) - 1.0;
  return (stability / factor) * (Math.pow(desiredRetention, 1.0 / decay) - 1.0);
}

// Expected increase in retrievability produced by reviewing the card now.
//
// This is the metric that drives review selection: a word whose current
// retrievability is around the target (about to lapse) AND whose difficulty is
// moderate yields the largest gain. Too-easy words already retain well (tiny
// gain); too-hard words barely improve after a review (tiny gain); already
// forgotten words mostly lapse (tiny gain). New words get the retention they
// would gain from first learning, so they stay surfaced until seen.
export function expectedRetentionGain(card, now, opts = {}, w = DEFAULT_PARAMETERS) {
  const H = opts.horizonDays ?? 7;
  const desiredRetention = opts.desiredRetention ?? 0.9;

  if (!card.reviewed) {
    // Gain from first learning = retention achieved after the initial review.
    return powerForgettingCurve(H, initStability(3, w), w);
  }

  const nowMs = now instanceof Date ? now.getTime() : now;
  const elapsed = Math.max(
    0,
    (nowMs - new Date(card.lastReview).getTime()) / DAY_MS
  );

  const Rnow = powerForgettingCurve(elapsed, card.stability, w);
  const Rwithout = powerForgettingCurve(elapsed + H, card.stability, w);

  const successState = step(elapsed, 3, card, card.reps, w);
  const failState = step(elapsed, 1, card, card.reps, w);

  const Rwith =
    Rnow * powerForgettingCurve(H, successState.stability, w) +
    (1 - Rnow) * powerForgettingCurve(H, failState.stability, w);

  return Rwith - Rwithout;
}

// Derive all per-word FSRS fields used by the UI and the scheduler.
export function fsrsStats(card, now, opts = {}, w = DEFAULT_PARAMETERS) {
  const retr = retrievability(card, now, w);
  const priority = expectedRetentionGain(card, now, opts, w);
  const dueDate = card.reviewed
    ? nextInterval(card.stability, opts.desiredRetention ?? 0.9, w)
    : null;
  return { retrievability: retr, fsrsPriority: priority, dueDays: dueDate };
}

export function computeFsrsFields(wordLogs, now, opts = {}, w = DEFAULT_PARAMETERS) {
  const card = replayHistory(wordLogs, w);
  const stats = fsrsStats(card, now, opts, w);
  return { ...card, ...stats };
}
