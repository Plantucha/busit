// Copyright 2026 Michal Planicka
// SPDX-License-Identifier: Apache-2.0
/*
 * screen.mjs — Busit 0.2 on one recording.
 *
 *   node screen.mjs <record.hea> [--signal N] [--json]     a WFDB record, format 212 or 16
 *   node screen.mjs <file.txt> --fs HZ [--json]            one sample a line, in microvolts
 *   node screen.mjs --selftest                             made-up input only
 *
 * The decision of each window comes from engine3.mjs, a port of tenhz-af v2.2. The record cut is 30 % of
 * the analysed time. The file run.mjs has the old rule.
 *
 * Not a medical device. A clear screen does not exclude atrial fibrillation.
 */
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { detect, burden, BEATS } from './engine3.mjs';
import { parseMicrovolts, looksLikeMillivolts } from './run.mjs';
import { mulberry32 } from './vendor/tools/af-screen-rhythm-study.mjs';
import { parseHea, readDat } from './vendor/tools/ecg-physionet-differential.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const FROZEN = {
  'model.json': '3558dfc26f5ab318fe6dfdb7bc4fc1bb058b420ea361605e18248a1ea0b7c81b',
  'guard_titen.csv': '88cc40e53c8cb8aae5e3f8d116431cb2bab22baa9d8d7dc7f45422e5a3ab99cf'
};
const CUT = 0.3; // the record cut, as a share of the analysed time, with no rounding before it
const ABSENT = { 16: -32768, 212: -2048 }; // the WFDB code for an absent sample
const LONGEST = (BEATS * 60) / 20; // seconds: the engine never marks a window that is longer, at 20 beats per minute
const MIN_FS = 100; // the lowest rate with a margin over the pass bands of the engine
const NOTE = 'The decision is a screen of one ECG lead. It is not a diagnosis.';

/** Pure: the record verdict from the share of the analysed time. */
export const verdictOf = (share) => (share === null ? 'insufficient' : share >= CUT ? 'possible-af' : 'no-af');

/** Pure: the longest stretch with no absent sample, as [start, end). */
export function longestStretch(raw, absent) {
  let best = [0, 0],
    a = 0;
  for (let i = 0; i <= raw.length; i++)
    if (i === raw.length || raw[i] === absent) {
      if (i - a > best[1] - best[0]) best = [a, i];
      a = i + 1;
    }
  return best;
}

/** Pure: gain, zero and unit of one signal, from its line in the header. The vendored reader drops the unit
 * and an exponent. An absent unit is mV, and a gain of 0 is 200 for each mV: the WFDB rules. */
export function scaleOf(text, signal) {
  const line = String(text).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))[signal],
    f = (line ?? '').split(/\s+/),
    m = /^([+-]?[0-9.]+(?:e[+-]?\d+)?)(?:\(([+-]?\d+)\))?(?:\/(\S+))?$/i.exec(f[2] ?? '200');
  if (!m || !Number.isFinite(Number(m[1]))) throw new Error('the gain "' + f[2] + '" is not readable');
  const uv = /^mv$/i.test(m[3] ?? 'mV') ? 1000 : /^uv$/i.test(m[3]) ? 1 : null;
  if (uv === null) throw new Error('the unit "' + m[3] + '" is not mV or uV');
  const zero = Number(m[2] ?? f[4] ?? 0);
  return { uvPerStep: uv / (Number(m[1]) || 200), zero: Number.isFinite(zero) ? zero : 0 };
}

/** One signal of a WFDB record. An absent sample ends a stretch, and only the longest stretch goes on. */
export function readWfdb(path, signal) {
  const text = readFileSync(path, 'utf8'),
    head = parseHea(text),
    s0 = head.signals[signal - 1];
  if (!s0) throw new Error('the record has no signal ' + signal);
  if (new Set(head.signals.map((s) => s.file + ' ' + s.format)).size > 1) throw new Error('the signals are in more than one file or format');
  const dat = join(dirname(path), s0.file);
  if (!existsSync(dat)) throw new Error('no signal file ' + s0.file);
  const raw = readDat(readFileSync(dat), head.nsig, s0.format)[signal - 1],
    [a, b] = longestStretch(raw, ABSENT[s0.format]);
  const { uvPerStep, zero } = scaleOf(text, signal),
    int16 = Int16Array.from({ length: b - a }, (_, i) => Math.max(-32768, Math.min(32767, Math.round((raw[a + i] - zero) * uvPerStep))));
  return { int16, fs: head.fs, samples: raw.length, name: s0.desc };
}

/** The rule on one recording, in whole microvolts. The share is null when no window has an answer. */
export function screen(int16, fs, samples = int16.length) {
  if (!(fs >= MIN_FS)) throw new Error('the sampling rate must be ' + MIN_FS + ' Hz or more');
  for (const [f, want] of Object.entries(FROZEN))
    if (createHash('sha256').update(readFileSync(join(HERE, 'third-party/tenhz-af', f))).digest('hex') !== want) throw new Error(f + ' does not have the frozen bytes');
  const hours = (n) => +(n / fs / 3600).toFixed(2),
    { beats, windows } = detect(Float64Array.from(int16, (v) => v / 1000), fs),
    share = windows.length ? burden(windows) : null,
    flagged = windows.filter((w) => w.af).length,
    long = windows.filter((w) => w.t1 - w.t0 > LONGEST),
    warnings = [];
  if (int16.length < samples)
    warnings.push(`the signal has absent samples. Only the longest part is in the answer: ${((100 * int16.length) / samples).toFixed(1)} % of the record`);
  if (long.length)
    warnings.push(`${long.length} of ${windows.length} windows have a long stretch with no beats. Their ${(long.reduce((s, w) => s + w.t1 - w.t0, 0) / 3600).toFixed(2)} hours count as time with no fibrillation`);
  return {
    verdict: verdictOf(share),
    flaggedPct: share === null ? null : +(100 * share).toFixed(1),
    flagged,
    scored: windows.length,
    beats: beats.length,
    hours: hours(samples),
    hoursRead: hours(int16.length),
    why: share === null ? `no window of ${BEATS} beats is in the signal` : null,
    warnings
  };
}

/* ── made-up input ── */
/** An ECG with the given intervals. A P wave and a constant P-R time are in it only on request. */
export function madeUp(rrMs, fs, pWave, rnd) {
  const x = new Float64Array(Math.round(((rrMs.reduce((a, b) => a + b, 0) + 2000) / 1000) * fs));
  const bump = (c, a, w) => {
    for (let i = Math.max(0, Math.round((c - 4 * w) * fs)); i < Math.min(x.length, (c + 4 * w) * fs); i++) x[i] += a * Math.exp(-0.5 * ((i / fs - c) / w) ** 2);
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
  return Int16Array.from(x, (v) => Math.round(v + (rnd() - 0.5) * 20));
}

function selftest() {
  let n = 0,
    bad = 0;
  const ok = (what, pass) => {
    n++;
    if (!pass) {
      bad++;
      console.log('FAIL ' + what);
    }
  };
  const throws = (f) => {
    try {
      f();
      return false;
    } catch {
      return true;
    }
  };
  const rnd = mulberry32(11),
    fs = 250;
  const evenRr = Array.from({ length: 700 }, () => 850 + 20 * rnd()),
    wildRr = Array.from({ length: 700 }, () => 600 + 400 * rnd());
  const even = screen(madeUp(evenRr, fs, true, rnd), fs),
    wild = screen(madeUp(wildRr, fs, false, rnd), fs);
  ok('even beats read no-af, with 0 flags: ' + JSON.stringify(even), even.verdict === 'no-af' && even.flagged === 0 && even.scored >= 10);
  ok('random beats read possible-af: ' + JSON.stringify(wild), wild.verdict === 'possible-af' && wild.flaggedPct > 90);
  ok('the beat count agrees with the made-up ECG', Math.abs(even.beats - 700) <= 7 && Math.abs(wild.beats - 700) <= 14);
  for (const [share, v] of [[0.3, 'possible-af'], [0.29999, 'no-af'], [0, 'no-af'], [null, 'insufficient']]) ok('a share of ' + share + ' reads ' + v, verdictOf(share) === v);
  const flat = screen(new Int16Array(fs * 60), fs);
  ok('a flat line reads insufficient, with a null share and a reason: ' + JSON.stringify(flat), flat.verdict === 'insufficient' && flat.flaggedPct === null && !!flat.why);
  const short = screen(madeUp(evenRr.slice(0, 40), fs, true, rnd), fs);
  ok('40 beats read insufficient', short.verdict === 'insufficient' && short.flaggedPct === null);
  ok('an absent sample ends a stretch', longestStretch([1, 2, -9, 3, 4, 5, -9, 6], -9).join() === '3,6');
  ok('a signal with only absent samples has an empty stretch', longestStretch([-9, -9], -9).join() === '0,0');
  ok('an empty signal reads insufficient', screen(new Int16Array(0), fs).verdict === 'insufficient');
  ok('a sampling rate under 100 Hz is an error', throws(() => screen(new Int16Array(10), 50)) && throws(() => screen(new Int16Array(10), 0)) && throws(() => screen(new Int16Array(10), NaN)));
  ok('a word or an empty line is an error', throws(() => parseMicrovolts('1\nNaN\n')) && throws(() => parseMicrovolts('1\n\n3\n')));
  const scale = (g) => scaleOf('r 1 250 9\nr.dat 16 ' + g + ' 16 7 0 0 0 II', 1);
  for (const g of ['1000/mV', '1/uV', '1e3/mV', '1.0e+03(7)/mV', '1000(7)', '1000']) ok('the gain ' + g + ' is 1 microvolt a step', Math.abs(scale(g).uvPerStep - 1) < 1e-12 && scale(g).zero === 7);
  ok('a gain of 0 is 200 for each mV', scale('0').uvPerStep === 5);
  ok('a number in parentheses is the zero', scale('200(-3)/mV').zero === -3);
  ok('an unknown unit or an unreadable gain is an error', throws(() => scale('1000/V')) && throws(() => scale('abc')));
  const part = screen(madeUp(evenRr, fs, true, rnd), fs, 1e6);
  ok('a part of a record gives a warning', part.warnings.length === 1 && /absent/.test(part.warnings[0]) && !even.warnings.length);
  const a = madeUp(wildRr, fs, false, rnd),
    gap = new Int16Array(2 * a.length + fs * 3600);
  gap.set(a);
  gap.set(a, a.length + fs * 3600);
  ok('a long stretch with no beats gives a warning', screen(gap, fs).warnings.some((w) => /no beats/.test(w)));
  ok('a sample that is not a number stops the engine', throws(() => detect(new Float64Array(5000).fill(NaN), fs)));
  console.log(bad ? `${bad} of ${n} checks failed` : `${n} of ${n} checks pass`);
  return bad ? 1 : 0;
}

function main(argv) {
  if (argv.length === 1 && argv[0] === '--selftest') return selftest();
  const o = { signal: '1' };
  let path = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if ((a === '--fs' || a === '--signal') && argv[i + 1] !== undefined) o[a.slice(2)] = argv[++i];
    else if (!a.startsWith('--') && path === null) path = a;
    else throw new Error('unknown or empty argument ' + a);
  }
  if (!path) throw new Error('give a file: node screen.mjs <record.hea>, or node screen.mjs <file.txt> --fs HZ');
  let input;
  if (/\.hea$/i.test(path)) {
    if (o.fs) throw new Error('--fs is for a text file: a .hea file gives its own rate');
    if (!/^[1-9]\d*$/.test(o.signal)) throw new Error('--signal needs a number from 1');
    input = readWfdb(path, Number(o.signal));
  } else {
    if (!(Number(o.fs) > 0)) throw new Error('a text file needs --fs, the samples in one second');
    input = { int16: parseMicrovolts(readFileSync(path, 'utf8')), fs: Number(o.fs) };
    if (looksLikeMillivolts(input.int16)) console.error('screen.mjs: no sample is above 20 microvolts. The file must be in microvolts, not millivolts.');
  }
  const r = screen(input.int16, input.fs, input.samples);
  if (o.json) console.log(JSON.stringify({ signal: input.name ?? null, ...r, note: NOTE }));
  else {
    if (input.name) console.log(`signal: ${o.signal}, ${input.name}`);
    console.log('verdict: ' + r.verdict + (r.why ? ' (' + r.why + ')' : ''));
    if (r.flaggedPct !== null) console.log(`flagged: ${r.flagged} of ${r.scored} windows of ${BEATS} beats, ${r.flaggedPct.toFixed(1)} % of the analysed time`);
    for (const w of r.warnings) console.log('WARNING: ' + w + '.');
    console.log(`beats: ${r.beats} · hours: ${r.hours} · hours read: ${r.hoursRead}`);
    console.log(NOTE);
    console.log('Not a medical device. A clear screen does not exclude atrial fibrillation.');
  }
  return 0;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error('screen.mjs: ' + e.message);
    process.exitCode = 2;
  }
}
