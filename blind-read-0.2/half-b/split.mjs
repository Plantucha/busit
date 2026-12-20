// Copyright 2026 Michal Planicka
// SPDX-License-Identifier: Apache-2.0
// The split of Busit design 4. It uses record numbers only, and it opens no file of the set.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const SALT = 'busit-design-4';
export const NO_SIGNAL = ['0400']; // a header and no signal file: note 1 of the false-alarm study
export const PEOPLE = Array.from({ length: 1121 }, (_, i) => String(i + 1).padStart(4, '0')).filter((id) => !NO_SIGNAL.includes(id));
export const keyOf = (id) => createHash('sha256').update(`${SALT}:${id}`, 'utf8').digest('hex');

export function split(ids = PEOPLE) {
  const order = ids.map((id) => [keyOf(id), id]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const n = Math.ceil(order.length / 2);
  return { a: order.slice(0, n).map((r) => r[1]).sort(), b: order.slice(n).map((r) => r[1]).sort() };
}

/** P(X <= k) for X ~ Binomial(n, p). */
export function cdf(k, n, p) {
  let t = (1 - p) ** n;
  let s = t;
  for (let i = 1; i <= k; i++) s += t *= ((n - i + 1) / i) * (p / (1 - p));
  return s;
}
/** The exact one-sided 95 % upper limit of Clopper and Pearson. */
export function upper(k, n) {
  let lo = k / n;
  let hi = 1;
  for (let i = 0; i < 80; i++) {
    const m = (lo + hi) / 2;
    if (cdf(k, n, m) > 0.05) lo = m;
    else hi = m;
  }
  return hi;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { a, b } = split();
  const hash = (l) => createHash('sha256').update(l.join('\n') + '\n').digest('hex');
  if (process.argv.includes('--write')) {
    writeFileSync('half-a.txt', a.join('\n') + '\n');
    writeFileSync('half-b.txt', b.join('\n') + '\n');
  }
  console.log(`people ${PEOPLE.length}: half A ${a.length} (${hash(a)}), half B ${b.length} (${hash(b)})`);
  let k = 0;
  while (upper(k + 1, b.length) <= 0.02) k++;
  console.log(`H1 permits ${k} alarms in ${b.length}: upper ${upper(k, b.length)}; ${k + 1} gives ${upper(k + 1, b.length)}`);
  for (const p of [0.0025, 0.005, 0.0075, 0.01, 0.015, 0.0607]) console.log(`true rate ${p}: passes with ${cdf(k, b.length, p)}`);
}
