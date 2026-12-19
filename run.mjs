// Copyright 2026 Michal Planicka
// SPDX-License-Identifier: Apache-2.0
/*
 * run.mjs — the frozen Busit rule on one recording.
 *
 *   node run.mjs <record.hea> [--signal N] [--json]     a WFDB record, format 212 or 16
 *   node run.mjs <file.txt> --fs HZ [--json]            one sample a line, in microvolts
 *   node run.mjs --selftest                             made-up input only
 *
 * This file came after the blind read and no stamp covers it. It holds no rule of its own: the windows
 * and the decision come from busit2.mjs, and the settings come from rule-2.json. It refuses to run when
 * the bytes of one of the two files are not the frozen bytes.
 *
 * Not a medical device. A clear screen does not exclude atrial fibrillation.
 */
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import * as S from './vendor/tools/af-screen-rhythm-study.mjs';
import { parseHea, readDat } from './vendor/tools/ecg-physionet-differential.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const FROZEN = {
  'rule-2.json': '765d46ecbddcd14b86e4b23899492c33321337b3eb2683294bf422e07d5a9013',
  'busit2.mjs': 'cf3be69318b6323c8f3ae6b403e275437e5eba576c0b6d162ef0e9301d59d6b2'
};
const POSSIBLE = 30,
  OCCASIONAL = 8; // the shipped record cuts, in percent of the scored windows
const NOTE = 'This share is not a figure of the study: run.mjs reads the full signal, came after the blind read and has no stamp.';

/** The frozen rule and its functions, after a check of the bytes.
 *
 * busit2.mjs selects its divisor of the SD (n or n-1) from the vendored screen at the start of each of
 * its commands. A plain import does not do that, and the CV is then wrong by a small factor. The frozen
 * file cannot change, so this function starts its self-test in this process. The self-test selects the
 * divisor, and its exit code also proves the functions. Callers that start together share one load. */
let loaded = null;
export const loadFrozen = () => (loaded ??= load());
async function load() {
  for (const [f, want] of Object.entries(FROZEN)) {
    const got = createHash('sha256').update(readFileSync(join(HERE, f))).digest('hex');
    if (got !== want) throw new Error(f + ' does not have the frozen bytes');
  }
  const rule = JSON.parse(readFileSync(join(HERE, 'rule-2.json'), 'utf8'));
  const tool = join(HERE, 'busit2.mjs');
  const { argv, exitCode } = process,
    log = console.log,
    said = [];
  let code, mod;
  try {
    process.argv = [argv[0], tool, '--selftest'];
    console.log = (...a) => said.push(a.join(' '));
    mod = await import(pathToFileURL(tool).href);
    code = process.exitCode;
  } finally {
    process.argv = argv;
    process.exitCode = exitCode;
    console.log = log;
  }
  if (code !== 0) throw new Error('the self-test of busit2.mjs did not pass: ' + said.join(' | '));
  return { rule, windowsOf: mod.windowsOf, decide: mod.decide };
}

/** Pure: true when no sample leaves the range of 20 microvolts around 0, as in a file in millivolts. */
export const looksLikeMillivolts = (int16) => int16.every((v) => Math.abs(v) <= 20);

/** Pure: one sample a line, in microvolts. A line that is not a number is an error, never a zero. */
export function parseMicrovolts(text) {
  const lines = String(text).split(/\r?\n/);
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  return Int16Array.from(lines, (l, i) => {
    const t = l.trim(),
      v = Number(t);
    if (!t || !Number.isFinite(v)) throw new Error('line ' + (i + 1) + ' is not a number');
    if (Math.abs(v) > 32767) throw new Error('line ' + (i + 1) + ' is outside 16 bits: the unit must be microvolts');
    return Math.round(v);
  });
}

function readWfdb(path, signal) {
  const head = parseHea(readFileSync(path, 'utf8'));
  const s0 = head.signals[signal - 1];
  if (!s0) throw new Error('the record has no signal ' + signal);
  if (new Set(head.signals.map((s) => s.file + ' ' + s.format)).size > 1) throw new Error('the signals are in more than one file or format');
  const dat = join(dirname(path), s0.file);
  if (!existsSync(dat)) throw new Error('no signal file ' + s0.file);
  const sig = readDat(readFileSync(dat), head.nsig, s0.format)[signal - 1];
  return { int16: S.toMicrovolts(sig, s0, sig.length), fs: head.fs };
}

/** Pure: the record verdict. The share is rounded to one decimal before the cuts, as in the frozen tool. */
export function verdictOf(flagged, scored) {
  const pct = +((100 * flagged) / scored).toFixed(1);
  return { flaggedPct: pct, verdict: pct >= POSSIBLE ? 'possible-af' : pct >= OCCASIONAL ? 'occasional-irregular' : 'no-af' };
}

/** The answer for one signal in microvolts. */
export async function screen(int16, fs) {
  const { rule, windowsOf, decide } = await loadFrozen();
  if (!(fs > 0)) throw new Error('the sampling rate must be above 0');
  const ctx = S.makeStudyRealm(),
    box = S.installCapture(ctx);
  let run;
  try {
    run = S.runPipeline(ctx, box, int16, fs);
  } catch (e) {
    if (!/^Too few R-peaks/.test(e.message)) throw e;
    run = { cap: null, why: 'the detector found too few beats' };
  }
  const base = { verdict: 'insufficient', flaggedPct: null, flagged: 0, scored: 0, windows: 0, withoutFeatures: 0, beats: null, hours: +(int16.length / fs / 3600).toFixed(2) };
  if (!run.cap) return { ...base, why: run.why };
  const w = windowsOf(run.cap, [], run.cap.af);
  if (!w.consistent) throw new Error('the windows do not agree with the vendored screen');
  const scored = w.wins.filter((x) => x.f);
  const bare = scored.filter((x) => !x.f.ctx[rule.clean + rule.m]).length;
  const out = { ...base, windows: w.wins.length, scored: scored.length, withoutFeatures: bare, beats: run.cap.refIdx.length };
  if (!scored.length) return { ...out, why: 'no window has 20 usable intervals' };
  if (bare === scored.length) return { ...out, why: 'no window has 12 usable interval changes' };
  const flagged = scored.filter((x) => decide(x.f, rule)).length;
  return { ...out, flagged, ...verdictOf(flagged, scored.length), why: null };
}

/* ── made-up input ── */
function madeUp(rrMs, fs, rnd) {
  const total = rrMs.reduce((a, b) => a + b, 0) + 2000;
  const x = new Int16Array(Math.round((total / 1000) * fs));
  const bump = (c, a, w) => {
    for (let i = Math.max(0, Math.round((c - 4 * w) * fs)); i < Math.min(x.length, (c + 4 * w) * fs); i++) x[i] += Math.round(a * Math.exp(-0.5 * ((i / fs - c) / w) ** 2));
  };
  let t = 1;
  for (const rr of rrMs) {
    bump(t - 0.03, -120, 0.01);
    bump(t, 1100, 0.011);
    bump(t + 0.03, -200, 0.011);
    bump(t + 0.24, 220, 0.04);
    t += rr / 1000;
  }
  for (let i = 0; i < x.length; i++) x[i] += Math.round(16 * (rnd() - 0.5));
  return x;
}
async function selftest() {
  let bad = 0,
    n = 0;
  const ok = (what, c) => {
    n++;
    if (!c) {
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
  const { argv } = process,
    { log } = console;
  const pair = await Promise.allSettled([screen(new Int16Array(500), 250), screen(new Int16Array(500), 250)]);
  ok('two screens can start together', pair.every((p) => p.status === 'fulfilled') && process.argv === argv && console.log === log);
  const rnd = S.mulberry32(11),
    fs = 250;
  const even = await screen(madeUp(Array.from({ length: 400 }, () => 850 + 20 * rnd()), fs, rnd), fs);
  const wild = await screen(madeUp(Array.from({ length: 400 }, () => 600 + 400 * rnd()), fs, rnd), fs);
  ok('even beats read no-af, with 0 flags: ' + JSON.stringify(even), even.verdict === 'no-af' && even.flagged === 0 && even.scored >= 11);
  ok('random beats read possible-af: ' + JSON.stringify(wild), wild.verdict === 'possible-af' && wild.flaggedPct > 90);
  const cuts = [[299, 'occasional-irregular'], [300, 'possible-af'], [79, 'no-af'], [80, 'occasional-irregular']];
  for (const [k, v] of cuts) ok(k + ' of 1000 windows reads ' + v, verdictOf(k, 1000).verdict === v);
  const flat = await screen(new Int16Array(fs * 60), fs);
  ok('a flat line reads insufficient, with a null share and a reason: ' + JSON.stringify(flat), flat.verdict === 'insufficient' && flat.flaggedPct === null && !!flat.why);
  ok('the text reader keeps the numbers', parseMicrovolts('1\n-2.6\n3\n\n').join() === '1,-3,3');
  ok('an empty line inside the data is an error', throws(() => parseMicrovolts('1\n\n3\n')));
  ok('a word is an error', throws(() => parseMicrovolts('1\nNaN\n')));
  ok('a signal in millivolts is seen, and one in microvolts is not', looksLikeMillivolts(parseMicrovolts('1.1\n-0.2\n')) && !looksLikeMillivolts(parseMicrovolts('1100\n-200\n')));
  ok('a value outside 16 bits is an error', throws(() => parseMicrovolts('40000\n')));
  ok('a sampling rate of 0 is an error', await screen(new Int16Array(10), 0).then(() => false, () => true));
  console.log(bad ? `${bad} of ${n} checks failed` : `${n} of ${n} checks pass`);
  return bad ? 1 : 0;
}

async function main(argv) {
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
  if (!path) throw new Error('give a file: node run.mjs <record.hea>, or node run.mjs <file.txt> --fs HZ');
  let input;
  if (/\.hea$/i.test(path)) {
    if (o.fs) throw new Error('--fs is for a text file: a .hea file gives its own rate');
    if (!/^[1-9]\d*$/.test(o.signal)) throw new Error('--signal needs a number from 1');
    input = readWfdb(path, Number(o.signal));
  } else {
    if (!(Number(o.fs) > 0)) throw new Error('a text file needs --fs, the samples in one second');
    input = { int16: parseMicrovolts(readFileSync(path, 'utf8')), fs: Number(o.fs) };
    if (looksLikeMillivolts(input.int16)) console.error('run.mjs: no sample is above 20 microvolts. The file must be in microvolts, not millivolts.');
  }
  const r = await screen(input.int16, input.fs);
  if (o.json) console.log(JSON.stringify({ ...r, note: NOTE }));
  else {
    console.log('verdict: ' + r.verdict + (r.why ? ' (' + r.why + ')' : ''));
    if (r.flaggedPct !== null) console.log(`flagged: ${r.flagged} of ${r.scored} scored windows, ${r.flaggedPct.toFixed(1)} %`);
    console.log(`windows: ${r.windows}, of 32 intervals · scored with no features: ${r.withoutFeatures} · hours: ${r.hours}`);
    console.log(NOTE);
    console.log('Not a medical device. A clear screen does not exclude atrial fibrillation.');
  }
  return 0;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (e) {
    console.error('run.mjs: ' + e.message);
    process.exitCode = 2;
  }
}
