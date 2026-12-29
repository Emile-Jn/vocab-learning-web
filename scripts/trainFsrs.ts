/**
 * Fits the FSRS weights to real review history.
 *
 *   npm run train -- path/to/vocab_backup.json
 *
 * The backup comes from "Export backup" in the app's settings. The 21 weights
 * are fitted by minimising the cross-entropy between predicted recall and the
 * actual outcomes, using Adam with numerical gradients. The result goes to
 * src/shared/fsrsWeights.json, which the app uses from the next build on, for
 * all users.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DAY_MS, DEFAULT_WEIGHTS, forgettingCurve, stepOutcome, type MemoryState } from '../src/shared/fsrs.ts';

interface Backup {
  logs?: Record<string, { wordID: string; dateTime: string; wasCorrect: boolean; wasClose?: boolean }[]>;
}

interface TimedReview {
  days: number;
  correct: boolean;
  close: boolean;
}

const OUTPUT = join(import.meta.dirname, '..', 'src', 'shared', 'fsrsWeights.json');
const ITERATIONS = 200;
const LEARNING_RATE = 0.02;
const GRADIENT_STEP = 1e-4;

/** Every word's history, leaving out words with fewer than two reviews: there is nothing to predict. */
function readHistories(backup: Backup): TimedReview[][] {
  const histories: TimedReview[][] = [];
  for (const logs of Object.values(backup.logs ?? {})) {
    for (const wordLogs of Map.groupBy(logs, (log) => log.wordID).values()) {
      if (wordLogs.length < 2) continue;
      const sorted = wordLogs
        .map((log) => ({ time: Date.parse(log.dateTime), correct: log.wasCorrect, close: log.wasClose === true }))
        .sort((a, b) => a.time - b.time);
      histories.push(
        sorted.map(({ time, correct, close }, i) => ({
          days: Math.max(0, time - (sorted[i - 1]?.time ?? time)) / DAY_MS,
          correct,
          close,
        })),
      );
    }
  }
  return histories;
}

/** Average cross-entropy of the predictions. Lower is better. */
function loss(weights: readonly number[], histories: readonly TimedReview[][]): number {
  let total = 0;
  let count = 0;
  for (const history of histories) {
    let state: MemoryState | null = null;
    for (const { days, correct, close } of history) {
      if (state) {
        const recall = Math.min(Math.max(forgettingCurve(days, state.stability, weights), 1e-6), 1 - 1e-6);
        total -= Math.log(correct ? recall : 1 - recall);
        count++;
      }
      state = stepOutcome(state, days, { correct, close }, weights);
    }
  }
  return total / count;
}

/** Keeps the weights in the range where the formulas make sense. */
function clip(weights: number[]): number[] {
  return weights.map((weight, i) => {
    if (i < 4) return Math.max(weight, 0.01);
    if (i === 4) return Math.max(weight, 1);
    if (i >= 17 && i <= 19) return Math.max(weight, 0);
    if (i === 20) return Math.min(Math.max(weight, 0.01), 1);
    return weight;
  });
}

function train(histories: readonly TimedReview[][]): number[] {
  let weights = [...DEFAULT_WEIGHTS];
  const mean = weights.map(() => 0);
  const variance = weights.map(() => 0);
  const shifted = (index: number, by: number) => weights.map((w, i) => (i === index ? w + by : w));

  for (let t = 1; t <= ITERATIONS; t++) {
    const gradient = weights.map(
      (_, i) =>
        (loss(shifted(i, GRADIENT_STEP), histories) - loss(shifted(i, -GRADIENT_STEP), histories)) /
        (2 * GRADIENT_STEP),
    );
    weights = clip(
      weights.map((weight, i) => {
        const g = gradient[i] ?? 0;
        const m = (mean[i] = 0.9 * (mean[i] ?? 0) + 0.1 * g);
        const v = (variance[i] = 0.999 * (variance[i] ?? 0) + 0.001 * g * g);
        return weight - (LEARNING_RATE * (m / (1 - 0.9 ** t))) / (Math.sqrt(v / (1 - 0.999 ** t)) + 1e-8);
      }),
    );
    if (t % 25 === 0) console.log(`Step ${t}: loss ${loss(weights, histories).toFixed(5)}`);
  }
  return weights;
}

const input = process.argv[2];
if (!input) {
  console.error('Usage: npm run train -- path/to/vocab_backup.json');
  process.exit(1);
}

const histories = readHistories(JSON.parse(readFileSync(input, 'utf8')) as Backup);
if (!histories.length) {
  console.error('No word in this backup has two or more reviews, so there is nothing to learn from.');
  process.exit(1);
}

const before = loss(DEFAULT_WEIGHTS, histories);
console.log(`${histories.length} words with history. Loss with the default weights: ${before.toFixed(5)}`);
const weights = train(histories);
const after = loss(weights, histories);
if (after < before) {
  writeFileSync(OUTPUT, `${JSON.stringify({ weights }, null, 2)}\n`);
  console.log(`Loss is now ${after.toFixed(5)}. Saved to ${OUTPUT}`);
} else {
  console.log('Training did not improve on the default weights, so nothing was changed.');
}
