#!/usr/bin/env node
// Train personalized FSRS-5 weights from an exported backup.
//
// Usage:
//   node scripts/trainFsrs.mjs [path/to/vocab_backup.json]
//
// The backup JSON is produced by the app's "Export (Backup)" button in the
// Words view (it contains { languages, words, logs }). We fit the 21 FSRS
// weights by minimizing the binary cross-entropy between the model's predicted
// retrievability and the actual correct/incorrect outcomes, using Adam with
// numerical gradients. The result is written to
// frontend/src/utils/fsrsWeights.json, which the app loads at runtime.
//
// Pure core import (no JSON) so this runs cleanly under Node.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  DEFAULT_PARAMETERS,
  powerForgettingCurve,
  step,
} from '../frontend/src/utils/fsrs.js';

const DAY_MS = 86400000;

const scriptDir = dirname(fileURLToPath(import.meta.url));
const inputPath = process.argv[2] || 'vocab_backup.json';
const outputPath = join(scriptDir, '..', 'frontend', 'src', 'utils', 'fsrsWeights.json');

function buildItems(backup) {
  const items = [];
  for (const lang of backup.languages || []) {
    const words = (backup.words && backup.words[lang]) || [];
    const logs = (backup.logs && backup.logs[lang]) || [];
    for (const word of words) {
      const wl = logs
        .filter((l) => l.wordID === word.id)
        .sort((a, b) => new Date(a.dateTime) - new Date(b.dateTime));
      if (wl.length < 2) continue; // need at least one predictive transition
      const seq = [];
      let last = null;
      for (const l of wl) {
        const t = new Date(l.dateTime).getTime();
        const deltaT = last === null ? 0 : Math.max(0, (t - last) / DAY_MS);
        seq.push({ deltaT, rating: l.wasCorrect ? 3 : 1 });
        last = t;
      }
      items.push(seq);
    }
  }
  return items;
}

// States after each review (mirrors replayHistory but keeping every step).
function forward(sequence, w) {
  let state = { stability: 0, difficulty: 0 };
  const states = [];
  sequence.forEach((rev, i) => {
    state = step(rev.deltaT, rev.rating, state, i, w);
    states.push({ ...state });
  });
  return states;
}

// Mean binary cross-entropy over every review transition (i >= 1).
function nll(w, items) {
  const eps = 1e-6;
  let loss = 0;
  let count = 0;
  for (const seq of items) {
    const states = forward(seq, w);
    for (let i = 1; i < seq.length; i++) {
      const sBefore = states[i - 1];
      const R = powerForgettingCurve(seq[i].deltaT, sBefore.stability, w);
      const y = seq[i].rating > 1 ? 1 : 0;
      const Rc = Math.min(Math.max(R, eps), 1 - eps);
      loss += -(y * Math.log(Rc) + (1 - y) * Math.log(1 - Rc));
      count++;
    }
  }
  return count ? loss / count : 0;
}

function clipWeights(w) {
  const c = w.slice();
  for (let i = 0; i < 4; i++) c[i] = Math.max(c[i], 0.01); // init stabilities
  c[4] = Math.max(c[4], 1); // init difficulty base
  c[20] = Math.min(Math.max(c[20], 0.01), 1.0); // decay must stay positive
  for (let i = 17; i <= 19; i++) c[i] = Math.max(c[i], 0); // short-term factors
  return c;
}

function numericalGradient(w, items, eps) {
  const grad = new Array(21).fill(0);
  for (let j = 0; j < 21; j++) {
    const wp = w.slice();
    wp[j] += eps;
    const wm = w.slice();
    wm[j] -= eps;
    grad[j] = (nll(wp, items) - nll(wm, items)) / (2 * eps);
  }
  return grad;
}

function main() {
  let backup;
  try {
    backup = JSON.parse(readFileSync(inputPath, 'utf8'));
  } catch (e) {
    console.error(`Could not read backup file "${inputPath}": ${e.message}`);
    console.error('Export a backup from the Words view, then run:');
    console.error('  node scripts/trainFsrs.mjs path/to/vocab_backup.json');
    process.exit(1);
  }

  const items = buildItems(backup);
  const totalReviews = items.reduce((n, s) => n + s.length, 0);
  console.log(
    `Loaded ${items.length} words with review history (${totalReviews} reviews).`
  );

  if (items.length === 0) {
    console.error('No review history found — writing default weights.');
    writeFileSync(outputPath, JSON.stringify({ weights: DEFAULT_PARAMETERS }, null, 2) + '\n');
    return;
  }

  const baseNll = nll(DEFAULT_PARAMETERS, items);
  console.log(`Initial NLL (defaults): ${baseNll.toFixed(5)}`);

  let w = DEFAULT_PARAMETERS.slice();
  const lr = 0.02;
  const b1 = 0.9;
  const b2 = 0.999;
  const epsA = 1e-8;
  const iters = 200;
  const m = new Array(21).fill(0);
  const v = new Array(21).fill(0);

  for (let t = 1; t <= iters; t++) {
    const grad = numericalGradient(w, items, 1e-4);
    for (let j = 0; j < 21; j++) {
      m[j] = b1 * m[j] + (1 - b1) * grad[j];
      v[j] = b2 * v[j] + (1 - b2) * grad[j] * grad[j];
      const mh = m[j] / (1 - Math.pow(b1, t));
      const vh = v[j] / (1 - Math.pow(b2, t));
      w[j] = w[j] - (lr * mh) / (Math.sqrt(vh) + epsA);
    }
    w = clipWeights(w);
    if (t % 25 === 0 || t === iters) {
      console.log(`iter ${t}: NLL = ${nll(w, items).toFixed(5)}`);
    }
  }

  const finalNll = nll(w, items);
  console.log(`Final NLL: ${finalNll.toFixed(5)}  (improvement ${(baseNll - finalNll).toFixed(5)})`);
  writeFileSync(outputPath, JSON.stringify({ weights: w }, null, 2) + '\n');
  console.log(`Wrote trained weights to ${outputPath}`);
}

main();
