// Copyright 2026 Michal Planicka
// SPDX-License-Identifier: Apache-2.0
/*
 * made-up-limits.mjs — the two weak points of Busit 0.1, on made-up ECG only.
 *
 *   node tests/made-up-limits.mjs          version 0.2
 *   node tests/made-up-limits.mjs --old    version 0.1
 *
 * Table 1: random beat intervals without a P wave, as in fibrillation. How often does the rule see them?
 * Table 2: a regular heart with a breathing swing, as in a healthy person. How often does it give an alarm?
 *
 * No person is in this file. It came after the blind reads, and no stamp covers it. It reports, and it
 * has no pass or fail. The signal is clean, so a real recording can do worse.
 */
const { screen } = await import(process.argv.includes('--old') ? '../run.mjs' : '../screen.mjs');

const FS = 250,
  BEATS = 640, // 20 windows of 32 intervals, about
  SEEDS = 20;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ecg(rrMs, pWave, rnd, fWave = 0) {
  const total = rrMs.reduce((a, b) => a + b, 0) + 2000;
  const x = new Float64Array(Math.round((total / 1000) * FS));
  const bump = (c, a, w) => {
    const to = Math.min(x.length, (c + 4 * w) * FS);
    for (let i = Math.max(0, Math.round((c - 4 * w) * FS)); i < to; i++) x[i] += a * Math.exp(-0.5 * ((i / FS - c) / w) ** 2);
  };
  let t = 1;
  for (const rr of rrMs) {
    if (pWave) bump(t - 0.16, 120, 0.022);
    bump(t - 0.03, -120, 0.01);
    bump(t, 1100, 0.011);
    bump(t + 0.03, -200, 0.01);
    bump(t + 0.2, 220, 0.035);
    t += rr / 1000;
  }
  /* the small irregular waves of fibrillation, 4 to 8 a second */
  for (let i = 0, phase = 0, f = 6; fWave && i < x.length; i++) {
    if (i % 50 === 0) f = Math.min(8, Math.max(4, f + (rnd() - 0.5) * 1.5));
    phase += (2 * Math.PI * f) / FS;
    x[i] += fWave * (Math.sin(phase) + 0.3 * Math.sin(2 * phase));
  }
  return Int16Array.from(x, (v) => Math.round(v + (rnd() - 0.5) * 20));
}

async function row(make, pWave, fWave = 0) {
  let flagged = 0,
    scored = 0,
    alarms = 0;
  for (let s = 1; s <= SEEDS; s++) {
    const rnd = rng(s);
    const r = await screen(ecg(make(rnd), pWave, rnd, fWave), FS);
    if (r.flaggedPct === null) throw new Error('a made-up record has no answer: ' + r.why);
    flagged += r.flagged;
    scored += r.scored;
    if (r.verdict === 'possible-af') alarms++;
  }
  return `${((100 * flagged) / scored).toFixed(0)} % | ${alarms} of ${SEEDS}`;
}

const series = (f) => Array.from({ length: BEATS }, (_, i) => f(i));

for (const fWave of [0, 50]) {
  console.log('## Random intervals, no P wave, ' + (fWave ? 'with small irregular waves of ' + fWave + ' microvolts' : 'with a flat line between the beats') + '\n\n| beats per minute | spread (CV) | flagged windows | records that read `possible-af` |\n|---|---|---|---|');
for (const bpm of [75, 100, 110, 120, 130, 140, 150])
  for (const cv of [0.12, 0.16, 0.2]) {
    const m = 60000 / bpm,
      half = m * cv * Math.sqrt(3); // a uniform draw with this half width has this CV
    if (m - half < 250) continue; // too fast for a heart: the shortest interval would be under 250 ms
    console.log(`| ${bpm} | ${cv.toFixed(2)} | ${await row((rnd) => series(() => m + (2 * rnd() - 1) * half), false, fWave)} |`);
  }
  console.log('');
}

console.log('## A regular heart with a breathing swing, with P waves, 17 breaths per minute\n\n| beats per minute | swing, longest less shortest | flagged windows | records that read `possible-af` |\n|---|---|---|---|');
for (const bpm of [55, 65, 75, 90])
  for (const swing of [120, 180, 240, 300]) {
    const m = 60000 / bpm;
    const make = (rnd) => {
      let t = rnd() * 3.5;
      return series(() => {
        const rr = m + (swing / 2) * Math.sin(2 * Math.PI * (17 / 60) * t) + (rnd() - 0.5) * 20;
        t += rr / 1000;
        return rr;
      });
    };
    console.log(`| ${bpm} | ${swing} ms | ${await row(make, true)} |`);
  }
