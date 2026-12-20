// Copyright 2026 Michal Planicka
// SPDX-License-Identifier: Apache-2.0
/*
 * read.mjs — the one read of tenhz-af on half B of Autonomic Aging (PLAN.md).
 *
 *   node read.mjs --selftest                             made-up files only
 *   node read.mjs --dir DIR --half a                     the check on half A: the counts of the plan come back
 *   node read.mjs --dir DIR [--ages subject-info.csv]    half B, one time, by Kestrel
 *   node read.mjs --freeze                               writes FREEZE.json, before the stamps
 *
 * FREEZE.json holds the SHA-256 of each file here, of tenhz-af and of the public Busit. With one other file
 * the tool reads nothing. The output gives counts only. It names no person, and it writes no file.
 */
import { readFileSync, existsSync, mkdtempSync, writeFileSync, appendFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { readMember, listOf } from './aa.mjs';
import { upper } from './split.mjs';
import { makeComparer, PATHS } from './compare.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const ALARM = 'possible-af';
/** The counts of the half A row, from select.txt of design 4. */
export const HALF_A = { possibleAf: 3, insufficient: 11, refused: 0 };
export const LOCAL = ['aa.mjs', 'compare.mjs', 'convert.mjs', 'half-a.txt', 'half-b.txt', 'read.mjs', 'split.mjs', 'tenhz/row.py', 'tenhz/shim/joblib.py', 'tenhz/shim/numba.py', 'tenhz/shim/sklearn/__init__.py', 'tenhz/shim/sklearn/linear_model.py', 'tenhz/shim/sklearn/metrics.py'];
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
const tracked = (dir) => execFileSync('git', ['-C', dir, 'ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean).sort();

export function makeFreeze() {
  const set = (dir, list) => Object.fromEntries(list.map((f) => [f, sha(join(dir, f))]));
  return { local: set(HERE, LOCAL), tenhz: set(PATHS.tenhz, tracked(PATHS.tenhz)), busit: set(PATHS.busit, tracked(PATHS.busit)) };
}
/** Why a file is not the frozen one, or null. */
export function freezeFault(fz) {
  const now = makeFreeze();
  for (const k of ['local', 'tenhz', 'busit']) for (const f of new Set([...Object.keys(now[k]), ...Object.keys(fz[k] ?? {})])) if (!fz[k] || fz[k][f] !== now[k][f]) return k + ': ' + f + ' is not the frozen file';
  return null;
}
/** One digest over the header and the signal file of each number. An absent file has its own line. */
export function digest(dir, ids) {
  const h = createHash('sha256');
  for (const id of ids) for (const e of ['.hea', '.dat']) h.update(id + e + '\t' + (existsSync(join(dir, id + e)) ? sha(join(dir, id + e)) : 'absent') + '\n');
  return h.digest('hex');
}
/** The age group (1 to 15) of each record. A cell that is not 1 to 15 gives null. Group 10 starts at 60 years. */
export function ageGroups(csv) {
  const L = csv.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split(/[,;\t]/).map((c) => c.replace(/"/g, '').trim())),
    H = L[0].map((c) => c.toLowerCase()),
    id = H.findIndex((c) => /^(id|record|subject)/.test(c)),
    ag = H.findIndex((c) => /^age/.test(c));
  if (id < 0 || ag < 0) throw new Error('the age table has no id column or no age column');
  return new Map(L.slice(1).map((c) => [String(Number(c[id])).padStart(4, '0'), /^\d+$/.test(c[ag]) && +c[ag] >= 1 && +c[ag] <= 15 ? +c[ag] : null]));
}

export const tally = (v) => ({ people: v.length, possibleAf: v.filter((x) => x === ALARM).length, insufficient: v.filter((x) => x === 'insufficient').length, refused: v.filter((x) => x === null).length });
/** The two gates over n people. Nobody leaves the denominator. */
export function judge(v, changed) {
  const n = v.length,
    t = tally(v),
    k = t.possibleAf + t.refused,
    u = upper(k, n);
  const gates = { T1: { k, upper95: 100 * u, pass: u <= 0.02 }, T2: { k: t.insufficient, pct: (100 * t.insufficient) / n, pass: 100 * t.insufficient <= 10 * n } };
  const unknown = changed ? 'a file changed during the read' : 100 * t.refused > n ? 'the tool refused more than 1 % of the recordings' : null;
  return { status: unknown ? 'UNKNOWN' : gates.T1.pass && gates.T2.pass ? 'PASS' : 'FAIL', ...(unknown ? { why: unknown } : {}), gates, counts: t };
}

export async function readHalf({ parseHea, cmp }, dir, ids, ages = null, log = () => {}) {
  const before = digest(dir, ids),
    allowed = new Set(ids),
    rows = [],
    why = {};
  for (const id of ids) {
    const row = { id, tenhz: null, busit011: null };
    let reason = null;
    try {
      const r = readMember(parseHea, dir, id, allowed);
      if (!r.uv) reason = r.why;
      else
        for (const n of ['tenhz', 'busit011']) {
          const c = cmp[n](r.uv, r.fs);
          if (c.refused) reason ??= n + ' gives no answer';
          else row[n] = c.verdict;
        }
    } catch (e) {
      reason = 'error: ' + (e.code || 'in the read');
    }
    if (reason) why[reason] = (why[reason] ?? 0) + 1; // absence-ok: a tally starts at zero
    rows.push(row);
    log(rows.length);
  }
  const after = digest(dir, ids),
    out = { ...judge(rows.map((r) => r.tenhz), before !== after), reasons: why, digestBefore: before, digestAfter: after, noGate: { busit011: tally(rows.map((r) => r.busit011)), bothAlarm: rows.filter((r) => r.tenhz === ALARM && r.busit011 === ALARM).length } };
  if (ages) {
    out.ages = {};
    for (const [n, f] of [['below 60', (a) => a !== null && a < 10], ['60 or more', (a) => a !== null && a >= 10], ['no age', (a) => a === null]]) out.ages[n] = tally(rows.filter((r) => f(ages.get(r.id) ?? null)).map((r) => r.tenhz));
  }
  return out;
}
const load = async () => ({ parseHea: (await import(pathToFileURL(join(PATHS.busit, 'vendor/tools/ecg-physionet-differential.mjs')).href)).parseHea, cmp: await makeComparer() });

async function selftest() {
  let fail = 0;
  const ok = (name, cond, detail) => {
    if (!cond) fail++;
    console.log((cond ? '  ✓ ' : '  ✗ ') + name + (detail === undefined ? '' : '  — ' + detail));
  };
  const J = (o, c = false) => {
    const v = Object.entries(o).flatMap(([k, n]) => Array(n).fill(k === 'refused' ? null : k));
    return judge([...v, ...Array(560 - v.length).fill('below the cut')], c);
  };
  ok('T1: 5 alarms pass, 6 fail', J({ [ALARM]: 5 }).status === 'PASS' && J({ [ALARM]: 6 }).status === 'FAIL', J({ [ALARM]: 5 }).gates.T1.upper95.toFixed(2) + ' and ' + J({ [ALARM]: 6 }).gates.T1.upper95.toFixed(2));
  ok('T1: a refused recording counts as an alarm', J({ [ALARM]: 3, refused: 2 }).status === 'PASS' && J({ [ALARM]: 4, refused: 2 }).status === 'FAIL');
  ok('T2: 56 people with no verdict pass, 57 fail', J({ insufficient: 56 }).status === 'PASS' && J({ insufficient: 57 }).status === 'FAIL');
  ok('UNKNOWN: a changed file, and 6 refused of 560', J({}, true).status === 'UNKNOWN' && J({ refused: 6 }).status === 'UNKNOWN' && J({ refused: 5 }).status === 'PASS');
  const fz = makeFreeze();
  ok('freeze: equal files pass, another hash or an absent group stops', freezeFault(fz) === null && /row.py/.test(freezeFault({ ...fz, local: { ...fz.local, 'tenhz/row.py': '0' } })) && /tenhz: /.test(freezeFault({ local: fz.local, busit: fz.busit })), Object.values(fz).map((z) => Object.keys(z).length).join(' + ') + ' files');
  const a = ageGroups('ID,Age_group\n1,3\n2,10\n3,NaN');
  ok('ages: a cell that is no group is null', a.get('0001') === 3 && a.get('0002') === 10 && a.get('0003') === null);

  const tool = await load(),
    T = mkdtempSync(join(tmpdir(), 'tenhz-b-'));
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const put = (id, n, gap) => {
    const rr = Array.from({ length: n }, gap),
      y = new Int16Array(Math.round((2 + rr.reduce((p, v) => p + v, 0) / 1000) * 1000));
    let t = 1;
    for (const v of rr) {
      for (let i = -60; i < 60; i++) y[Math.round(t * 1000) + i] = Math.round(1000 * Math.exp(-0.5 * (i / 12) ** 2));
      t += v / 1000;
    }
    for (let i = 0; i < y.length; i++) y[i] += Math.round((rnd() - 0.5) * 20);
    writeFileSync(join(T, id + '.dat'), Buffer.from(y.buffer));
    writeFileSync(join(T, id + '.hea'), id + ' 1 1000 ' + y.length + '\n' + id + '.dat 16 1(0)/uV 16 0 0 0 0 ECG\n');
  };
  try {
    put('0001', 300, () => 820 + rnd() * 20);
    put('0002', 300, () => 520 + rnd() * 630);
    put('0003', 20, () => 820 + rnd() * 20);
    const o = await readHalf(tool, T, ['0001', '0002', '0003', '0004'], new Map([['0001', 3], ['0002', 12]]));
    ok('one calm person, one alarm, one short record, one absent file', o.counts.possibleAf === 1 && o.counts.insufficient === 1 && o.counts.refused === 1 && o.counts.people === 4 && o.ages['60 or more'].possibleAf === 1 && o.noGate.bothAlarm === 1 && o.digestBefore === o.digestAfter, JSON.stringify([o.counts, o.reasons]));
    ok('the output names no person', !/000[1234]/.test(JSON.stringify({ ...o, digestBefore: 0, digestAfter: 0 })));
    const z = await readHalf(tool, T, ['0001', '0002'], null, (k) => k === 1 && appendFileSync(join(T, '0002.hea'), '# x\n'));
    ok('a file that changes during the read gives UNKNOWN', z.status === 'UNKNOWN' && /changed/.test(z.why));
  } finally {
    rmSync(T, { recursive: true });
  }
  console.log(fail ? '\n' + fail + ' FAILED' : '\nall passed');
  return fail ? 1 : 0;
}

async function main(a) {
  const opt = (n) => {
    const i = a.indexOf(n);
    return i < 0 ? null : a.splice(i, 2)[1];
  };
  const fzFile = join(HERE, 'FREEZE.json'),
    no = (m) => (console.error('refused: ' + m), 2);
  if (a.length === 1 && a[0] === '--selftest') return selftest();
  if (a.length === 1 && a[0] === '--freeze') {
    if (existsSync(fzFile)) return no('FREEZE.json exists');
    writeFileSync(fzFile, JSON.stringify(makeFreeze(), null, 1) + '\n');
    return 0;
  }
  const dir = opt('--dir'),
    ages = opt('--ages'),
    half = opt('--half') ?? 'b';
  if (!dir || a.length) return no('usage: node read.mjs --selftest | --freeze | --dir DIR [--half a] [--ages FILE]');
  if (!existsSync(fzFile)) return no('no FREEZE.json');
  const bad = freezeFault(JSON.parse(readFileSync(fzFile, 'utf8')));
  if (bad) return no(bad);
  const ids = listOf(half),
    out = await readHalf(await load(), resolve(dir), ids, ages ? ageGroups(readFileSync(ages, 'utf8')) : null, (k) => k % 50 || console.error(k + ' of ' + ids.length));
  if (half === 'a') out.check = Object.keys(HALF_A).every((k) => out.counts[k] === HALF_A[k]) ? 'the counts of the plan' : 'NOT the counts of the plan: do not read half B here';
  console.log(JSON.stringify({ half, ...out }, null, 1));
  return 0;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(await main(process.argv.slice(2)));
