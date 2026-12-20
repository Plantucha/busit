// Copyright 2026 Michal Planicka
// SPDX-License-Identifier: Apache-2.0
/* wfdb.mjs — gainUnits, readChannel and longestStretch, byte for byte those of aa.mjs in tenhz-b. */
import { readFileSync, statSync, openSync, readSync, closeSync } from 'node:fs';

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
