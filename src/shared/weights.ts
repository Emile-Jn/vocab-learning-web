import { DEFAULT_WEIGHTS, type Weights } from './fsrs.ts';
import trained from './fsrsWeights.json' with { type: 'json' };

/** Weights written by scripts/trainFsrs.ts, or the published defaults if they are unusable. */
export const WEIGHTS: Weights =
  trained.weights.length === DEFAULT_WEIGHTS.length && trained.weights.every(Number.isFinite)
    ? trained.weights
    : DEFAULT_WEIGHTS;
