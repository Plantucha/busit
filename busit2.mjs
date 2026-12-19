// Copyright 2026 Michal Planicka
// SPDX-License-Identifier: Apache-2.0
/*
 * busit2.mjs — Busit with the ectopic intervals taken out. Plan: pre-statements/2026-12-18-busit-2.md
 *
 *   node busit2.mjs --selftest                                  made-up input only
 *   node busit2.mjs capture --afdb D --mitdb D --nsrdb D --out F   the windows of the fit sets, no rate
 *   node busit2.mjs fit --in F                                  the selection over the 1980 candidates
 *   node busit2.mjs score --ltafdb D [--smoke N] [--json F]     the one blind read, with rule-2.json
 *
 * `vendor/` holds unchanged files of Tepna: the ECG code of commit d2bb4d7a1, and the study tool of
 * commit d8d4de364, where those ECG files have the same bytes. The detector, the quality gate, the
 * classifier and the window classes come from there. Only the decision of one window is new.
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as S from './vendor/tools/af-screen-rhythm-study.mjs';
import { parseHea, readDat, BEAT_CODES } from './vendor/tools/ecg-physionet-differential.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const W = S.W;
const MIN_KNOWN = 8;
const EXPECTED_LTAFDB = 84;

/** Pure: the measured features of the window that starts at interval s, or null when it has no score. */
export function features(rr, sqi, types, spansGap, s) {
  const seg = [],
    k = { N: 0, S: 0, V: 0, U: 0 };
  for (let j = s; j < s + W; j++) {
    if (spansGap && spansGap[j]) return null;
    if (sqi[j] >= 0.4 && rr[j] >= 300 && rr[j] <= 2000) {
      seg.push(rr[j]);
      if (!(types[j] in k)) throw new Error('unknown beat type ' + types[j]);
      k[types[j]]++;
    }
  }
  if (seg.length < 20) return null;
  const m = seg.reduce((a, b) => a + b, 0) / seg.length;
  const sd = Math.sqrt(seg.reduce((a, b) => a + (b - m) ** 2, 0) / (seg.length - SD_DDOF));
  const bins = {};
  for (let i = 1; i < seg.length; i++) {
    const b = Math.round((seg[i] - seg[i - 1]) / 25);
    bins[b] = (bins[b] || 0) + 1;
  }
  const tot = seg.length - 1;
  let H = 0;
  for (const c of Object.values(bins)) H -= (c / tot) * Math.log(c / tot);
  return { cv: sd / m, hn: H / Math.log(tot), n: seg.length, ...k };
}
/** The features of the plan: interval j is out when beat j or beat j-1 is ectopic. Null below 12 changes. */
export const MIN_CHANGES = 12;
export const CLEAN = { none: '', V: 'V', SV: 'SV' };
export function cleanFeatures(rr, sqi, types, s, ect) {
  const bad = (j) => j >= 0 && ect.includes(types[j]);
  const kept = [];
  for (let j = s; j < s + W; j++) if (sqi[j] >= 0.4 && rr[j] >= 300 && rr[j] <= 2000 && !bad(j) && !bad(j - 1)) kept.push(j);
  const bins = {};
  let tot = 0;
  for (let i = 1; i < kept.length; i++) {
    if (kept[i] !== kept[i - 1] + 1) continue;
    const b = Math.round((rr[kept[i]] - rr[kept[i - 1]]) / 25);
    bins[b] = (bins[b] || 0) + 1;
    tot++;
  }
  if (tot < MIN_CHANGES) return null;
  const x = kept.map((j) => rr[j]),
    m = x.reduce((a, b) => a + b, 0) / x.length;
  const sd = Math.sqrt(x.reduce((a, b) => a + (b - m) ** 2, 0) / (x.length - SD_DDOF));
  let H = 0;
  for (const c of Object.values(bins)) H -= (c / tot) * Math.log(c / tot);
  return { cv: sd / m, hn: H / Math.log(tot) };
}
const hasGap = (spansGap, s) => {
  if (spansGap) for (let j = s; j < s + W; j++) if (spansGap[j]) return true;
  return false;
};

/** Pure: the mean features of the context of window i. The context stops at a window with a gap. */
export function contextOf(wins, i, clean, m) {
  const half = (m - 1) / 2;
  let cv = 0,
    hn = 0,
    n = 0;
  const add = (w) => {
    const x = w.g[clean];
    if (x) {
      cv += x.cv;
      hn += x.hn;
      n++;
    }
  };
  if (!wins[i].gap) add(wins[i]);
  for (const d of [-1, 1])
    for (let k = 1; k <= half; k++) {
      const w = wins[i + d * k];
      if (!w || w.gap) break;
      add(w);
    }
  return n ? { cv: cv / n, hn: hn / n } : null;
}
const KEYS = Object.keys(CLEAN),
  MS = [1, 3, 5, 7];
/** Put the context of each scored window on it, once, for every clean step and width. */
export function attachContext(wins) {
  wins.forEach((w, i) => {
    if (!w.f) return;
    w.f.ctx = {};
    for (const c of KEYS) for (const m of MS) w.f.ctx[c + m] = contextOf(wins, i, c, m);
  });
}
let SD_DDOF = 1; // `calibrate` sets it from the vendored function, so no copy of a formula is assumed

/** The shipped decision, with `U` as ectopy. It exists to prove that `features` is right. */
export const shippedFlag = (f) => f.cv > 0.13 && f.hn > 0.72 && (f.S + f.V + f.U) / f.n < 0.25;

/** The ectopy share over known beats, or null when fewer than 8 beats are known. */
export function share(f, ect) {
  const known = f.N + f.S + f.V;
  if (known < MIN_KNOWN) return null;
  return (ect === 'V' ? f.V : f.S + f.V) / known;
}
export function decide(f, r) {
  const x = f.ctx[r.clean + r.m];
  if (!x || !(x.cv > r.c && x.hn > r.h)) return false;
  if (r.e === null) return true;
  const v = share(f, 'V');
  return v === null || v < r.e;
}

export function candidates() {
  const out = [];
  for (const clean of KEYS)
    for (const m of MS)
      for (let c = 6; c <= 14; c += 2) for (let h = 60; h <= 80; h += 2) for (const e of [0.3, 0.5, null]) out.push({ clean, m, c: c / 100, h: h / 100, e });
  return out;
}

function calibrate(afScreen) {
  const rr = Array.from({ length: W * 2 }, (_, i) => 700 + ((i * 137) % 400));
  const ones = rr.map(() => 1),
    t = rr.map(() => 'N');
  for (const d of [0, 1]) {
    SD_DDOF = d;
    const a = features(rr, ones, t, null, 0),
      b = features(rr, ones, t, null, W);
    const r = afScreen(rr, ones, t);
    if (+((a.cv + b.cv) / 2).toFixed(3) === r.irregIndex && +((a.hn + b.hn) / 2).toFixed(3) === r.shannon) return d;
  }
  throw new Error('the features do not match the vendored screen');
}

/* ── one record ── */
const ids = (dir) =>
  readdirSync(dir)
    .filter((f) => /^[0-9A-Za-z]+\.hea$/.test(f))
    .map((f) => f.slice(0, -4))
    .sort();

/** Windows of one interval series: [class, scored features or null]. The check compares with the shipped answer. */
export function windowsOf(cap, segs, whole) {
  const { rr, sqi, types, spansGap, refIdx } = cap;
  const wins = [];
  for (let s = 0; rr.length >= W + 2 && s + W <= rr.length; s += W) {
    const [a, b] = S.pipelineSpan(refIdx, s);
    const g = {};
    for (const k of KEYS) g[k] = cleanFeatures(rr, sqi, types, s, CLEAN[k]);
    wins.push({ cls: S.classifySpan(segs, a, b), f: features(rr, sqi, types, spansGap, s), g, gap: hasGap(spansGap, s) });
  }
  attachContext(wins);
  const sc = wins.filter((w) => w.f);
  const pct = sc.length ? +((100 * sc.filter((w) => shippedFlag(w.f)).length) / sc.length).toFixed(1) : null;
  return { wins, consistent: pct === whole.suspiciousPct };
}

function readRecord(ctx, box, dir, id, set) {
  const f = (x) => join(dir, id + '.' + x);
  const heaText = readFileSync(f('hea'), 'utf8');
  if (!existsSync(f('dat'))) return { why: 'no signal file' };
  const first = heaText.split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith('#')).split(/\s+/);
  const fs = Number(String(first[2]).split('/')[0]),
    nsamp = Number(first[3]) || 0;
  const beatExt = set === 'afdb' ? (existsSync(f('qrsc')) ? 'qrsc' : 'qrs') : 'atr';
  const beats = S.readAnn(readFileSync(f(beatExt))).filter((a) => BEAT_CODES.has(a.code));
  if (beats.length < 2) return { why: 'fewer than two reference beats' };
  const last = beats[beats.length - 1].sample;
  const segs = set === 'nsrdb' ? [{ from: beats[0].sample, to: last, label: '(N' }] : S.rhythmSegments(S.readAnn(readFileSync(f('atr'))), nsamp > 0 ? nsamp : last);
  const head = parseHea(heaText);
  const sig = readDat(readFileSync(f('dat')), head.nsig, head.signals[0].format)[0];
  const run = S.runPipeline(ctx, box, S.toMicrovolts(sig, head.signals[0], last + Math.round(fs)), fs);
  if (!run.cap) return { why: run.why };
  const w = windowsOf(run.cap, segs, run.cap.af);
  const b = S.burden(segs);
  return { row: { set, id, recordClass: S.recordClass(b), burdenAf: b.af, consistent: w.consistent, wins: w.wins } };
}

function readSets(dirs, smoke, log) {
  const ctx = S.makeStudyRealm(),
    box = S.installCapture(ctx);
  calibrate(ctx.ECGMorph.afScreen);
  const rows = [],
    refused = [],
    found = {};
  for (const [set, dir] of Object.entries(dirs)) {
    let list = ids(dir);
    found[set] = list.length;
    if (smoke) list = list.slice(0, smoke);
    for (const id of list) {
      const t0 = Date.now();
      let r;
      try {
        r = readRecord(ctx, box, dir, id, set);
      } catch (e) {
        r = { why: 'error: ' + e.message };
      }
      if (r.row) rows.push(r.row);
      else refused.push({ record: set + '/' + id, why: r.why });
      log(set + '/' + id + ': ' + (r.row ? r.row.wins.length + ' windows, check ' + (r.row.consistent ? 'agrees' : 'DISAGREES') : 'refused: ' + r.why) + ', ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
    }
  }
  return { rows, refused, found };
}

/* ── statistics ── */
const scored = (r, cls) => r.wins.filter((w) => w.f && w.cls === cls);
export function measure(rows, flag) {
  const R = rows.map((r) => {
    const af = scored(r, 'AF'),
      non = scored(r, 'nonAF'),
      all = r.wins.filter((w) => w.f);
    const pct = all.length ? +((100 * all.filter((w) => flag(w.f)).length) / all.length).toFixed(1) : null;
    return { set: r.set, id: r.id, cls: r.recordClass, se: [af.filter((w) => flag(w.f)).length, af.length], sp: [non.filter((w) => !flag(w.f)).length, non.length], pct, possible: pct !== null && pct >= 30 };
  });
  return R;
}
const possible = (R, c) => {
  const x = R.filter((r) => r.cls === c && r.pct !== null);
  return { k: x.filter((r) => r.possible).length, n: x.length, pct: x.length ? (100 * x.filter((r) => r.possible).length) / x.length : null };
};
const rate = (R, key, boot = S.BOOT) => S.pooledRate(R, (r) => r[key], S.SEED, boot);

/** Paired record bootstrap of the difference of two window sensitivities, in points. */
export function pairedGain(A, B) {
  const p = A.map((a, i) => [a.se[0], B[i].se[0], a.se[1]]);
  const d = (v) => {
    const n = v.reduce((x, r) => x + r[2], 0);
    return n ? (100 * v.reduce((x, r) => x + r[0] - r[1], 0)) / n : null;
  };
  const rnd = S.mulberry32(S.SEED),
    vals = [];
  for (let b = 0; b < S.BOOT; b++) {
    const x = d(p.map(() => p[Math.floor(rnd() * p.length)]));
    if (x !== null) vals.push(x);
  }
  vals.sort((x, y) => x - y);
  return { points: d(p), lo: vals.length ? vals[Math.floor(0.025 * (vals.length - 1))] : null, hi: vals.length ? vals[Math.ceil(0.975 * (vals.length - 1))] : null };
}

/* ── the fit ── */
export function select(rows) {
  const by = (s) => rows.filter((r) => r.set === s);
  let best = null,
    eligible = 0;
  for (const rule of candidates()) {
    const flag = (f) => decide(f, rule);
    const A = measure(by('afdb'), flag),
      M = measure(by('mitdb'), flag),
      N = measure(by('nsrdb'), flag);
    const q = { spN: rate(N, 'sp', 0).pct, spA: rate(A, 'sp', 0).pct, spM: rate(M, 'sp', 0).pct, z: possible([...A, ...M, ...N], 'Z').pct, se: rate(A, 'se', 0).pct };
    if (!(q.spN >= 97 && q.spA >= 90 && q.spM >= 90 && q.z <= 5)) continue;
    if (best && !(q.se > best.q.se || (q.se === best.q.se && q.spM > best.q.spM))) {
      // it cannot win, but the count of eligible rules needs its limits
      if (rate(N, 'sp').lo >= 95 && rate(A, 'sp').lo >= 85) eligible++;
      continue;
    }
    if (!(rate(N, 'sp').lo >= 95 && rate(A, 'sp').lo >= 85)) continue;
    eligible++;
    best = { rule, q };
  }
  return { best, eligible };
}

const f1 = (v) => (v == null ? '—' : v.toFixed(1));
const show = (r) => `${f1(r.pct)} % (${r.k} of ${r.n}; ${r.recordsWithTrials} records; ${f1(r.lo)} to ${f1(r.hi)})`;
/** The rates over the windows with a null share alone: those can flag with no ectopy check. */
export function nullShareRates(rows, rule) {
  const only = rows.map((r) => ({ ...r, wins: r.wins.filter((w) => w.f && share(w.f, 'V') === null) }));
  const R = measure(only, (f) => decide(f, rule));
  return { se: rate(R, 'se'), sp: rate(R, 'sp') };
}
function reportNull(rows, rule) {
  for (const s of [...new Set(rows.map((r) => r.set))]) {
    const x = nullShareRates(rows.filter((r) => r.set === s), rule);
    console.log(`  ${s}, null share only: sensitivity ${show(x.se)} · specificity ${show(x.sp)}`);
  }
}
function report(rows, flag) {
  const R = measure(rows, flag),
    out = {};
  for (const s of [...new Set(rows.map((r) => r.set))]) {
    const x = R.filter((r) => r.set === s);
    out[s] = { se: rate(x, 'se'), sp: rate(x, 'sp') };
    console.log(`  ${s}: sensitivity ${show(out[s].se)} · specificity ${show(out[s].sp)}`);
  }
  for (const c of ['Z', 'F', 'L', 'H']) {
    out[c] = possible(R, c);
    console.log(`  class ${c}: possible-af ${out[c].k} of ${out[c].n}`);
  }
  return { R, out };
}

/* ── the blind read ── */
export function judge(rows, refused, found, rule) {
  const N = measure(rows, (f) => decide(f, rule)),
    O = measure(rows, shippedFlag);
  const se = rate(N, 'se'),
    sp = rate(N, 'sp'),
    h = possible(N, 'H'),
    g = pairedGain(N, O);
  const gates = [
    { id: 'B1', value: se.pct, lower: se.lo, met: se.pct === null || se.lo === null ? null : se.pct >= 85 && se.lo >= 80 },
    { id: 'B2', value: sp.pct, lower: sp.lo, met: sp.pct === null || sp.lo === null ? null : sp.pct >= 90 && sp.lo >= 85 },
    { id: 'B3', value: h.pct, lower: null, met: h.pct === null ? null : h.pct >= 80 },
    { id: 'B4', value: g.points, lower: g.lo, met: g.lo === null ? null : g.lo > 0 }
  ];
  const why = [];
  const total = rows.length + refused.length;
  if (found !== EXPECTED_LTAFDB) why.push(`${found} records found, ${EXPECTED_LTAFDB} expected`);
  if (!total || refused.length / total > 0.05) why.push(`${refused.length} of ${total} records refused`);
  if (rows.some((r) => !r.consistent)) why.push('the window check failed on a record');
  if (gates.some((x) => x.met === null)) why.push('a gate has no data');
  return { status: why.length ? 'UNKNOWN' : gates.every((x) => x.met) ? 'PASS' : 'FAIL', why, gates };
}

/* ── self-test, made-up input ── */
function selftest() {
  let bad = 0,
    n = 0;
  const ok = (what, c) => {
    n++;
    if (!c) {
      bad++;
      console.log('FAIL ' + what);
    }
  };
  const ctx = S.makeStudyRealm();
  const af = ctx.ECGMorph.afScreen;
  calibrate(af);
  const rnd = S.mulberry32(7),
    L = W * 60;
  const rr = Array.from({ length: L }, (_, i) => (i % 960 < 480 ? 800 + 20 * rnd() : 450 + 600 * rnd()));
  const sqi = rr.map(() => (rnd() < 0.1 ? 0.2 : 1));
  const types = rr.map(() => ['N', 'N', 'N', 'N', 'N', 'S', 'V', 'U'][Math.floor(rnd() * 8)]);
  const gap = rr.map((_, i) => (i === 70 ? 1 : 0));
  const refIdx = [0];
  for (const x of rr) refIdx.push(refIdx[refIdx.length - 1] + x / 4);
  const segs = [{ from: -1, to: 1e9, label: '(AFIB' }];
  const cap = { rr, sqi, types, spansGap: gap, refIdx };
  const w = windowsOf(cap, segs, af(rr, sqi, types, gap));
  ok('the features reproduce the shipped share', w.consistent);
  ok('the window with the gap has no score', w.wins[2].f === null && w.wins[1].f !== null);
  ok('the shipped share is not trivial', w.wins.some((x) => x.f && shippedFlag(x.f)) && w.wins.some((x) => x.f && !shippedFlag(x.f)));
  ok('a wrong published share is seen', !windowsOf(cap, segs, { suspiciousPct: -1 }).consistent);
  const ctxAll = (x) => Object.fromEntries(KEYS.flatMap((c) => MS.map((m) => [c + m, x])));
  const R0 = { clean: 'SV', m: 3, c: 0.1, h: 0.7, e: 0.3 };
  const irr = { cv: 0.3, hn: 0.9, n: 32, ctx: ctxAll({ cv: 0.3, hn: 0.9 }) };
  // a regular rhythm with an extra beat each 8 beats: interval j early, j+1 long
  const er = Array.from({ length: 96 }, (_, i) => (i % 8 === 4 ? 480 : i % 8 === 5 ? 1120 : 800 + (i % 2)));
  const et = er.map((_, i) => (i % 8 === 4 ? 'V' : 'N')),
    e1 = er.map(() => 1);
  const raw = cleanFeatures(er, e1, et, 32, ''),
    cl = cleanFeatures(er, e1, et, 32, 'V');
  ok('the clean step makes sinus rhythm with extra beats regular', raw.cv > 0.1 && cl.cv < 0.01 && cl.hn === 0);
  ok('the clean step needs the named type', cleanFeatures(er, e1, et.map((x) => (x === 'V' ? 'U' : x)), 32, 'SV').cv === raw.cv);
  ok('S beats go out with SV and stay with V', cleanFeatures(er, e1, et.map((x) => (x === 'V' ? 'S' : x)), 32, 'SV').cv < 0.01 && cleanFeatures(er, e1, et.map((x) => (x === 'V' ? 'S' : x)), 32, 'V').cv === raw.cv);
  ok('an ectopic beat before the window takes out its first interval', (() => { const t2 = er.map((_, i) => (i === 31 ? 'V' : 'N')); const r2 = er.map((_, i) => (i === 32 ? 1500 : 800)); return cleanFeatures(r2, e1, t2, 32, 'V').cv === 0 && cleanFeatures(r2, e1, t2, 32, '').cv > 0.1; })());
  ok('too few changes give null', cleanFeatures(er, e1, er.map((_, i) => (i % 3 ? 'N' : 'V')), 32, 'V') === null);
  const gw = (v, gap2 = false) => ({ gap: gap2, f: {}, g: { none: v, V: v, SV: v } });
  const a1 = { cv: 1, hn: 1 }, a3 = { cv: 3, hn: 3 };
  ok('the context is the mean of the windows with features', contextOf([gw(a1), gw(null), gw(a3)], 1, 'V', 3).cv === 2 && contextOf([gw(a1), gw(null), gw(a3)], 1, 'V', 1) === null);
  ok('the context stops at a gap', contextOf([gw(a3), gw(null, true), gw(a1)], 2, 'V', 5).cv === 1);
  ok('a window with no feature in its context is not flagged', !decide({ N: 32, S: 0, V: 0, U: 0, ctx: ctxAll(null) }, R0));
  ok('U beats do not stop a flag', decide({ ...irr, N: 10, S: 0, V: 0, U: 22 }, R0) && decide({ ...irr, N: 0, S: 0, V: 0, U: 32 }, R0));
  ok('a high share of V stops a flag, and no limit lets it pass', !decide({ ...irr, N: 12, S: 0, V: 8, U: 12 }, R0) && decide({ ...irr, N: 12, S: 0, V: 8, U: 12 }, { ...R0, e: null }));
  ok('1980 candidates', candidates().length === 1980);
  const nr = [0, 1].map((i) => ({ set: 'x', id: 'n' + i, recordClass: 'L', consistent: true, wins: [
    { cls: 'AF', f: { ...irr, N: 0, S: 0, V: 0, U: 32 } }, { cls: 'nonAF', f: { ...irr, N: 0, S: 0, V: 0, U: 32 } }, { cls: 'AF', f: { ...irr, N: 32, S: 0, V: 0, U: 0 } }] }));
  const nq = nullShareRates(nr, R0);
  ok('the null-share rates read those windows only', nq.se.n === 2 && nq.se.pct === 100 && nq.sp.n === 2 && nq.sp.pct === 0);
  // the judge, on made-up records
  const good = { ...irr, N: 12, S: 0, V: 0, U: 20 },
    calm = { cv: 0.03, hn: 0.3, n: 32, ctx: ctxAll({ cv: 0.03, hn: 0.3 }), N: 32, S: 0, V: 0, U: 0 };
  const mk = (i, a, b) => ({ set: 'ltafdb', id: 'r' + i, recordClass: 'H', consistent: true, wins: [...Array(20).fill({ cls: 'AF', f: a }), ...Array(20).fill({ cls: 'nonAF', f: b })] });
  const rows = Array.from({ length: 84 }, (_, i) => mk(i, good, calm));
  ok('judge: PASS on a clean set', judge(rows, [], 84, R0).status === 'PASS');
  ok('judge: a missed sensitivity is FAIL', judge(rows.map((r, i) => (i < 30 ? mk(i, calm, calm) : r)), [], 84, R0).status === 'FAIL');
  ok('judge: a failed check is UNKNOWN', judge([{ ...rows[0], consistent: false }, ...rows.slice(1)], [], 84, R0).status === 'UNKNOWN');
  ok('judge: a partial set is UNKNOWN', judge(rows.slice(1), [], 83, R0).status === 'UNKNOWN');
  ok('judge: 5 refusals are UNKNOWN, 4 are not', judge(rows.slice(5), Array(5), 84, R0).status === 'UNKNOWN' && judge(rows.slice(4), Array(4), 84, R0).status === 'PASS');
  ok('judge: no data is UNKNOWN', judge([], [], 84, R0).status === 'UNKNOWN');
  ok('judge: no gain misses B4', judge(rows.map((_, i) => mk(i, { ...irr, N: 32, S: 0, V: 0, U: 0 }, calm)), [], 84, R0).gates[3].met === false);
  console.log(`selftest: ${n - bad} of ${n} assertions pass`);
  return bad ? 1 : 0;
}

function main(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === '--selftest' && !rest.length) return selftest();
  const allow = { capture: ['afdb', 'mitdb', 'nsrdb', 'out'], fit: ['in'], score: ['ltafdb', 'smoke', 'json'] }[cmd];
  const o = {};
  for (let i = 0; i < rest.length; i += 2) {
    const k = rest[i].replace(/^--/, '');
    if (!allow || !allow.includes(k) || rest[i + 1] === undefined) throw new Error('unknown or empty argument ' + rest[i]);
    o[k] = rest[i + 1];
  }
  if (cmd === 'capture') {
    if (allow.some((k) => !o[k])) throw new Error('capture needs --afdb, --mitdb, --nsrdb and --out');
    const r = readSets({ afdb: o.afdb, mitdb: o.mitdb, nsrdb: o.nsrdb }, 0, console.log);
    writeFileSync(o.out, JSON.stringify(r));
    console.log(`${r.rows.length} records, ${r.refused.length} refused, ${r.rows.filter((x) => !x.consistent).length} failed checks`);
    return 0;
  }
  if (cmd === 'fit') {
    const d = JSON.parse(readFileSync(o.in, 'utf8'));
    if (d.rows.some((r) => !r.consistent)) throw new Error('a record failed the window check');
    console.log('shipped rule'); report(d.rows, shippedFlag);
    const { best, eligible } = select(d.rows);
    console.log(`eligible candidates: ${eligible} of ${candidates().length}`);
    if (!best) { console.log('NO ELIGIBLE RULE: the unit stops, no blind read'); return 1; }
    console.log('selected rule ' + JSON.stringify(best.rule)); report(d.rows, (f) => decide(f, best.rule)); reportNull(d.rows, best.rule);
    const held = [], picks = {};
    for (const r of d.rows.filter((x) => x.set === 'afdb')) {
      const b = select(d.rows.filter((x) => x !== r)).best;
      const key = b ? JSON.stringify(b.rule) : 'none';
      picks[key] = (picks[key] || 0) + 1;
      held.push(...measure([r], (f) => (b ? decide(f, b.rule) : false)));
    }
    console.log('leave-one-record-out on afdb: sensitivity ' + show(rate(held, 'se')) + ' · specificity ' + show(rate(held, 'sp')));
    console.log('selected in the folds: ' + JSON.stringify(picks));
    const loo = rate(held, 'se').pct;
    console.log('STOP RULE: leave-one-record-out sensitivity ' + f1(loo) + ' %, needs 85 %: ' + (loo >= 85 ? 'the read can run' : 'THE UNIT STOPS'));
    writeFileSync(join(HERE, 'rule-2.json'), JSON.stringify(best.rule) + '\n');
    return loo >= 85 ? 0 : 1;
  }
  if (cmd === 'score') {
    if (!o.ltafdb) throw new Error('score needs --ltafdb');
    const smoke = o.smoke ? Number(o.smoke) : 0;
    if (o.smoke && !(Number.isInteger(smoke) && smoke > 0)) throw new Error('--smoke needs a whole number above 0');
    const ruleText = readFileSync(join(HERE, 'rule-2.json'), 'utf8'), rule = JSON.parse(ruleText);
    const r = readSets({ ltafdb: o.ltafdb }, smoke, console.log);
    console.log(`records found ${r.found.ltafdb}, read ${r.rows.length}, refused ${r.refused.length}`);
    if (smoke) { console.log('smoke run: no rate'); return 0; }
    console.log('rule ' + ruleText.trim() + ' sha256 ' + createHash('sha256').update(ruleText).digest('hex'));
    const arms = {};
    for (const [name, flag] of [['new rule', (f) => decide(f, rule)], ['shipped rule', shippedFlag]]) { console.log(name); arms[name] = report(r.rows, flag); }
    console.log('new rule'); reportNull(r.rows, rule);
    const nullShare = nullShareRates(r.rows, rule);
    const tally = {};
    for (const x of r.rows) for (const w of x.wins) {
      const t = (tally[w.cls] ||= { windows: 0, scored: 0, flagged: 0, nullShare: 0, noFeature: 0, N: 0, S: 0, V: 0, U: 0 });
      t.windows++;
      if (!w.f) continue;
      t.scored++;
      if (decide(w.f, rule)) t.flagged++;
      if (share(w.f, 'V') === null) t.nullShare++;
      if (!w.f.ctx[rule.clean + rule.m]) t.noFeature++;
      for (const k of ['N', 'S', 'V', 'U']) t[k] += w.f[k];
    }
    console.log('windows by class, usable beats by type'); console.table(tally);
    const j = judge(r.rows, r.refused, r.found.ltafdb, rule);
    for (const g of j.gates) console.log(`${g.id}: ${f1(g.value)}, lower limit ${f1(g.lower)}: ${g.met === null ? 'no data' : g.met ? 'met' : 'missed'}`);
    console.log('STATUS ' + j.status + (j.why.length ? ': ' + j.why.join('; ') : ''));
    if (o.json) writeFileSync(o.json, JSON.stringify({ ...j, rule, refused: r.refused, arms, nullShare, tally }));
    return j.status === 'PASS' ? 0 : j.status === 'FAIL' ? 1 : 2;
  }
  throw new Error('commands: --selftest, capture, fit, score');
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error('busit: ' + e.message);
    process.exitCode = 2;
  }
}
