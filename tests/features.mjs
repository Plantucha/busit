// Copyright 2026 Michal Planicka
// SPDX-License-Identifier: Apache-2.0
/*
 * features.mjs — a second calculation of the Busit features, written from the text of the model card.
 *
 *   node tests/features.mjs
 *
 * It shares no formula with busit2.mjs, and it compares the two on made-up intervals. It came after the blind
 * read, and no stamp covers it. It shows that the code does what the model card says. It says nothing about
 * fibrillation in people.
 */
import { loadFrozen } from '../run.mjs';

const { rule, decide } = await loadFrozen(); // this also selects the divisor of the SD, as each command does
const { cleanFeatures, contextOf } = await import('../busit2.mjs');
const W = 32;
let n = 0,
  bad = 0;
const ok = (what, c) => {
  n++;
  if (!c) {
    bad++;
    console.log('FAIL ' + what);
  }
};
const near = (a, b) => Math.abs(a - b) < 1e-9;

/** The model card, in a different form: null for an interval that is out, and a sorted list of the changes. */
function reference(rr, sqi, types, s) {
  const early = types.map((t) => t === 'S' || t === 'V');
  const row = Array.from({ length: W }, (_, k) => {
    const j = s + k;
    const out = early[j] || (j > 0 && early[j - 1]) || sqi[j] < 0.4 || rr[j] < 300 || rr[j] > 2000;
    return out ? null : rr[j];
  });
  const changes = row
    .slice(1)
    .map((v, k) => (v === null || row[k] === null ? null : Math.floor((v - row[k]) / 25 + 0.5)))
    .filter((v) => v !== null)
    .sort((a, b) => a - b);
  if (changes.length < 12) return null;
  const x = row.filter((v) => v !== null);
  const sum = x.reduce((a, b) => a + b, 0),
    squares = x.reduce((a, b) => a + b * b, 0);
  const variance = (squares - (sum * sum) / x.length) / x.length;
  let same = 0; // the sum of c log c over the runs of equal changes
  for (let i = 0, k; i < changes.length; i = k) {
    for (k = i; k < changes.length && changes[k] === changes[i]; ) k++;
    same += (k - i) * Math.log(k - i);
  }
  const N = changes.length;
  return { cv: Math.sqrt(variance) / (sum / x.length), hn: 1 - same / N / Math.log(N) };
}

/* a case with an answer from paper: 800 and 1000 ms in turn. 31 changes: 16 of +200 and 15 of -200 */
const all = (v, k = W) => Array(k).fill(v);
const turn = cleanFeatures(Array.from({ length: W }, (_, i) => (i % 2 ? 1000 : 800)), all(1), all('N'), 0, 'SV');
ok('paper case, spread ' + turn.cv, near(turn.cv, 100 / 900));
ok('paper case, disorder ' + turn.hn, near(turn.hn, (Math.log(31) - (16 * Math.log(16) + 15 * Math.log(15)) / 31) / Math.log(31)));

/* random intervals, with early beats, poor signal and lengths outside the limits */
let seed = 20261219;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
let worst = 0,
  nulls = 0,
  values = 0,
  differ = 0;
for (let t = 0; t < 4000; t++) {
  const size = W + 4,
    spread = 20 + 900 * rnd(),
    early = 0.3 * rnd();
  const rr = Array.from({ length: size }, () => Math.round(250 + 600 * rnd() + spread * rnd() * 1.6));
  const sqi = Array.from({ length: size }, () => (rnd() < 0.05 ? 0.39 : 0.4 + 0.6 * rnd()));
  const types = Array.from({ length: size }, () => (rnd() < early ? (rnd() < 0.5 ? 'S' : 'V') : rnd() < 0.2 ? 'U' : 'N'));
  const s = t % 5,
    a = cleanFeatures(rr, sqi, types, s, 'SV'),
    b = reference(rr, sqi, types, s);
  if (a === null || b === null) {
    if (a !== b) differ++;
    nulls++;
    continue;
  }
  values++;
  worst = Math.max(worst, Math.abs(a.cv - b.cv), Math.abs(a.hn - b.hn));
}
ok('both give null on the same windows: ' + differ + ' differ', differ === 0);
ok('the trial has both kinds: ' + values + ' values, ' + nulls + ' nulls', values > 1000 && nulls > 100);
ok('the largest difference is ' + worst, worst < 1e-9);

/* the limits, at the value and beside it */
const keep = (k) => cleanFeatures(all(800), all(1).map((_, i) => (i < k ? 1 : 0)), all('N'), 0, 'SV');
ok('11 changes give null, and 12 changes give a value', keep(12) === null && keep(13) !== null);
for (const [v, inside] of [[299, 0], [300, 1], [2000, 1], [2001, 0]]) ok('an interval of ' + v + ' ms is ' + (inside ? 'in' : 'out'), (cleanFeatures(all(v), all(1), all('N'), 0, 'SV') !== null) === !!inside);
for (const [q, inside] of [[0.39, 0], [0.4, 1]]) ok('a signal quality of ' + q + ' is ' + (inside ? 'in' : 'out'), (cleanFeatures(all(800), all(q), all('N'), 0, 'SV') !== null) === !!inside);

/* the decision of the frozen settings, at the value and beside it */
const key = rule.clean + rule.m;
const flag = (cv, hn, V = 0, N = 20) => decide({ N, S: 0, V, U: 0, ctx: { [key]: { cv, hn } } }, rule);
ok('a spread of 0.08 has no flag, and 0.0801 has one', !flag(0.08, 0.9) && flag(0.0801, 0.9));
ok('a disorder of 0.74 has no flag, and 0.7401 has one', !flag(0.2, 0.74) && flag(0.2, 0.7401));
ok('half ventricular beats have no flag, and 9 of 20 have one', !flag(0.2, 0.9, 10, 10) && flag(0.2, 0.9, 9, 11));
ok('7 known beats give no ventricular share, and 8 give one', flag(0.2, 0.9, 7, 0) && !flag(0.2, 0.9, 8, 0));
ok('the context key is in use', contextOf([{ gap: false, g: { SV: { cv: 1, hn: 1 } } }], 0, 'SV', 5)?.cv === 1);

console.log(`${n - bad} of ${n} checks pass`);
process.exitCode = bad ? 1 : 0;
