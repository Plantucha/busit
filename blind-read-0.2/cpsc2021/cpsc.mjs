// Copyright 2026 Michal Planicka
// SPDX-License-Identifier: Apache-2.0
/*
 * cpsc.mjs — the reader of CPSC2021 for one read of tenhz-af (PLAN.md), and its form check.
 *
 *   node cpsc.mjs --selftest        made-up files in the public form only
 *   node cpsc.mjs --freeze          writes FREEZE.json, before the stamps
 *   node cpsc.mjs --form --dir DIR  the form check: counts of files and the sets of names and codes
 *   node cpsc.mjs --read --dir DIR  the read, one time, by Kestrel
 *
 * With one file that is not the frozen one, the tool reads nothing. It writes no file and names no patient.
 */
import { readFileSync, readdirSync, existsSync, statSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { gainUnits, readChannel, longestStretch } from './wfdb.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const PATHS = { busit: '/srv/data/busit-public', tenhz: '/srv/data/tenhz-af' };
export const LOCAL = ['cpsc.mjs', 'wfdb.mjs', 'tenhz/row.py', 'tenhz/shim/joblib.py', 'tenhz/shim/numba.py', 'tenhz/shim/sklearn/__init__.py', 'tenhz/shim/sklearn/linear_model.py', 'tenhz/shim/sklearn/metrics.py'];
/** The public numbers of the set, and the fixed choices of the plan. */
export const PUBLIC = { records: 1436, patients: 105, fs: 200, codes: ['(AFIB', '(AFL', '(N'], classes: ['non atrial fibrillation', 'paroxysmal atrial fibrillation', 'persistent atrial fibrillation'] };
export const RULE = { personCut: 0.3, windowBeats: 64, minRoom: 10, sensFloor: 0.8, alarmCeil: 0.15, noWindowPct: 10, refusedPct: 1, minAf: 30, minNon: 40, resamples: 10000, quantile: 0.025, seed: 20261220 };
const NAME = /^data_(\d+)_(\d+)\.hea$/;

const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
const tracked = (dir) => execFileSync('git', ['-C', dir, 'ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean).sort();
export function makeFreeze() {
  const set = (dir, list) => Object.fromEntries(list.map((f) => [f, sha(join(dir, f))]));
  return { local: set(HERE, LOCAL), tenhz: set(PATHS.tenhz, tracked(PATHS.tenhz)), busit: set(PATHS.busit, tracked(PATHS.busit)) };
}
export function freezeFault(fz) {
  const now = makeFreeze();
  for (const k of ['local', 'tenhz', 'busit']) for (const f of new Set([...Object.keys(now[k]), ...Object.keys(fz[k] ?? {})])) if (!fz[k] || fz[k][f] !== now[k][f]) return k + ': ' + f + ' is not the frozen file';
  return null;
}

/* ── the set ─────────────────────────────────────────────────────────────────────────────────── */
/** Each recording below DIR, in the order of its patient and its number: { id, patient, dir }. */
export function listRecords(root) {
  const out = [],
    other = new Set();
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else {
        const m = NAME.exec(e.name);
        if (m) out.push({ id: e.name.slice(0, -4), patient: +m[1], n: +m[2], dir: d });
        else if (/\.(hea|dat|atr)$/.test(e.name) && !/^data_\d+_\d+\.(dat|atr)$/.test(e.name)) other.add(e.name.replace(/\d+/g, '0'));
      }
    }
  };
  walk(root);
  return { records: out.sort((a, b) => a.patient - b.patient || a.n - b.n || (a.dir < b.dir ? -1 : 1)), otherNames: [...other].sort() };
}
export function digest(records) {
  const h = createHash('sha256');
  for (const r of records) for (const e of ['.hea', '.dat', '.atr']) h.update(r.id + e + '\t' + (existsSync(join(r.dir, r.id + e)) ? sha(join(r.dir, r.id + e)) : 'absent') + '\n');
  return h.digest('hex');
}
/** The rhythm over [0, n). A stretch before the first mark has no fibrillation, as in the public readers. */
export function rhythmOf(anns, n) {
  const marks = anns.filter((a) => a.code === 28 && a.aux && a.aux[0] === '(').map((a) => ({ sample: a.sample, label: a.aux.trim() })),
    segs = [];
  let from = 0,
    label = '(N';
  for (const m of [...marks, { sample: n, label: null }]) {
    const to = Math.min(n, Math.max(from, m.sample));
    if (to > from) segs.push({ from, to, label });
    from = to;
    label = m.label;
  }
  return { marks, segs };
}
const unitOf = (u) => (/^[uµμ]v$/i.test(u.unit) ? 1 : u.uv);
/** One recording, with all that the form check and the read need. `why` holds the reason for a refusal. */
export function readRecord(lib, r) {
  const o = { id: r.id, patient: r.patient, why: null };
  const no = (why) => ((o.why ??= why), o);
  const hea = readFileSync(join(r.dir, r.id + '.hea'), 'utf8'),
    head = lib.parseHea(hea);
  o.comments = hea.split(/\r?\n/).filter((l) => l.trim().startsWith('#')).map((l) => l.replace(/^\s*#+\s*/, '').trim()).filter(Boolean);
  o.cls = o.comments.map((c) => c.toLowerCase()).find((c) => PUBLIC.classes.includes(c)) ?? null;
  Object.assign(o, { fs: head.fs, nsig: head.nsig, nsamp: head.nsamp, leads: head.signals.map((s) => s.desc), formats: head.signals.map((s) => s.format) });
  const units = gainUnits(hea, head.nsig);
  o.units = units.map((u) => u.unit);
  if (!existsSync(join(r.dir, r.id + '.atr'))) return no('no annotation file');
  const anns = lib.readAnn(readFileSync(join(r.dir, r.id + '.atr'))),
    { marks, segs } = rhythmOf(anns, head.nsamp),
    isAf = (s) => s.label === '(AFIB';
  o.codes = [...new Set(marks.map((m) => m.label))];
  o.beatCodes = [...new Set(anns.filter((a) => lib.BEAT_CODES.has(a.code)).map((a) => a.code))];
  o.otherCodes = [...new Set(anns.filter((a) => !lib.BEAT_CODES.has(a.code) && a.code !== 28).map((a) => a.code))];
  const beats = anns.filter((a) => lib.BEAT_CODES.has(a.code)).map((a) => a.sample);
  o.beats = beats.length;
  o.af = segs.some(isAf);
  o.afl = segs.some((s) => s.label === '(AFL');
  o.room = segs.filter(isAf).reduce((t, s) => t + Math.floor(beats.filter((b) => b >= s.from && b < s.to).length / RULE.windowBeats), 0);
  o.sec = { all: head.nsamp / head.fs, af: segs.filter(isAf).reduce((t, s) => t + (s.to - s.from) / head.fs, 0) };
  o.late = anns.some((a) => a.sample > head.nsamp);
  o.disordered = anns.some((a, i) => i > 0 && a.sample < anns[i - 1].sample);
  const at = o.leads.map((l) => l.trim().replace(/^(ecg|lead)[ _-]*/i, '').toUpperCase()),
    c = at.indexOf('II');
  if (c < 0) return no('no lead II');
  if (at.indexOf('II', c + 1) >= 0) return no('two leads II');
  if (head.fs !== PUBLIC.fs) return no('the sampling rate is not 200 Hz');
  const uv = unitOf(units[c]),
    s = head.signals[c],
    group = head.signals.filter((q) => q.file === s.file);
  if (!uv) return no('the gain has no usable unit');
  if (group.some((q) => q.format !== s.format)) return no('two formats in one signal file');
  if (s.file !== r.id + '.dat') return no('the signal file has another name');
  if (!existsSync(join(r.dir, s.file))) return no('no signal file');
  const { x, bad } = readChannel(join(r.dir, s.file), group.length, { ...s, uv }, group.indexOf(s)),
    [a, b] = longestStretch(x);
  if (x.length !== head.nsamp) return no('the signal file has another length');
  if (b === a) return no('no unbroken stretch');
  const y = new Int16Array(b - a);
  o.clipped = 0;
  for (let i = a; i < b; i++) {
    const v = Math.round(x[i]);
    if (v > 32767 || v < -32768) o.clipped++;
    y[i - a] = Math.max(-32768, Math.min(32767, v));
  }
  o.absent = bad.absent;
  return Object.assign(o, { x: y, segs: segs.map((g) => ({ from: Math.max(a, g.from) - a, to: Math.min(b, g.to) - a, label: g.label })).filter((g) => g.to > g.from) });
}
const reasonOf = (e) => 'error: ' + (e.code || (/^signal format/.test(e.message) ? e.message : 'in the reader'));
const safeRead = (lib, r) => {
  try {
    return readRecord(lib, r);
  } catch (e) {
    return { id: r.id, patient: r.patient, why: reasonOf(e) };
  }
};

/* ── the form check ──────────────────────────────────────────────────────────────────────────── */
export function form(lib, root, log = () => {}) {
  const { records, otherNames } = listRecords(root),
    sets = { rates: new Set(), channels: new Set(), leads: new Set(), formats: new Set(), units: new Set(), rhythmCodes: new Set(), beatCodes: new Set(), otherCodes: new Set(), comments: new Set() },
    n = { 'no annotation file': 0 },
    sec = [],
    per = new Map(),
    fault = {};
  const hit = (k) => (fault[k] = (fault[k] ?? 0) + 1); // absence-ok: a tally starts at zero
  for (const r of records) {
    const o = safeRead(lib, r);
    per.set(r.patient, (per.get(r.patient) ?? 0) + 1); // absence-ok: a tally starts at zero
    if (o.why) hit('the reader refuses: ' + o.why);
    if (o.fs === undefined) {
      log(sec.length);
      continue;
    }
    sec.push(o.nsamp / o.fs);
    sets.rates.add(o.fs);
    sets.channels.add(o.nsig);
    for (const [k, v] of [['leads', o.leads], ['formats', o.formats], ['units', o.units], ['rhythmCodes', o.codes ?? []], ['beatCodes', o.beatCodes ?? []], ['otherCodes', o.otherCodes ?? []], ['comments', o.comments.map((c) => (PUBLIC.classes.includes(c.toLowerCase()) ? c : 'another text'))]]) for (const z of v) sets[k].add(z);
    if (o.codes?.some((c) => !PUBLIC.codes.includes(c))) hit('a rhythm code that the plan does not know');
    if (!o.cls) hit('no known class in the header');
    else if (o.codes && (o.cls === PUBLIC.classes[0]) === (o.af || o.afl)) hit('the class of the header and the rhythm marks do not agree');
    if (o.beats === 0) hit('no beat mark');
    if (o.late) hit('a mark after the end of the signal');
    if (o.disordered) hit('marks out of order');
    if (o.clipped) hit('a sample beyond 32 mV');
    log(sec.length);
  }
  if (records.length !== PUBLIC.records) fault['the number of recordings is not ' + PUBLIC.records] = records.length;
  if (per.size !== PUBLIC.patients) fault['the number of patients is not ' + PUBLIC.patients] = per.size;
  if (new Set(records.map((r) => r.id)).size !== records.length) fault['one name two times'] = records.length - new Set(records.map((r) => r.id)).size;
  if (otherNames.length) fault['signal files with another name'] = otherNames.length;
  sec.sort((a, b) => a - b);
  const med = (v) => v[Math.floor(v.length / 2)] ?? null;
  return {
    form: Object.keys(fault).length ? 'FAULT' : 'OK',
    faults: fault,
    recordings: records.length,
    patients: per.size,
    otherNames,
    recordingsPerPatientMedian: med([...per.values()].sort((a, b) => a - b)),
    seconds: { shortest: sec[0] ?? null, median: med(sec), longest: sec.at(-1) ?? null, hours: sec.reduce((a, b) => a + b, 0) / 3600, under60s: sec.filter((s) => s < 60).length },
    ...Object.fromEntries(Object.entries(sets).map(([k, v]) => [k, [...v].sort()]))
  };
}

/* ── the read ────────────────────────────────────────────────────────────────────────────────── */
const lchoose = (n, k) => {
  let s = 0;
  for (let i = 0; i < k; i++) s += Math.log((n - i) / (i + 1));
  return s;
};
const cdf = (k, n, p) => {
  let s = 0;
  for (let i = 0; i <= k; i++) s += Math.exp(lchoose(n, i) + i * Math.log(p) + (n - i) * Math.log1p(-p));
  return s;
};
/** The exact upper one-sided 95 % limit. */
export function upper(k, n) {
  if (!n || k >= n) return 1;
  let lo = k / n || 1e-12,
    hi = 1 - 1e-12;
  for (let i = 0; i < 200; i++) {
    const m = (lo + hi) / 2;
    if (cdf(k, n, m) > 0.05) lo = m;
    else hi = m;
  }
  return hi;
}
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
/** The lower limit of the mean over patients: the 2.5 % quantile of 10000 resamples of the patients. */
export function lowerMean(v, o = RULE) {
  if (!v.length) return null;
  let a = o.seed >>> 0;
  const rnd = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const m = [];
  for (let b = 0; b < o.resamples; b++) {
    let s = 0;
    for (let i = 0; i < v.length; i++) s += v[Math.floor(rnd() * v.length)];
    m.push(s / v.length);
  }
  return m.sort((x, y) => x - y)[Math.floor(o.quantile * o.resamples)];
}

/** One recording of the tool: the windows with their class, or { why }. */
export function runTool(lib, rec) {
  const r = spawnSync('python3', ['-B', join(HERE, 'tenhz/row.py'), '--tool', PATHS.tenhz, '--fs', String(rec.fs)], { input: Buffer.from(rec.x.buffer, rec.x.byteOffset, rec.x.byteLength), maxBuffer: 1 << 28 });
  if (r.status !== 0) return { why: 'the tool gives no answer' };
  const o = JSON.parse(r.stdout);
  return { wins: o.af.map((v, i) => ({ af: v === 1, dur: o.t1[i] - o.t0[i], cls: lib.classifySpan(rec.segs, Math.round(o.t0[i] * rec.fs), Math.min(rec.x.length, Math.round(o.t1[i] * rec.fs))) })) };
}
/** All rows of one patient in one row. */
export function patientRow(recs) {
  const w = recs.flatMap((r) => r.wins ?? []),
    n = (c, f = () => true) => w.filter((z) => z.cls === c && f(z)).length,
    dur = w.reduce((t, z) => t + z.dur, 0),
    known = recs.some((r) => r.af !== undefined);
  return {
    recordings: recs.length,
    refused: recs.some((r) => r.why),
    known,
    af: recs.some((r) => r.af),
    afl: recs.some((r) => r.afl),
    persistentOnly: recs.every((r) => r.cls === PUBLIC.classes[2]),
    room: recs.reduce((t, r) => t + (r.room ?? 0), 0), // absence-ok: a refused recording makes the whole patient the worst case
    afSec: recs.reduce((t, r) => t + (r.sec?.af ?? 0), 0), // absence-ok: the same
    sec: recs.reduce((t, r) => t + (r.sec?.all ?? 0), 0), // absence-ok: the same
    windows: w.length,
    AF: [n('AF', (z) => z.af), n('AF')],
    AFL: [n('AFL', (z) => z.af), n('AFL')],
    nonAF: [n('nonAF', (z) => z.af), n('nonAF')],
    mixed: n('mixed') + n('unknown'),
    burden: dur > 0 ? w.filter((z) => z.af).reduce((t, z) => t + z.dur, 0) / dur : null
  };
}
/** The gates of the plan over the patient rows. */
export function judge(P, { recordings, refused, changed }) {
  const share = (p, k) => (p.refused ? 0 : p[k][1] ? p[k][0] / p[k][1] : 0); // absence-ok: the labels give room for 10 windows, so no window is a miss
  const A = P.filter((p) => (p.af && (p.room >= RULE.minRoom || p.refused)) || !p.known),
    N = P.filter((p) => (!p.af && !p.afl) || !p.known),
    v = A.map((p) => share(p, 'AF')),
    alarm = (p) => p.refused || (p.burden !== null && p.burden >= RULE.personCut),
    k = N.filter(alarm).length,
    none = P.filter((p) => !p.windows).length,
    lo = lowerMean(v),
    up = upper(k, N.length),
    sum = (l, key) => [l.reduce((t, p) => t + p[key][0], 0), l.reduce((t, p) => t + p[key][1], 0)];
  const gates = {
    C1: { patients: A.length, mean: v.length ? 100 * mean(v) : null, lower: lo === null ? null : 100 * lo, pass: lo !== null && lo >= RULE.sensFloor },
    C2: { patients: N.length, alarms: k, upper95: 100 * up, pass: up <= RULE.alarmCeil },
    C3: { patients: P.length, noWindow: none, pass: 100 * none <= RULE.noWindowPct * P.length }
  };
  const why = changed ? 'a file changed during the read' : 100 * refused > RULE.refusedPct * recordings ? 'more than 1 % of the recordings refused' : A.length < RULE.minAf ? 'fewer than 30 patients for C1' : N.length < RULE.minNon ? 'fewer than 40 patients for C2' : null;
  const s = [...v].sort((a, b) => a - b),
    F = P.filter((p) => p.af),
    big = F.filter((p) => p.sec > 0 && p.afSec / p.sec >= RULE.personCut),
    sub = (l) => ({ patients: l.length, mean: l.length >= 5 ? 100 * mean(l.map((p) => share(p, 'AF'))) : null }),
    both = P.filter((p) => p.room >= RULE.minRoom || p.AFL[1] >= RULE.minRoom).map((p) => ({ x: [p.AF[0] + p.AFL[0], p.AF[1] + p.AFL[1]], refused: p.refused }));
  return {
    status: why ? 'UNKNOWN' : Object.values(gates).every((g) => g.pass) ? 'PASS' : 'FAIL',
    ...(why ? { why } : {}),
    gates,
    noGate: {
      patients: { all: P.length, fibrillation: F.length, flutter: P.filter((p) => p.afl).length, refused: P.filter((p) => p.refused).length, tooLittleFibrillationForC1: F.filter((p) => !A.includes(p)).length },
      shareMedian: s.length ? 100 * s[Math.floor(s.length / 2)] : null,
      patientsUnderHalf: s.filter((z) => z < 0.5).length,
      persistentInAllRecordings: sub(A.filter((p) => p.persistentOnly)),
      otherPatientsOfC1: sub(A.filter((p) => !p.persistentOnly)),
      patientsWith30PctFibrillation: { patients: big.length, alarms: big.filter((p) => p.burden !== null && p.burden >= RULE.personCut).length },
      windows: { fibrillation: sum(P, 'AF'), flutter: sum(P, 'AFL'), otherRhythmInPatientsWithout: sum(N, 'nonAF'), otherRhythmInPatientsWith: sum(F, 'nonAF'), mixed: P.reduce((t, p) => t + p.mixed, 0), roomInTheLabels: P.reduce((t, p) => t + p.room, 0) },
      flutterAsFibrillation: { patients: both.length, mean: both.length ? 100 * mean(both.map((b) => share(b, 'x'))) : null }
    }
  };
}
export function read(lib, root, log = () => {}) {
  const { records } = listRecords(root),
    before = digest(records),
    by = new Map(),
    reasons = {};
  let refused = 0,
    i = 0;
  for (const r of records) {
    const o = safeRead(lib, r);
    if (!o.why) {
      const t = runTool(lib, o);
      if (t.why) o.why = t.why;
      else o.wins = t.wins;
    }
    delete o.x;
    if (o.why) {
      refused++;
      reasons[o.why] = (reasons[o.why] ?? 0) + 1; // absence-ok: a tally starts at zero
    }
    by.set(r.patient, [...(by.get(r.patient) ?? []), o]);
    log(++i);
  }
  const after = digest(records),
    P = [...by.values()].map(patientRow);
  return { ...judge(P, { recordings: records.length, refused, changed: before !== after }), recordings: records.length, refused, reasons, digestBefore: before, digestAfter: after };
}

const load = async () => {
  const at = (f) => import(pathToFileURL(join(PATHS.busit, 'vendor/tools', f)).href),
    d = await at('ecg-physionet-differential.mjs'),
    s = await at('af-screen-rhythm-study.mjs');
  return { parseHea: d.parseHea, BEAT_CODES: d.BEAT_CODES, readAnn: s.readAnn, classifySpan: s.classifySpan };
};

/* ── the self-test ───────────────────────────────────────────────────────────────────────────── */
function atrOf(list) {
  const out = [];
  let t = 0;
  for (const a of list) {
    let d = a.sample - t;
    t = a.sample;
    if (d > 1023) {
      out.push(59 << 10, (d >> 16) & 0xffff, d & 0xffff);
      d = 0;
    }
    out.push((a.code << 10) | d);
    if (a.aux) {
      const b = Buffer.from(a.aux + '\0', 'latin1'),
        p = Buffer.concat([b, Buffer.alloc(b.length % 2)]);
      out.push((63 << 10) | b.length);
      for (let i = 0; i < p.length; i += 2) out.push(p.readUInt16LE(i));
    }
  }
  out.push(0);
  const b = Buffer.alloc(out.length * 2);
  out.forEach((w, i) => b.writeUInt16LE(w & 0xffff, i * 2));
  return b;
}
async function selftest() {
  let fail = 0;
  const ok = (name, cond, detail) => {
    if (!cond) fail++;
    console.log((cond ? '  ✓ ' : '  ✗ ') + name + (detail === undefined ? '' : '  — ' + detail));
  };
  const lib = await load(),
    T = mkdtempSync(join(tmpdir(), 'tenhz-c-'));
  let s = 11;
  const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const CLS = { N: PUBLIC.classes[0], P: PUBLIC.classes[1], F: PUBLIC.classes[2] };
  /* parts: [[label, beats, rr()], …]. The form is the public one: two leads, 200 Hz, beat marks and rhythm marks. */
  const put = (id, cls, parts, o = {}) => {
    const dir = join(T, +id.split('_')[1] < 54 ? 'Training_set_I' : 'Training_set_II');
    mkdirSync(dir, { recursive: true });
    const beats = [],
      ann = [];
    let t = 1;
    for (const [lab, n, rr] of parts) {
      if (lab) ann.push({ sample: Math.round((t - 0.15) * 200), code: 28, aux: '(' + lab });
      for (let i = 0; i < n; i++) {
        beats.push(t);
        ann.push({ sample: Math.round(t * 200), code: 1 });
        t += rr() / 1000;
      }
    }
    const n = Math.round((t + 1) * 200),
      y = new Float64Array(n);
    for (const b of beats) for (let i = -12; i <= 12; i++) if (Math.round(b * 200) + i < n) y[Math.round(b * 200) + i] += Math.exp(-0.5 * (i / 2.4) ** 2);
    if (o.end !== false && cls !== 'N') ann.push({ sample: n - 1, code: 28, aux: '(N' });
    const B = Buffer.alloc(n * 4);
    for (let i = 0; i < n; i++) {
      const v = y[i] + (rnd() - 0.5) * 0.02;
      B.writeInt16LE(Math.round(v * 400), i * 4); // lead I is smaller
      B.writeInt16LE(i === o.hole ? -32768 : Math.round(v * 1000), i * 4 + 2);
    }
    writeFileSync(join(dir, id + '.dat'), B);
    writeFileSync(join(dir, id + '.atr'), atrOf(ann));
    writeFileSync(join(dir, id + '.hea'), `${id} 2 ${o.fs ?? 200} ${n}\n${id}.dat 16 1000.0(0)/mV 16 0 0 0 0 I\n${id}.dat 16 1000.0(0)/mV 16 0 0 0 0 ${o.lead ?? 'II'}\n#${CLS[cls]}\n`);
    return dir;
  };
  const calm = () => 820 + rnd() * 20,
    wild = () => 480 + rnd() * 640;
  try {
    put('data_0_1', 'N', [[null, 300, calm]]);
    put('data_0_2', 'N', [[null, 300, calm]], { hole: 100 });
    put('data_1_1', 'F', [['AFIB', 900, wild]]);
    put('data_60_1', 'P', [[null, 300, calm], ['AFIB', 900, wild], ['N', 200, calm]]);
    const o = read(lib, T),
      w = o.noGate.windows;
    ok('files in the public form: two patients with fibrillation, one without', o.recordings === 4 && o.refused === 0 && o.gates.C1.patients === 2 && o.gates.C2.patients === 1 && o.gates.C2.alarms === 0, JSON.stringify(o.gates));
    ok('the made-up fibrillation is found, and the calm rhythm is not', o.gates.C1.mean >= 90 && w.otherRhythmInPatientsWithout[0] === 0 && w.otherRhythmInPatientsWithout[1] >= 6, JSON.stringify(w));
    ok('a small set is UNKNOWN, never a pass', o.status === 'UNKNOWN' && /fewer than 30/.test(o.why));
    ok('the output names no patient and no recording', !/data_/.test(JSON.stringify(o)));
    const f = form(lib, T);
    ok('form: the files are readable, and only the two public numbers differ', Object.keys(f.faults).length === 2 && Object.keys(f.faults).every((k) => /^the number of/.test(k)) && f.rhythmCodes.join() === '(AFIB,(N' && f.leads.join() === 'I,II' && f.rates.join() === '200', JSON.stringify(f));
    ok('form: it prints no name and no count for one label', !/data_/.test(JSON.stringify(f)));
    const r = readRecord(lib, { id: 'data_60_1', patient: 60, dir: join(T, 'Training_set_II') });
    ok('rhythm: time before the first mark has no fibrillation, and a mark ends the one before it', r.segs.map((g) => g.label).join() === '(N,(AFIB,(N,(N' && r.segs[0].from === 0 && r.room === 14, r.segs.length + ' parts, room ' + r.room);
    const h = readRecord(lib, { id: 'data_0_2', patient: 0, dir: join(T, 'Training_set_I') });
    ok('an absent sample cuts the signal and is never a zero', h.absent === 1 && h.segs.at(-1).to === h.x.length && h.x.length < h.nsamp - 100);
    ok('it reads lead II, not lead I', Math.max(...h.x) > 900);
    const z = read(lib, T, (i) => i === 1 && appendFileSync(join(T, 'Training_set_II/data_60_1.hea'), '# x\n'));
    ok('a file that changes during the read gives UNKNOWN', z.status === 'UNKNOWN' && /changed/.test(z.why));
    put('data_2_1', 'N', [['AFIB', 100, wild]]);
    put('data_3_1', 'P', [['SVTA', 100, calm]]);
    put('data_4_1', 'N', [[null, 100, calm]], { lead: 'V5' });
    put('data_5_1', 'N', [[null, 100, calm]], { fs: 250 });
    const d6 = put('data_6_1', 'N', [[null, 100, calm]]);
    rmSync(join(d6, 'data_6_1.atr'));
    appendFileSync(join(T, 'Training_set_I/data_5_1.hea'), '# age 71\n');
    const g0 = form(lib, T),
      g = g0.faults;
    ok('form: it hides an unknown text of a header', g0.comments.includes('another text') && !/71/.test(g0.comments.join()));
    ok('form: each other form gives a fault with its name', ['the reader refuses: no lead II', 'the reader refuses: the sampling rate is not 200 Hz', 'the reader refuses: no annotation file', 'a rhythm code that the plan does not know'].every((k) => g[k] === 1) && g['the class of the header and the rhythm marks do not agree'] === 2, JSON.stringify(g));
    const q = read(lib, T);
    ok('a refused recording is the worst case for its patient', q.refused === 3 && q.gates.C2.alarms === 3, JSON.stringify(q.reasons));
  } finally {
    rmSync(T, { recursive: true });
  }
  /* the gates, on made-up patient rows */
  const A = (f, o = {}) => ({ known: true, refused: false, af: true, afl: false, persistentOnly: false, room: 100, afSec: 900, sec: 1000, windows: 100, AF: [Math.round(f * 100), 100], AFL: [0, 0], nonAF: [0, 0], mixed: 0, burden: f, ...o }),
    N = (b, o = {}) => A(0, { af: false, room: 0, afSec: 0, AF: [0, 0], nonAF: [Math.round(b * 100), 100], burden: b, ...o }),
    J = (a, n, o = {}) => judge([...a, ...n], { recordings: 1436, refused: 0, changed: false, ...o }),
    many = (n, f) => Array.from({ length: n }, f),
    good = many(49, () => A(0.95)),
    calmP = many(56, () => N(0));
  ok('PASS: 49 patients at 95 %, 56 with no alarm', J(good, calmP).status === 'PASS');
  ok('C1: the mean over patients, each with the same weight', Math.abs(J([A(1, { AF: [1000, 1000] }), A(0)], []).gates.C1.mean - 50) < 1e-9);
  ok('C1: a true share of 75 % fails', !J(many(49, (_, i) => A(i % 4 ? 1 : 0)), calmP).gates.C1.pass);
  ok('C1: labels with room and no window count as a miss, and too little room stays out', J([A(1), A(0, { AF: [0, 0], windows: 0, burden: null })], []).gates.C1.mean === 50 && J([A(1), A(0, { room: 9 })], []).gates.C1.patients === 1);
  ok('C2: 3 alarms of 56 pass and 4 fail', J(good, [...many(3, () => N(0.3)), ...many(53, () => N(0.29))]).gates.C2.pass && !J(good, [...many(4, () => N(0.3)), ...many(52, () => N(0))]).gates.C2.pass, [3, 4].map((k) => (100 * upper(k, 56)).toFixed(2)).join(' and '));
  ok('C2: flutter keeps a patient out of both gates', J(good, [...calmP, N(1, { afl: true, AFL: [100, 100], nonAF: [0, 0] })]).gates.C2.patients === 56);
  ok('C3: 10 patients of 105 with no window pass, 11 fail', J(good, [...many(46, () => N(0)), ...many(10, () => N(0, { windows: 0, burden: null }))]).gates.C3.pass && !J(good, [...many(45, () => N(0)), ...many(11, () => N(0, { windows: 0, burden: null }))]).gates.C3.pass);
  ok('UNKNOWN: 15 refused recordings of 1436, not 14', J(good, calmP, { refused: 15 }).status === 'UNKNOWN' && J(good, calmP, { refused: 14 }).status === 'PASS');
  const fz = makeFreeze();
  ok('freeze: equal files pass, another hash or an absent group stops', freezeFault(fz) === null && /row.py/.test(freezeFault({ ...fz, local: { ...fz.local, 'tenhz/row.py': '0' } })) && /tenhz: /.test(freezeFault({ local: fz.local, busit: fz.busit })), Object.values(fz).map((x) => Object.keys(x).length).join(' + ') + ' files');
  console.log(fail ? '\n' + fail + ' FAILED' : '\nall passed');
  return fail ? 1 : 0;
}

async function main(a) {
  const no = (m) => (console.error('refused: ' + m), 2),
    fzFile = join(HERE, 'FREEZE.json');
  if (a.length === 1 && a[0] === '--selftest') return selftest();
  if (a.length === 1 && a[0] === '--freeze') {
    if (existsSync(fzFile)) return no('FREEZE.json exists');
    writeFileSync(fzFile, JSON.stringify(makeFreeze(), null, 1) + '\n');
    return 0;
  }
  if (a.length !== 3 || !['--form', '--read'].includes(a[0]) || a[1] !== '--dir') return no('usage: node cpsc.mjs --selftest | --freeze | --form --dir DIR | --read --dir DIR');
  const dir = resolve(a[2]);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return no('no such folder');
  if (!existsSync(fzFile)) return no('no FREEZE.json');
  const bad = freezeFault(JSON.parse(readFileSync(fzFile, 'utf8')));
  if (bad) return no(bad);
  const step = (k) => k % 50 || console.error(k + ' recordings'),
    out = (a[0] === '--form' ? form : read)(await load(), dir, step);
  console.log(JSON.stringify(out, null, 1));
  return 0;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(await main(process.argv.slice(2)));
