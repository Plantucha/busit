#!/usr/bin/env node
// Copyright 2026 Michal Planicka
// SPDX-License-Identifier: Apache-2.0
/*
 * fa-study.mjs — how often does Busit 0.1.1 answer `possible-af` on people without known fibrillation?
 *
 *   node fa-study.mjs --selftest
 *   node fa-study.mjs --check --aging DIR --fantasia DIR --butqdb DIR      headers and counts, no ECG sample
 *   node fa-study.mjs --run   --aging DIR --fantasia DIR --butqdb DIR      the one read; needs the stamps of PLAN.md
 *
 * The rule, its settings and its record cuts come unchanged from busit/ (tag v0.1.1), through `screen` of run.mjs.
 * This file adds only the reader, the conversion of the sampling rate, the groups and the limits.
 */
import { readFileSync, readdirSync, existsSync, statSync, openSync, readSync, closeSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { parseHea } from './busit/vendor/tools/ecg-physionet-differential.mjs';
import { screen } from './busit/run.mjs';
import { firDecimate, lowpass, FIR } from './convert.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const EXPECT = Object.freeze({ aging: 1121, fantasia: 40, butqdb: 18 });
export const MARGIN = 2; // percent: the upper limit of the primary share must not be above this
const VERDICTS = ['possible-af', 'occasional-irregular', 'no-af', 'insufficient'];

/* ── exact binomial limits (Clopper-Pearson) by bisection on the binomial tail ── */
const LF = [0]; const lf = (n) => { for (let i = LF.length; i <= n; i++) LF.push(LF[i - 1] + Math.log(i)); return LF[n]; };
export function cdf(k, n, p) {
  if (k < 0) return 0; if (k >= n || p <= 0) return 1; if (p >= 1) return 0;
  let s = 0; for (let i = 0; i <= k; i++) s += Math.exp(lf(n) - lf(i) - lf(n - i) + i * Math.log(p) + (n - i) * Math.log(1 - p));
  return Math.min(1, s);
}
const solve = (f) => { let a = 0, b = 1; for (let i = 0; i < 80; i++) { const m = (a + b) / 2; if (f(m)) a = m; else b = m; } return (a + b) / 2; };
export const upper = (k, n, alpha) => (n ? (k >= n ? 1 : solve((p) => cdf(k, n, p) > alpha)) : null);
export const lower = (k, n, alpha) => (n ? (k <= 0 ? 0 : solve((p) => 1 - cdf(k - 1, n, p) < alpha)) : null);
/** The share in percent, its one-sided 95 % upper limit, and the two-sided 95 % interval. */
export function share(k, n) {
  const pc = (v) => (v === null ? null : +(100 * v).toFixed(2));
  return { k, n, pct: n ? pc(k / n) : null, upper95: pc(upper(k, n, 0.05)), interval95: n ? [pc(lower(k, n, 0.025)), pc(upper(k, n, 0.025))] : null };
}

/* ── reading one ECG channel ── */
/** Pure: microvolts in one unit of the gain, for each signal. `uV` and `mV` in any case of letters; no unit is mV (the WFDB default). */
export function gainUnits(text, nsig) {
  const L = String(text).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).slice(1, 1 + nsig);
  return L.map((l) => {
    const f = l.split(/\s+/)[2], m = f === undefined ? [null, undefined] : /^[0-9.eE+-]+(?:\([0-9.+-]+\))?(?:\/(\S+))?$/.exec(f), u = m ? (m[1] ?? 'mV (not stated)') : 'unreadable gain ' + f;
    return { unit: u, uv: /^uv$/i.test(u) ? 1 : /^mv( \(not stated\))?$/i.test(u) ? 1000 : null };
  });
}
/** The channel: lead II by name, else a name with ECG or EKG or a lead name. Null when no name fits. */
export function pickSignal(signals) {
  const at = (re) => signals.findIndex((s) => re.test(s.desc.trim()));
  for (const re of [/^(ecg|ekg)?[ _-]*(lead)?[ _-]*(ii|2)$/i, /^(ecg|ekg)\b|[ _-](ecg|ekg)$/i, /(ecg|ekg)/i, /^(lead[ _-]*)?(i|1|iii|3|mlii)$/i]) { const i = at(re); if (i >= 0) return i; }
  return null;
}
/** Format 16 or 212, one channel, in pieces. Returns microvolts as Float64 with NaN for an absent sample. */
export function readChannel(path, nsig, sig, ch) {
  const size = statSync(path).size, fd = openSync(path, 'r'), bad = { absent: 0, clipped: 0 };
  const uv = (v) => { if (v === (sig.format === '16' ? -32768 : -2048)) { bad.absent++; return NaN; } return ((v - sig.zero) / sig.gain) * sig.uv; };
  try {
    if (sig.format === '16') {
      const n = Math.floor(size / 2 / nsig), out = new Float32Array(n), step = 2 * nsig, per = 65536, buf = Buffer.alloc(per * step);
      for (let i = 0; i < n; i += per) { const m = Math.min(per, n - i), got = readSync(fd, buf, 0, m * step, i * step); if (got !== m * step) throw new Error('short read'); for (let k = 0; k < m; k++) out[i + k] = uv(buf.readInt16LE(k * step + 2 * ch)); }
      return { x: out, bad };
    }
    if (sig.format === '212') {
      const b = readFileSync(path), tot = Math.floor(b.length / 3) * 2, n = Math.floor(tot / nsig), out = new Float32Array(n);
      for (let i = 0; i < n; i++) { const j = i * nsig + ch, o = (j >> 1) * 3; let v = j & 1 ? ((b[o + 1] & 0xf0) << 4) | b[o + 2] : ((b[o + 1] & 0x0f) << 8) | b[o]; if (v > 2047) v -= 4096; out[i] = uv(v); }
      return { x: out, bad };
    }
    throw new Error('signal format ' + sig.format + ' has no reader');
  } finally { closeSync(fd); }
}
/** Pure: the longest stretch without an absent sample, as [start, end). */
export function longestStretch(x) {
  let best = [0, 0], a = 0;
  for (let i = 0; i <= x.length; i++) if (i === x.length || Number.isNaN(x[i])) { if (i - a > best[1] - best[0]) best = [a, i]; a = i + 1; }
  return best;
}
/** Pure: the rate that the rule gets. 1000 Hz becomes 250 Hz. A rate from 125 to 360 stays. Another rate is refused. */
export function prepare(x, fs) {
  if (fs === 1000) return { y: firDecimate(x, 1000, 4), fs: 250 };
  if (fs >= 125 && fs <= 360) return { y: Int16Array.from(x, (v) => Math.max(-32768, Math.min(32767, Math.round(v)))), fs };
  throw new Error('sampling rate ' + fs + ' has no tested conversion');
}
export async function readOne(hea) {
  const text = readFileSync(hea, 'utf8'), head = parseHea(text), ch0 = pickSignal(head.signals);
  if (ch0 === null) throw new Error('no ECG channel by name');
  const unit = gainUnits(text, head.nsig)[ch0];
  if (!unit || unit.uv === null) throw new Error('the gain of the ECG channel has no usable unit: ' + (unit && unit.unit));
  const s = head.signals[ch0], group = head.signals.filter((q) => q.file === s.file), ch = group.indexOf(s);
  if (group.some((q) => q.format !== s.format)) throw new Error('two formats in one signal file');
  const { x, bad } = readChannel(join(dirname(hea), s.file), group.length, { ...s, uv: unit.uv }, ch), [a, b] = longestStretch(x), z = x.subarray(a, b), p = prepare(z, head.fs);
  const r = await screen(p.y, p.fs);
  return { ...r, fs: head.fs, lead: s.desc, absent: bad.absent, keptHours: +(z.length / head.fs / 3600).toFixed(3), fullHours: +(x.length / head.fs / 3600).toFixed(3) };
}

/* ── the sets ── */
const heas = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? heas(join(dir, d.name)) : /\.hea$/.test(d.name) ? [join(dir, d.name)] : [])).sort();
export const belongs = { aging: (b) => /^\d{4}\.hea$/.test(b), fantasia: (b) => /^f[12][oy]\d\d\.hea$/.test(b), butqdb: (b) => /^\d{6}_ECG\.hea$/.test(b) };
export function listSet(set, dir) { const seen = new Map(); for (const p of heas(dir)) { const b = basename(p); if (belongs[set](b) && !seen.has(b)) seen.set(b, p); } return [...seen.values()]; }
/** SHA-256 of one file, in pieces. */
export function fileHash(path) {
  const h = createHash('sha256'), fd = openSync(path, 'r'), buf = Buffer.alloc(1 << 22);
  try { for (let n; (n = readSync(fd, buf, 0, buf.length, null)) > 0; ) h.update(buf.subarray(0, n)); } finally { closeSync(fd); }
  return h.digest('hex');
}
/** One digest over the bytes of each header and each signal file that a header names. An absent file has its own line. */
export function digest(files) {
  const h = createHash('sha256');
  for (const p of files) for (const q of [p, ...new Set(parseHea(readFileSync(p, 'utf8')).signals.map((s) => join(dirname(p), s.file)))]) h.update(basename(q) + '\t' + (existsSync(q) ? fileHash(q) : 'absent') + '\n');
  return h.digest('hex');
}
/** The age group (1 to 15) of each record, from subject-info.csv. A cell that is not 1 to 15 gives null. */
export function ageGroups(csv) {
  const L = csv.split(/\r?\n/).filter((l) => l.trim()), H = L[0].split(/[,;\t]/).map((c) => c.replace(/"/g, '').trim().toLowerCase()), sep = /[,;\t]/;
  const id = H.findIndex((c) => /^(id|record|subject)/.test(c)), ag = H.findIndex((c) => /^age/.test(c)), out = new Map();
  if (id < 0 || ag < 0) throw new Error('subject-info.csv has no id column or no age column');
  for (const l of L.slice(1)) { const c = l.split(sep).map((v) => v.replace(/"/g, '').trim()), v = Number(c[ag]); out.set(String(Number(c[id])).padStart(4, '0'), c[ag] !== '' && Number.isInteger(v) && v >= 1 && v <= 15 ? v : null); }
  return out;
}

/* ── the table ── */
export function table(rows) {
  const c = Object.fromEntries(VERDICTS.map((v) => [v, rows.filter((r) => r.verdict === v).length]));
  const answered = rows.length - c.insufficient;
  return { people: rows.length, counts: c, possible: share(c['possible-af'], rows.length), possibleOfAnswered: share(c['possible-af'], answered), anyFlag: share(c['possible-af'] + c['occasional-irregular'], rows.length) };
}
export function judge(rows, found, moved, threw) {
  /* a record that the tool cannot read counts as an alarm, so an error never helps the rule */
  const t = table(rows), worst = share(t.counts['possible-af'] + threw, rows.length + threw), short = [];
  if (moved) short.push('a file changed during the read');
  if (found !== EXPECT.aging) short.push(found + ' records found, ' + EXPECT.aging + ' expected');
  if (threw > 0.01 * found) short.push(threw + ' records gave an error, above 1 %');
  if (t.counts.insufficient > 0.1 * rows.length) short.push('more than 10 % of the records read insufficient');
  return { status: short.length ? 'UNKNOWN' : worst.upper95 <= MARGIN ? 'PASS' : 'FAIL', why: short, primary: worst, unread: threw };
}
const med = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };

async function selftest() {
  let bad = 0, n = 0; const ok = (t, c, x) => { n++; if (!c) { bad++; console.log('✕ ' + t + ' ' + JSON.stringify(x)); } };
  const near = (a, b, e) => Math.abs(a - b) <= e;
  ok('0 of 1121: upper limit 0.27 %', near(share(0, 1121).upper95, 0.27, 0.01), share(0, 1121));
  ok('0 of 20: upper limit 13.9 %', near(share(0, 20).upper95, 13.91, 0.02), share(0, 20));
  ok('5 of 100: interval 1.64 to 11.28', near(share(5, 100).interval95[0], 1.64, 0.02) && near(share(5, 100).interval95[1], 11.28, 0.02), share(5, 100));
  ok('0 of 0 has no share', share(0, 0).pct === null && share(0, 0).upper95 === null);
  let kmax = 0; while (share(kmax + 1, 1121).upper95 <= MARGIN) kmax++; console.log('largest count that passes at 1121 people: ' + kmax);
  const sg = (...d) => d.map((desc) => ({ desc }));
  ok('lead II wins', pickSignal(sg('BP', 'I', 'II')) === 2); ok('ECG by name', pickSignal(sg('RESP', 'ECG')) === 1); ok('NIBP is not an ECG', pickSignal(sg('NIBP', 'RESP')) === null);
  const st = longestStretch(Float64Array.from([1, NaN, 1, 1, 1, NaN, 1, 1])); ok('longest stretch', st[0] === 2 && st[1] === 5, st);
  const fs = 1000, gain = (f) => { const x = Float64Array.from({ length: 8000 }, (_, i) => 1000 * Math.sin((2 * Math.PI * f * i) / fs)), y = firDecimate(x, fs, 4).subarray(200, 1800); return Math.sqrt((2 * y.reduce((a, v) => a + v * v, 0)) / y.length) / 1000; };
  ok('the filter keeps 20 Hz', near(gain(20), 1, 0.01), gain(20)); ok('the filter keeps 60 Hz', gain(60) > 0.97, gain(60)); ok('the filter stops 210 Hz', gain(210) < 0.01, gain(210));
  ok('unit gain at 0 Hz', near(lowpass(1000, FIR.fc, FIR.half).reduce((a, b) => a + b, 0), 1, 1e-9));
  let t = 0; try { prepare(new Float32Array(10), 500); } catch { t = 1; } ok('an untested rate is refused', t === 1);
  const a = ageGroups('ID,Age_group,Sex\n1,3,0\n"0002",NaN,1\n3,15,1\n4,,1'); ok('age groups, with an absent age as null', a.get('0001') === 3 && a.get('0002') === null && a.get('0003') === 15 && a.get('0004') === null, [...a]);
  // a WFDB round trip with an absent sample, at 1000 Hz and in two channels
  const dir = mkdtempSync(join(tmpdir(), 'fa-')), r = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const write = (name, rr, g = '2000(40)/mV') => {
    const tot = Math.round((rr.reduce((x, y) => x + y, 0) + 2) * fs), x = new Float64Array(tot); let c = 1;
    for (const d of rr) { for (const [o, am, w] of [[-0.028, -110, 0.009], [0, 1050, 0.0105], [0.028, -230, 0.0095], [0.27, 230, 0.045]]) for (let i = Math.max(0, Math.ceil((c + o - 5 * w) * fs)); i < Math.min(tot, (c + o + 5 * w) * fs); i++) x[i] += am * Math.exp(-0.5 * ((i / fs - c - o) / w) ** 2); c += d; }
    const b = Buffer.alloc(4 * tot); for (let i = 0; i < tot; i++) { b.writeInt16LE(77, 4 * i); b.writeInt16LE(i === 5 ? -32768 : Math.round(2 * (x[i] + 10 * (r() - 0.5))) + 40, 4 * i + 2); }
    writeFileSync(join(dir, name + '.dat'), b); writeFileSync(join(dir, name + '.hea'), `${name} 2 1000 ${tot}\n${name}.dat 16 100/mmHg 16 0 0 0 0 NIBP\n${name}.dat 16 ${g} 16 0 0 0 0 ECG\n`); return join(dir, name + '.hea');
  };
  try {
    const even = await readOne(write('0001', Array.from({ length: 400 }, () => 0.9 + 0.02 * r()))), wild = await readOne(write('0002', Array.from({ length: 400 }, () => 0.5 + 0.5 * r())));
    ok('even beats read no-af', even.verdict === 'no-af' && even.absent === 1 && even.beats >= 395, even); ok('random beats read possible-af', wild.verdict === 'possible-af', wild);
    const beats = Array.from({ length: 120 }, () => 0.9 + 0.02 * r()), uvOf = (g) => { const h = write('0009', beats, g), q = parseHea(readFileSync(h, 'utf8')), x = readChannel(h.replace('.hea', '.dat'), 2, { ...q.signals[1], uv: gainUnits(readFileSync(h, 'utf8'), 2)[1].uv }, 1).x; let m = -Infinity; for (const v of x) if (v > m) m = v; return m; };
    ok('the peak is near 1 mV with a gain per mV', near(uvOf('2000(40)/mV'), 1050, 60), uvOf('2000(40)/mV')); ok('the same file with a gain per uV gives the same microvolts', near(uvOf('2(40)/uV'), 1050, 60) && near(uvOf('2(40)/UV'), 1050, 60), uvOf('2(40)/uV')); ok('a gain with no unit is per mV', near(uvOf('2000(40)'), 1050, 60));
    const inUv = await readOne(write('0009', beats, '2(40)/uV')); ok('a record in microvolts reads no-af', inUv.verdict === 'no-af' && inUv.beats >= 115, inUv);
    let why = ''; try { await readOne(write('0009', beats, '2(40)/mmHg')); } catch (e) { why = e.message; } ok('another unit is refused', /no usable unit: mmHg/.test(why), why);
    for (const f of ['0009.hea', '0009.dat']) rmSync(join(dir, f));
    ok('the set lists both records', listSet('aging', dir).length === 2);
    const dz = digest(listSet('aging', dir)), dat = readFileSync(join(dir, '0002.dat')), size = dat.length; dat[1000] ^= 1; writeFileSync(join(dir, '0002.dat'), dat);
    const d0 = digest(listSet('aging', dir)); ok('one changed bit in a signal file of the same size changes the digest', d0 !== dz && statSync(join(dir, '0002.dat')).size === size && digest(listSet('aging', dir)) === d0);
    writeFileSync(join(dir, '0002.hea'), readFileSync(join(dir, '0002.hea'), 'utf8') + '# x\n'); ok('a changed header changes the digest', digest(listSet('aging', dir)) !== d0);
  } finally { rmSync(dir, { recursive: true }); }
  const mk = (p, i, m) => [...Array(p).fill('possible-af'), ...Array(i).fill('insufficient'), ...Array(m).fill('no-af')].map((verdict) => ({ verdict }));
  ok('insufficient stays in the denominator', table(mk(10, 10, 80)).possible.pct === 10 && table(mk(10, 10, 80)).possibleOfAnswered.pct === 11.11);
  ok('a pass', judge(mk(5, 5, 1111), 1121, false, 0).status === 'PASS'); ok('a fail', judge(mk(60, 0, 1061), 1121, false, 0).status === 'FAIL');
  ok('a partial set is UNKNOWN', judge(mk(0, 0, 900), 900, false, 0).status === 'UNKNOWN'); ok('12 errors are UNKNOWN', judge(mk(0, 0, 1109), 1121, false, 12).status === 'UNKNOWN'); const e5 = judge(mk(10, 0, 1106), 1121, false, 5); ok('an unread record counts as an alarm', e5.status === 'FAIL' && e5.primary.k === 15 && e5.primary.n === 1121, e5); ok('many insufficient records are UNKNOWN', judge(mk(0, 200, 921), 1121, false, 0).status === 'UNKNOWN');
  console.log(n - bad + ' of ' + n + ' self-tests pass'); return bad ? 1 : 0;
}

async function main(argv) {
  const o = {}; for (let i = 0; i < argv.length; i++) { if (['--aging', '--fantasia', '--butqdb'].includes(argv[i]) && argv[i + 1]) o[argv[i].slice(2)] = argv[++i]; else if (['--selftest', '--check', '--run'].includes(argv[i]) && !o.mode) o.mode = argv[i].slice(2); else throw new Error('unknown argument ' + argv[i]); }
  if (o.mode === 'selftest') return selftest();
  if (!o.mode || !o.aging || !o.fantasia || !o.butqdb) throw new Error('give --check or --run, and the three folders');
  if (o.mode === 'run') for (const f of ['PLAN.md', 'PLAN.note-1.md'].flatMap((t) => [t, t + '.digicert.tsr', t + '.sectigo.tsr'])) if (!existsSync(join(HERE, f))) throw new Error(f + ' is absent, so there is no read');
  const lists = Object.fromEntries(Object.keys(EXPECT).map((s) => [s, listSet(s, o[s])]));
  const csvPath = ['subject-info.csv', 'subject_info.csv'].map((f) => join(o.aging, f)).find(existsSync); if (!csvPath) throw new Error('no subject-info.csv');
  const ages = ageGroups(readFileSync(csvPath, 'utf8'));
  if (o.mode === 'check') {
    for (const s in lists) { const forms = {}; for (const p of lists[s]) { let k; try { const text = readFileSync(p, 'utf8'), h = parseHea(text), c = pickSignal(h.signals), u = c === null ? null : gainUnits(text, h.nsig)[c]; k = h.fs + ' Hz, ' + h.nsig + ' signals, ECG: ' + (c === null ? 'NONE in ' + h.signals.map((q) => q.desc).join('/') : h.signals[c].desc + ', format ' + h.signals[c].format + ', gain per ' + u.unit + (u.uv === null ? ' REFUSED' : '')) + (existsSync(join(dirname(p), h.signals[0].file)) ? '' : ', NO SIGNAL FILE'); } catch (e) { k = 'unread: ' + e.message; } forms[k] = (forms[k] || 0) + 1; /* absence-ok: a tally key with no entry has counted nothing */ } console.log(s + ': ' + lists[s].length + ' of ' + EXPECT[s] + ' records', forms); }
    console.log('age known for ' + lists.aging.filter((p) => ages.get(basename(p, '.hea')) != null).length); return 0;
  }
  const out = { sets: {} }; let primary = [], threw = 0, moved = false;
  for (const s in lists) {
    const d0 = digest(lists[s]), rows = [], errors = [];
    for (const [i, p] of lists[s].entries()) { const id = basename(p, '.hea'), t = Date.now(); try { rows.push({ id, ...(await readOne(p)) }); } catch (e) { errors.push(e.message); } console.error(s + ' ' + (i + 1) + ' of ' + lists[s].length + ': ' + ((Date.now() - t) / 1000).toFixed(1) + ' s'); }
    const changed = digest(lists[s]) !== d0, r = { found: lists[s].length, expected: EXPECT[s], errors, changed, digest: d0, all: table(rows), leads: [...new Set(rows.map((q) => q.fs + ' Hz ' + q.lead))], recordsWithAbsentSamples: rows.filter((q) => q.absent).length, medianScoredWindows: med(rows.filter((q) => q.scored).map((q) => q.scored)) };
    if (s === 'aging') {
      const g = (q) => ages.get(q.id) ?? null; primary = rows; threw = errors.length; moved = changed;
      r.under60 = table(rows.filter((q) => g(q) !== null && g(q) < 10)); r.from60 = table(rows.filter((q) => g(q) !== null && g(q) >= 10)); r.ageAbsent = table(rows.filter((q) => g(q) === null));
      r.byGroup = Object.fromEntries(Array.from({ length: 15 }, (_, i) => [i + 1, table(rows.filter((q) => g(q) === i + 1))]).map(([k, v]) => [k, { people: v.people, ...v.counts }]));
      const few = rows.filter((q) => q.scored && q.scored < 20); r.underTwentyWindows = { people: few.length, possible: few.filter((q) => q.verdict === 'possible-af').length };
      r.whyInsufficient = {}; for (const q of rows.filter((z) => z.verdict === 'insufficient')) r.whyInsufficient[q.why] = (r.whyInsufficient[q.why] || 0) + 1; // absence-ok: a tally key with no entry has counted nothing
    }
    if (s === 'fantasia') { r.young = table(rows.filter((q) => /^f\dy/.test(q.id))); r.elderly = table(rows.filter((q) => /^f\do/.test(q.id))); }
    if (s === 'butqdb') { r.people = new Set(rows.map((q) => q.id.slice(0, 3))).size; r.flaggedPct = rows.map((q) => q.flaggedPct).sort((a, b) => a - b); r.hours = +rows.reduce((a, q) => a + q.keptHours, 0).toFixed(1); for (const k of ['possible', 'possibleOfAnswered', 'anyFlag']) { delete r.all[k].upper95; delete r.all[k].interval95; } /* one person has up to three records, so no limit */ }
    out.sets[s] = r;
  }
  out.answer = judge(primary, lists.aging.length, moved, threw); console.log(JSON.stringify(out, null, 1));
  return out.answer.status === 'PASS' ? 0 : 1;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) { try { process.exitCode = await main(process.argv.slice(2)); } catch (e) { console.error('fa-study.mjs: ' + e.message); process.exitCode = 2; } }
