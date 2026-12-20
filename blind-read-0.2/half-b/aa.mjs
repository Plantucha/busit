// Copyright 2026 Michal Planicka
// SPDX-License-Identifier: Apache-2.0
/*
 * aa.mjs — the reader of Busit design 4 for one half of Autonomic Aging (PLAN.md, "The reader").
 *
 * Channel ECG2, or ECG in a recording with one lead. 1000 Hz, low-pass at 100 Hz, each fourth sample.
 * The longest unbroken stretch. An absent sample is absent, never zero.
 * The reader takes a number only when the list of its half holds it. The hash of the list is fixed here.
 * gainUnits, readChannel and longestStretch are those of the old read (fa-study.mjs, 01ef0fb5…).
 */
import { readFileSync, statSync, openSync, readSync, closeSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { firDecimate } from './convert.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const LISTS = {
  a: { file: 'half-a.txt', sha: 'bc983ff850508cbf8e9fc65ebaad61d9b823d00e13042d791c6edb01efe655aa' },
  b: { file: 'half-b.txt', sha: '787c384be4e082483af9501864b31dcee83bd71ff6d7fe4e94f3a20ec88e1f99' }
};
/** The 560 numbers of one half. It stops when the list is not the list of the plan. */
export function listOf(half) {
  const L = LISTS[half];
  if (!L) throw new Error('no such half: ' + half);
  const b = readFileSync(join(HERE, L.file));
  if (createHash('sha256').update(b).digest('hex') !== L.sha) throw new Error(L.file + ' is not the list of the plan');
  const ids = b.toString('utf8').trim().split('\n');
  if (ids.length !== 560 || ids.some((z) => !/^\d{4}$/.test(z))) throw new Error(L.file + ' does not hold 560 numbers');
  return ids;
}

export function gainUnits(text, nsig) {
  const L = String(text).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).slice(1, 1 + nsig);
  return L.map((l) => {
    const f = l.split(/\s+/)[2], m = f === undefined ? [null, undefined] : /^[0-9.eE+-]+(?:\([0-9.+-]+\))?(?:\/(\S+))?$/.exec(f), u = m ? (m[1] ?? 'mV (not stated)') : 'unreadable gain ' + f;
    return { unit: u, uv: /^uv$/i.test(u) ? 1 : /^mv( \(not stated\))?$/i.test(u) ? 1000 : null };
  });
}
/** Format 16 or 212, one channel, in pieces. Returns microvolts with NaN for an absent sample. */
export function readChannel(path, nsig, sig, ch) {
  const size = statSync(path).size, fd = openSync(path, 'r'), bad = { absent: 0 };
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
/** The longest stretch without an absent sample, as [start, end). */
export function longestStretch(x) {
  let best = [0, 0], a = 0;
  for (let i = 0; i <= x.length; i++) if (i === x.length || Number.isNaN(x[i])) { if (i - a > best[1] - best[0]) best = [a, i]; a = i + 1; }
  return best;
}
/** ECG2 by name. ECG only when the recording has no second lead. Null for another set of names. */
export function pickLead(signals) {
  const at = (n) => signals.findIndex((s) => s.desc.trim().toUpperCase() === n);
  if (at('ECG2') >= 0) return at('ECG2');
  return signals.some((s) => /ecg.*\d/i.test(s.desc)) ? null : at('ECG') >= 0 ? at('ECG') : null;
}

/** One recording of one half: { uv, fs, lead, … } at 250 Hz, or { why }. `allowed` is a Set of numbers. */
export function readMember(parseHea, dir, id, allowed) {
  if (!allowed.has(id)) throw new Error('the list of this half does not hold the number');
  const text = readFileSync(join(dir, id + '.hea'), 'utf8'), head = parseHea(text), ch0 = pickLead(head.signals);
  if (ch0 === null) return { why: 'no lead ECG2, and no single lead ECG' };
  if (head.fs !== 1000) return { why: 'the sampling rate is not 1000 Hz' };
  const unit = gainUnits(text, head.nsig)[ch0];
  if (!unit || unit.uv === null) return { why: 'the gain has no usable unit' };
  const s = head.signals[ch0], group = head.signals.filter((q) => q.file === s.file), ch = group.indexOf(s);
  if (group.some((q) => q.format !== s.format)) return { why: 'two formats in one signal file' };
  if (s.file !== id + '.dat') return { why: 'the signal file has another name' };
  const { x, bad } = readChannel(join(dir, s.file), group.length, { ...s, uv: unit.uv }, ch), [a, b] = longestStretch(x);
  if (b === a) return { why: 'no unbroken stretch' };
  const uv = firDecimate(x.subarray(a, b), 1000, 4);
  let clipped = 0;
  for (const v of uv) if (v === 32767 || v === -32768) clipped++;
  return { uv, fs: 250, lead: s.desc.trim().toUpperCase(), absent: bad.absent, covered: (b - a) / x.length, clipped };
}
