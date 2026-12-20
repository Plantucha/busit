// Copyright 2026 Michal Planicka
// SPDX-License-Identifier: Apache-2.0
/*
 * open-sets.mjs — the numbers of version 0.3 in the README, from open sets.
 *
 *   node tests/open-sets.mjs --afdb DIR --mitdb DIR --nsrdb DIR --half-a DIR [--out FILE]
 *
 * half-a is the development half of Autonomic Aging, and blind-read-0.2/half-b/half-a.txt has its list.
 * The output has counts only for it. The result of our run is tests/open-sets.result.json.
 */
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { detect, burden } from '../engine3.mjs';
import { readWfdb, screen, verdictOf, episodesOf } from '../screen.mjs';
import { listOf, readMember } from '../blind-read-0.2/half-b/aa.mjs';
import { parseHea } from '../vendor/tools/ecg-physionet-differential.mjs';
import { mulberry32 } from '../vendor/tools/af-screen-rhythm-study.mjs';

const a = process.argv.slice(2),
  get = (k) => {
    const i = a.indexOf('--' + k);
    return i < 0 ? null : a[i + 1];
  },
  SETS = ['afdb', 'mitdb', 'nsrdb', 'half-a'];
if (!SETS.every(get)) {
  console.error('usage: node tests/open-sets.mjs --afdb DIR --mitdb DIR --nsrdb DIR --half-a DIR [--out FILE]');
  process.exit(2);
}
const AF = /^\((AFIB|AFL)/,
  round = (x, n = 2) => +x.toFixed(n),
  count = (list) => list.reduce((t, k) => ((t[k] = (t[k] || 0) + 1), t), {}),
  overlap = (r, labels) => labels.reduce((s, [x, z]) => s + Math.max(0, Math.min(r.t1, z) - Math.max(r.t0, x)), 0);

/** The rhythm labels of a WFDB annotation file, as [start, end] in seconds, for fibrillation and flutter. */
function labelsOf(path, fs, sec) {
  const b = readFileSync(path),
    all = [];
  let t = 0,
    last = null;
  for (let i = 0; i + 1 < b.length; ) {
    const w = b.readUInt16LE(i),
      c = w >> 10,
      d = w & 1023;
    i += 2;
    if (!w) break;
    if (c === 59) {
      t += (b.readUInt16LE(i) << 16) | b.readUInt16LE(i + 2);
      i += 4;
    } else if (c === 63) {
      if (last) last.aux = b.subarray(i, i + d).toString('latin1').replace(/\0/g, '');
      i += d + (d & 1);
    } else if (c < 60) all.push((last = { t: (t += d) / fs, c, aux: '' }));
  }
  const r = all.filter((x) => x.c === 28 && x.aux.startsWith('('));
  return r.map((x, i) => [x.t, r[i + 1]?.t ?? sec, x.aux]).filter((x) => AF.test(x[2]));
}

/** Runs of marked windows, of any length. */
function runsOf(windows) {
  const out = [];
  windows.forEach((w, i) => {
    if (!w.af) return;
    if (i && windows[i - 1].af) {
      out.at(-1).n++;
      out.at(-1).t1 = w.t1;
    } else out.push({ t0: w.t0, t1: w.t1, n: 1 });
  });
  return out;
}

const R = [];
for (const set of SETS)
  for (const f of readdirSync(get(set)).filter((n) => n.endsWith('.hea')).sort()) {
    const base = join(get(set), f.slice(0, -4));
    if (!existsSync(base + '.dat')) continue;
    const { int16, fs, samples } = readWfdb(base + '.hea', 1),
      { windows } = detect(Float64Array.from(int16, (v) => v / 1000), fs),
      q = screen(int16, fs, samples),
      sec = int16.length / fs;
    R.push({ set, name: f.slice(0, -4), sec, q, share: windows.length ? burden(windows) : null, runs: runsOf(windows), labels: /afdb|mitdb/.test(set) ? labelsOf(base + '.atr', fs, sec) : [] });
  }

const labelled = R.filter((r) => r.labels.length),
  clear = R.filter((r) => !r.labels.length),
  // under the cut, with a signal that the tool can read
  low = labelled.filter((r) => r.share !== null && r.share < 0.3 && r.q.verdict !== 'insufficient'),
  hours = (list) => list.reduce((s, r) => s + r.sec, 0) / 3600,
  noAfHours = hours(labelled) - labelled.reduce((s, r) => s + r.labels.reduce((t, l) => t + l[1] - l[0], 0), 0) / 3600;

const byLength = [3, 4, 5, 6, 8].map((k) => {
  const long = labelled.flatMap((r) => r.runs.filter((x) => x.n >= k).map((x) => overlap(x, r.labels)));
  return {
    windows: k,
    foundOfLabelledUnderCut: low.filter((r) => r.runs.some((x) => x.n >= k && overlap(x, r.labels) > 0)).length,
    noLabelUnderCutWithRun: clear.filter((r) => r.share !== null && r.share < 0.3 && r.runs.some((x) => x.n >= k)).length,
    runsWithNoLabelInThemPer100h: round((100 * long.filter((o) => o === 0).length) / noAfHours)
  };
});

// the path of the false-alarm read on half A, with the reader of that read: ECG2, or ECG, at 250 Hz
const people = listOf('a'),
  readPath = people.map((id) => {
    const m = readMember(parseHea, get('half-a'), id, new Set(people));
    return m.uv ? screen(m.uv, m.fs).verdict : 'no signal';
  });

// the healthy records again: another start, and made-up bursts of noise
const healthy = readdirSync(get('nsrdb')).filter((n) => n.endsWith('.hea')).sort().map((f) => readWfdb(join(get('nsrdb'), f), 1)),
  starts = {};
for (const s of [0, 1, 10, 600, 3600, 7200]) starts[s + ' s later'] = count(healthy.map((r) => screen(r.int16.subarray(s * r.fs), r.fs).verdict));
const rnd = mulberry32(5),
  gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd()),
  bursts = (n, fs, uv) => {
    let e = 0;
    return Float64Array.from({ length: n }, () => {
      e = rnd() < 1 / fs ? 1 : e * 0.97;
      return uv * e * gauss();
    });
  };
const clip = (v) => Math.max(-32768, Math.min(32767, Math.round(v)));
const noise = {
  firstHour: count(healthy.map((r) => screen(r.int16.subarray(0, 3600 * r.fs), r.fs).verdict)),
  firstHourWithBursts: count(
    healthy.map((r) => {
      const x = r.int16.subarray(0, 3600 * r.fs),
        e = bursts(x.length, r.fs, 1500);
      return screen(x.map((v, i) => clip(v + e[i])), r.fs).verdict;
    })
  ),
  burstsAndNoHeart: count(Array.from({ length: 20 }, () => screen(Int16Array.from(bursts(250 * 1800, 250, 800), (v) => clip(v + 20 * gauss())), 250).verdict))
};

const out = {
  tool: 'tests/open-sets.mjs, with screen.mjs of version 0.3, signal 1',
  answers: Object.fromEntries(SETS.map((s) => [s, count(R.filter((r) => r.set === s).map((r) => r.q.verdict))])),
  noLabel: { records: clear.length, hours: round(hours(clear), 1), answers: count(clear.map((r) => r.q.verdict)), possibleAfBySet: count(clear.filter((r) => r.q.verdict === 'possible-af').map((r) => r.set)), hoursWithNoBeats: round(clear.reduce((s, r) => s + (r.q.beatCoverPct === null ? r.sec : (r.sec * (100 - r.q.beatCoverPct)) / 100), 0) / 3600, 1) },
  labelledUnderCut: low.map((r) => ({
    record: r.set + ' ' + r.name,
    answer: r.q.verdict,
    longestLabelSec: Math.round(Math.max(...r.labels.map((l) => l[1] - l[0]))),
    episodes: r.q.episodes.length,
    insideLabelPct: r.runs.filter((x) => x.n >= 5).map((x) => Math.round((100 * overlap(x, r.labels)) / (x.t1 - x.t0)))
  })),
  hoursOfLabelledRecordsOutsideTheLabels: round(noAfHours, 1),
  byLength,
  shortestEpisodeMinutes: Math.min(...labelled.flatMap((r) => r.q.episodes.map((e) => e.minutes))),
  halfAOnThePathOfTheRead: count(readPath),
  healthyWithAnotherStart: starts,
  madeUpNoise: noise,
  warned: Object.fromEntries(SETS.map((s) => [s, R.filter((r) => r.set === s && r.q.warnings.length).length]))
};
const text = JSON.stringify(out, null, 2) + '\n';
if (get('out')) writeFileSync(get('out'), text);
console.log(text);
