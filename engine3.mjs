// Copyright 2026 Michal Planicka
// SPDX-License-Identifier: Apache-2.0
/*
 * engine3.mjs — the fibrillation engine of Busit 0.2: a JavaScript port of tenhz-af v2.2.
 *
 * The method, the beat detector TiTen and all fitted numbers are the work of Titus Jayarathna
 * (github.com repository tenhz-af, commit 30b7651e), under the MIT licence in third-party/tenhz-af/LICENSE.
 * This port changes no number. It reads them from third-party/tenhz-af/model.json and guard_titen.csv.
 * tests/parity.mjs compares the port with the original: each beat and each window.
 *
 * The path: band-pass at the native rate → the minimum and maximum of each 0.2 s block → the beats →
 * one decision for each 64 beats. It is a formula: two small logistic sums, a noise weight and a
 * two-state smoothing. No network and no hidden layer is in it.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const DIR = join(dirname(fileURLToPath(import.meta.url)), 'third-party/tenhz-af');
const MODEL = JSON.parse(readFileSync(join(DIR, 'model.json'), 'utf8')),
  M = MODEL.interval_model,
  TM = MODEL.timing,
  SEN = M.senior,
  NR = MODEL.noise_ramp;
const GUARD = (() => {
  const v = {};
  for (const l of readFileSync(join(DIR, 'guard_titen.csv'), 'utf8').split(/\r?\n/)) if (l && !/^(#|name,)/.test(l)) v[l.split(',')[0]] = Number(l.split(',')[1]);
  const g = (p, n) => Array.from({ length: n }, (_, i) => v[p + '_' + i]);
  return { mean1: g('mean1', 3), scale1: g('scale1', 3), mean2: g('mean2', 9), scale2: g('scale2', 9), coef: g('coef', 9), intercept: v.intercept };
})();
/** The published settings of the detector TiTen, and of the 10 Hz stream of the model. */
const TITEN = { band: [8, 32], order: 1, ampFloor: 0.05, winLen: 2, initSig: 0.35280524181025374, sigAlpha: 0.11830356244565644, sbMult: 1.6975953293115218, thrFrac: 0.1339625399359378, rrLow: 0.7252258122168032, rrHigh: 1.106813901106679, rrStart: 10, refr: 0.22316368088194563, recover: 20 };
const STREAM = { targetHz: 10, chunkMin: 45, band: [8, 25], order: 2, refractory: 0.25 };
export const BEATS = 64;
const EVEN = 1e-9;

/* ── small numeric parts ─────────────────────────────────────────────────────────────────────── */
const mround = (x) => Math.sign(x) * Math.floor(Math.abs(x) + 0.5);
/** Python's round: a half goes to the even number. */
const pround = (x) => {
  const f = Math.floor(x),
    d = x - f;
  return d > 0.5 || (d === 0.5 && f % 2 !== 0) ? f + 1 : f;
};
const sorted = (v) => Float64Array.from(v).sort();
const median = (v) => {
  const s = sorted(v),
    n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};
const percentile = (v, q) => {
  const s = sorted(v),
    r = (q / 100) * (s.length - 1),
    lo = Math.floor(r),
    hi = Math.min(lo + 1, s.length - 1);
  return s[lo] + (s[hi] - s[lo]) * (r - lo);
};
const clip = (x, a, b) => Math.min(b, Math.max(a, x));
function bisectLeft(a, x, lo = 0, hi = a.length) {
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (a[m] < x) lo = m + 1;
    else hi = m;
  }
  return lo;
}
function bisectRight(a, x, lo = 0, hi = a.length) {
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (x < a[m]) hi = m;
    else lo = m + 1;
  }
  return lo;
}

/* ── the band-pass ───────────────────────────────────────────────────────────────────────────── */
const cx = {
  mul: (p, q) => [p[0] * q[0] - p[1] * q[1], p[0] * q[1] + p[1] * q[0]],
  div: (p, q) => {
    const d = q[0] * q[0] + q[1] * q[1];
    return [(p[0] * q[0] + p[1] * q[1]) / d, (p[1] * q[0] - p[0] * q[1]) / d];
  },
  sqrt: (p) => {
    const r = Math.hypot(p[0], p[1]),
      a = Math.sqrt((r + p[0]) / 2),
      b = Math.sqrt((r - p[0]) / 2);
    return [a, p[1] < 0 ? -b : b];
  }
};
/** A Butterworth band-pass of order n: the coefficients b and a, through the bilinear transform. */
export function butterBandpass(n, lo, hi, fs) {
  const w = [lo, hi].map((f) => 4 * Math.tan((Math.PI * f) / fs)),
    bw = w[1] - w[0],
    w02 = w[0] * w[1],
    poles = [];
  for (let m = -n + 1; m < n; m += 2) {
    const t = (Math.PI * m) / (2 * n),
      p = [(-Math.cos(t) * bw) / 2, (-Math.sin(t) * bw) / 2],
      q = cx.mul(p, p),
      r = cx.sqrt([q[0] - w02, q[1]]);
    poles.push([p[0] + r[0], p[1] + r[1]], [p[0] - r[0], p[1] - r[1]]);
  }
  let gain = [(bw * 4) ** n, 0],
    a = [[1, 0]];
  for (const p of poles) {
    gain = cx.div(gain, [4 - p[0], -p[1]]);
    const z = cx.div([4 + p[0], p[1]], [4 - p[0], -p[1]]),
      next = Array.from({ length: a.length + 1 }, () => [0, 0]);
    a.forEach((c, i) => {
      const d = cx.mul(c, z);
      next[i][0] += c[0];
      next[i][1] += c[1];
      next[i + 1][0] -= d[0];
      next[i + 1][1] -= d[1];
    });
    a = next;
  }
  let b = [1];
  for (const root of [...Array(n).fill(1), ...Array(n).fill(-1)]) {
    const next = new Array(b.length + 1).fill(0);
    b.forEach((c, i) => {
      next[i] += c;
      next[i + 1] -= c * root;
    });
    b = next;
  }
  return { b: b.map((c) => c * gain[0]), a: a.map((c) => c[0]) };
}
/** The state of a filter after a long input of ones. */
function steadyState(b, a) {
  const m = a.length - 1,
    A = Array.from({ length: m }, (_, i) => Array.from({ length: m }, (_, j) => (i === j ? 1 : 0) + (j === 0 ? a[i + 1] : 0) - (j === i + 1 ? 1 : 0))),
    r = Array.from({ length: m }, (_, i) => b[i + 1] - b[0] * a[i + 1]);
  for (let c = 0; c < m; c++) {
    let p = c;
    for (let i = c + 1; i < m; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
    [A[c], A[p]] = [A[p], A[c]];
    [r[c], r[p]] = [r[p], r[c]];
    for (let i = c + 1; i < m; i++) {
      const f = A[i][c] / A[c][c];
      for (let j = c; j < m; j++) A[i][j] -= f * A[c][j];
      r[i] -= f * r[c];
    }
  }
  for (let i = m - 1; i >= 0; i--) {
    for (let j = i + 1; j < m; j++) r[i] -= A[i][j] * r[j];
    r[i] /= A[i][i];
  }
  return r;
}
function filterInPlace(b, a, x, z) {
  const m = z.length;
  for (let i = 0; i < x.length; i++) {
    const v = x[i],
      y = b[0] * v + z[0];
    for (let k = 0; k < m - 1; k++) z[k] = b[k + 1] * v + z[k + 1] - a[k + 1] * y;
    z[m - 1] = b[m] * v - a[m] * y;
    x[i] = y;
  }
  return x;
}
/** Forward and backward filter with an odd reflection at both ends. No phase shift. */
export function filtfilt({ b, a }, x) {
  const pad = 3 * (a.length - 1),
    n = x.length;
  if (n <= pad) throw new Error('the signal is too short for the filter');
  const e = new Float64Array(n + 2 * pad),
    zi = steadyState(b, a);
  for (let i = 0; i < pad; i++) {
    e[i] = 2 * x[0] - x[pad - i];
    e[pad + n + i] = 2 * x[n - 1] - x[n - 2 - i];
  }
  e.set(x, pad);
  for (let pass = 0; pass < 2; pass++) {
    const first = e[0];
    filterInPlace(b, a, e, zi.map((z) => z * first)).reverse();
  }
  return e.slice(pad, pad + n);
}

/* ── the 10 Hz stream ────────────────────────────────────────────────────────────────────────── */
/** The minimum and the maximum of each block, in the order of the samples. */
function minMax(x, edges) {
  const idx = [],
    val = [];
  for (let k = 0; k + 1 < edges.length; k++) {
    let il = edges[k],
      ih = il;
    for (let i = il + 1; i < edges[k + 1]; i++) {
      if (x[i] < x[il]) il = i;
      else if (x[i] > x[ih]) ih = i;
    }
    if (il !== ih) idx.push(Math.min(il, ih));
    idx.push(Math.max(il, ih));
  }
  for (const i of idx) val.push(x[i]);
  return { idx, val };
}
const blockEdges = (n, B) => Array.from({ length: Math.floor(n / B + EVEN) + 1 }, (_, i) => mround(i * B));

/* ── the beat detector TiTen ─────────────────────────────────────────────────────────────────── */
function rawPeak(E, k0) {
  const kk = Math.min(k0, E.length - 1);
  let pos = Math.max(0, kk - 2);
  for (let i = pos + 1; i <= kk; i++) if (E[i] > E[pos]) pos = i;
  return pos;
}
function titenOnStream(E, tsec) {
  const P = TITEN,
    n = E.length;
  if (n < 25) return [];
  const ni = n + P.winLen - 1,
    I = new Float64Array(ni),
    w = 1 / P.winLen;
  for (let i = 0; i < ni; i++) for (let k = 0; k < P.winLen; k++) if (i - k >= 0 && i - k < n) I[i] += E[i - k] ** 2 * w;
  const tau = Float64Array.from({ length: ni }, (_, i) => tsec[Math.min(i, n - 1)]),
    all = [];
  for (let i = 1; i < ni - 1; i++) if (I[i] > I[i - 1] && I[i] > I[i + 1]) all.push(i);
  if (!all.length) return [];
  // The highest peaks go first, and each one blocks the peaks within the refractory time.
  const blocked = new Uint8Array(ni),
    reach = Math.ceil(P.refr * 20) + 2,
    kept = [];
  for (const L of [...all].sort((p, q) => I[q] - I[p])) {
    if (blocked[L]) continue;
    kept.push(L);
    const lo = Math.max(0, L - reach),
      hi = Math.min(ni - 1, L + reach),
      r1 = bisectLeft(tau, tau[L] + P.refr, lo, hi + 1);
    for (let r = bisectRight(tau, tau[L] - P.refr, lo, hi + 1); r < r1; r++) blocked[r] = 1;
  }
  kept.sort((p, q) => p - q);
  const init = Math.min(20, n),
    max = (v) => v.slice(0, init).reduce((a, b) => Math.max(a, b), -Infinity),
    mean = (v) => v.slice(0, init).reduce((a, b) => a + b, 0) / init;
  const NA = 0.125,
    SA = 0.25;
  let thrS = max(I) * P.initSig,
    thrN = mean(I) * 0.5,
    thrSr = max(E) * P.initSig,
    thrNr = mean(E) * 0.5;
  let sig = thrS,
    noi = thrN,
    sigR = thrSr,
    noiR = thrNr,
    fire = -Infinity,
    last = -Infinity,
    wmax = 0,
    wmaxR = 0,
    rr = 0,
    sbFrom = -1,
    sbTo = -1,
    sbV = -Infinity,
    sbK = -1;
  const q = [],
    out = [];
  for (const pl of kept) {
    const pk = I[pl];
    // Recovery: with no beat for 20 s, the signal level cannot be above the largest peak since then.
    const ref = Math.max(q.length ? tau[q[q.length - 1]] : tau[0], fire);
    if (ref !== last) {
      wmax = 0;
      wmaxR = 0;
      last = ref;
    }
    if (tau[pl] - ref >= P.recover) {
      if (wmax > 0 && sig > wmax) sig = wmax;
      if (wmaxR > 0 && sigR > wmaxR) sigR = wmaxR;
      fire = tau[pl];
      thrS = noi + P.thrFrac * (sig - noi);
      thrN = 0.5 * thrS;
      thrSr = noiR + P.thrFrac * (sigR - noiR);
      thrNr = 0.5 * thrSr;
    }
    const bc = q.length;
    if (bc >= P.rrStart) {
      const s = Math.max(1, bc - 8);
      let acc = 0;
      for (let j = s; j < bc; j++) acc += tau[q[j]] - tau[q[j - 1]];
      const m = acc / (bc - s),
        cur = tau[q[bc - 1]] - tau[q[bc - 2]];
      if (cur <= P.rrLow * m || cur >= P.rrHigh * m) {
        thrS *= 0.5;
        thrSr *= 0.5;
      } else rr = m;
    }
    if (rr > 0 && bc > 0 && tau[pl] - tau[q[bc - 1]] >= P.sbMult * rr) {
      const a0 = q[bc - 1] + 2,
        b0 = pl - 2;
      if (a0 < b0 && b0 <= ni - 1) {
        if (sbFrom !== a0 || b0 < sbTo) {
          sbFrom = a0;
          sbTo = a0 - 1;
          sbV = -Infinity;
          sbK = -1;
        }
        for (let j = sbTo + 1; j <= b0; j++)
          if (I[j] > sbV) {
            sbV = I[j];
            sbK = j;
          }
        sbTo = b0;
        if (sbV > thrN) {
          q.push(sbK);
          const k = rawPeak(E, sbK);
          if (E[k] > thrNr) {
            out.push(k);
            sigR = SA * E[k] + (1 - SA) * sigR;
          }
          sig = SA * sbV + (1 - SA) * sig;
        }
      }
    }
    const kr = rawPeak(E, pl),
      ar = E[kr],
      toNoise = () => {
        noiR = NA * ar + (1 - NA) * noiR;
        noi = NA * pk + (1 - NA) * noi;
      };
    if (pk >= thrS) {
      let wide = false;
      if (q.length >= 3) {
        let bw = 1,
          fw = 1;
        for (let k = pl - 1; k >= Math.max(0, pl - 10) && !(I[k] < 0.5 * thrS); k--) bw++;
        for (let k = pl + 1; k <= Math.min(ni - 1, pl + 10) && !(I[k] < 0.5 * thrS); k++) fw++;
        wide = bw > 3 && fw > 3;
      }
      if (wide) toNoise();
      else {
        q.push(pl);
        if (ar >= thrSr) {
          out.push(kr);
          sigR = P.sigAlpha * ar + (1 - P.sigAlpha) * sigR;
        }
        sig = P.sigAlpha * pk + (1 - P.sigAlpha) * sig;
      }
    } else toNoise();
    if (noi !== 0 || sig !== 0) {
      thrS = noi + P.thrFrac * (sig - noi);
      thrN = 0.5 * thrS;
    }
    if (noiR !== 0 || sigR !== 0) {
      thrSr = noiR + P.thrFrac * (sigR - noiR);
      thrNr = 0.5 * thrSr;
    }
    wmax = Math.max(wmax, pk);
    wmaxR = Math.max(wmaxR, ar);
  }
  return out.filter((k) => E[k] >= P.ampFloor);
}
/** Each beat moves to the R extreme beside it, with one polarity for the record. */
function snapToR(E, loc, tsec) {
  if (!loc.length) return loc;
  const nb = loc.map((l) => [Math.max(l - 1, 0), l, Math.min(l + 1, E.length - 1)]),
    t = loc.map((l) => tsec[l]);
  let pol = 1;
  for (let m = 0; m < 10; m++) {
    const a = bisectLeft(t, t[0] + 60 * m),
      b = bisectLeft(t, t[0] + 60 * (m + 1));
    if (b - a < 20) continue;
    const part = nb.slice(a, b).map((r) => r.map((i) => E[i])),
      pk = median(part.map((v) => Math.max(...v))),
      tr = median(part.map((v) => -Math.min(...v)));
    if (Math.max(pk, tr) >= 1.2 * Math.min(pk, tr)) {
      pol = pk >= tr ? 1 : -1;
      break;
    }
  }
  return nb.map((r) => r.reduce((best, i) => (pol * E[i] > pol * E[best] ? i : best), r[0]));
}
const unique = (v) => [...new Set(v)].sort((a, b) => a - b);
function titen(x, fs) {
  const y = filtfilt(butterBandpass(TITEN.order, TITEN.band[0], TITEN.band[1], fs), x),
    { idx, val } = minMax(y, blockEdges(y.length, (2 * fs) / 10)),
    tsec = idx.map((i) => (i + 1) / fs);
  return unique(snapToR(val, titenOnStream(val, tsec), tsec).map((k) => idx[k]));
}

/* ── the front end of the model ──────────────────────────────────────────────────────────────── */
const nearestIndex = (si, b) => {
  const j = clip(bisectLeft(si, b), 1, si.length - 1);
  return Math.abs(si[j - 1] - b) <= Math.abs(si[j] - b) ? j - 1 : j;
};
/** The beats and the upright 10 Hz stream of one signal in millivolts. */
export function beatsAndStream(x, fs) {
  const B = mround((2 * fs) / STREAM.targetHz),
    len = Math.floor(Math.trunc(STREAM.chunkMin * 60 * fs) / B) * B,
    f = butterBandpass(STREAM.order, STREAM.band[0], STREAM.band[1], fs);
  let beats = [];
  const si = [],
    sv = [];
  for (let st = 0; st < x.length; st += len) {
    const n = Math.min(len, x.length - st),
      c = new Float64Array(Math.ceil(n / B) * B);
    c.set(x.subarray(st, st + n));
    let pad = mround((6 * fs) / 8);
    if (c.length < pad) pad = Math.floor(c.length / 2);
    const m = new Float64Array(c.length + 2 * pad);
    m.set(c, pad);
    for (let i = 0; i < pad; i++) {
      m[i] = c[pad - 1 - i];
      m[pad + c.length + i] = c[c.length - 1 - i];
    }
    const s = minMax(filtfilt(f, m).subarray(pad, pad + c.length), Array.from({ length: c.length / B + 1 }, (_, i) => i * B));
    for (let i = 0; i < s.idx.length; i++) {
      si.push(s.idx[i] + st);
      sv.push(s.val[i]);
    }
    for (const b of titen(c, fs)) beats.push(b + st);
  }
  beats = unique(beats);
  const gap = mround(STREAM.refractory * fs);
  beats = beats.filter((b, i) => i === 0 || b - beats[i - 1] > gap);
  if (beats.length && si.length && median(beats.map((b) => sv[nearestIndex(si, b)])) < 0) for (let i = 0; i < sv.length; i++) sv[i] = -sv[i];
  return { beats, si, sv };
}

/* ── the features of one window ──────────────────────────────────────────────────────────────── */
function corr(a, b) {
  const n = a.length,
    ma = a.reduce((s, v) => s + v, 0) / n,
    mb = b.reduce((s, v) => s + v, 0) / n;
  let ab = 0,
    aa = 0,
    bb = 0;
  for (let i = 0; i < n; i++) {
    ab += (a[i] - ma) * (b[i] - mb);
    aa += (a[i] - ma) ** 2;
    bb += (b[i] - mb) ** 2;
  }
  const den = Math.sqrt(aa * bb);
  return den > 1e-12 ? ab / den : 0;
}
/** An early beat and the pause after it become equal intervals, so an extra beat looks less like fibrillation. */
function fold(rr) {
  const { prem, comp } = M.feature_params,
    out = [];
  for (let i = 0; i < rr.length; i++) {
    const m = median(rr.slice(Math.max(0, i - 4), i + 5));
    if (i + 1 < rr.length && rr[i] < prem * m && rr[i + 1] > comp * rr[i]) {
      const s = rr[i] + rr[i + 1];
      out.push(s / Math.max(1, Math.floor(s / m + 0.5)));
      i++;
    } else out.push(rr[i]);
  }
  return out;
}
function cellsFilled(x) {
  const seen = new Set();
  for (let i = 0; i + 1 < x.length; i++) seen.add(clip(Math.trunc(x[i + 1] / 0.04), 0, 47) * 64 + clip(Math.trunc((x[i + 1] - x[i] + 1.28) / 0.04), 0, 63));
  return seen.size;
}
function sampleEntropy(x) {
  let A = 0,
    B = 0;
  for (let i = 0; i + 1 < x.length; i++)
    for (let j = i + 1; j + 1 < x.length; j++)
      if (Math.abs(x[i] - x[j]) <= 0.05) {
        B++;
        if (Math.abs(x[i + 1] - x[j + 1]) <= 0.05) A++;
      }
  return -Math.log((A + 1) / (B + 1));
}
function intervalLogit(b, fs) {
  const rr = b.slice(1).map((v, i) => (v - b[i]) / fs),
    m = median(rr),
    x = rr.map((v) => v / m),
    a = fold(rr),
    ma = median(a),
    xa = a.length >= M.feature_params.minlen ? a.map((v) => v / ma) : x,
    F = [cellsFilled(xa), sampleEntropy(x), corr(xa.slice(0, -2), xa.slice(2)), Math.max(0, 0.65 - m), Math.max(0, m - 0.8) * Math.max(0, corr(x.slice(0, -1), x.slice(1)))];
  return F.reduce((s, f, i) => s + ((clip(f, M.lo[i], M.hi[i]) - M.mu[i]) / M.sd[i]) * M.weights[i], 0) + M.bias - M.offset;
}
/** The stream points before one beat: how early each one is, in ms, and its value. */
function pointsBefore(b, si, sv, fs, gap, span) {
  const k = bisectRight(si, b - pround((gap * fs) / 1000)),
    out = [];
  for (let i = 1; i <= TM.n_points; i++) {
    const j = k - i;
    if (j < 0) break;
    const off = ((b - si[j]) * 1000) / fs;
    if (off >= gap && off < gap + span) out.push([off, sv[j]]);
  }
  return out;
}
/** Is there a steady wave before the beats? The P wave gives one, and fibrillation does not. */
function timingEvidence(bb, si, sv, fs) {
  const nbin = Math.trunc(TM.span_ms / TM.bin_ms),
    H = new Array(nbin).fill(0),
    before = [],
    at = [];
  let n = 0;
  for (const b of bb) {
    const p = pointsBefore(b, si, sv, fs, TM.gap_ms, TM.span_ms);
    if (p.length) {
      const low = p.reduce((s, v) => (-v[1] > -s[1] ? v : s));
      H[clip(Math.trunc((low[0] - TM.gap_ms) / TM.bin_ms), 0, nbin - 1)]++;
      n++;
    }
    before.push(Math.max(0, ...pointsBefore(b, si, sv, fs, TM.amp_gap_ms, TM.amp_span_ms).map((v) => Math.abs(v[1]))));
    at.push(Math.abs(sv[nearestIndex(si, b)]));
  }
  if (n < TM.min_beats) return 0;
  let top = 0;
  for (let i = 0; i + TM.slot_bins <= nbin; i++) top = Math.max(top, H.slice(i, i + TM.slot_bins).reduce((a, b) => a + b, 0));
  const amp = percentile(before, TM.amp_percentile) / (median(at) + 1e-9),
    L = TM.lr;
  return L.b0 + (L.b_c * (top / n - L.mu[0])) / L.sd[0] + (L.b_amp * (amp - L.mu[1])) / L.sd[1];
}
/** The noise of one window in dB, and the share of large points away from the beats. Clean is 30 dB. */
function noiseOf(bb, end, si, sv, fs) {
  const a = bisectLeft(si, bb[0]),
    b = bisectLeft(si, end),
    all = [...bb, end];
  let severe = 0;
  for (let k = a, j = 0; k < b; k++) {
    while (j < bb.length && all[j + 1] <= si[k]) j++;
    if (Math.min(Math.abs(si[k] - all[j]), Math.abs(all[Math.min(j + 1, bb.length)] - si[k])) > 2 && Math.abs(sv[k]) > 1) severe++;
  }
  const out = { db: 30, severe: severe / BEATS };
  if (b - a < 8) return out;
  const rad = 0.12 * fs,
    peaks = [],
    off = [];
  for (const t of bb) {
    const i0 = bisectLeft(si, t - rad, a, b),
      i1 = bisectLeft(si, t + rad, a, b);
    if (i1 > i0) {
      let m = 0;
      for (let k = i0; k < i1; k++) m = Math.max(m, Math.abs(sv[k]));
      peaks.push(m);
    }
  }
  if (peaks.length < 2) return out;
  for (let k = a; k < b; k++) {
    const j = bisectLeft(bb, si[k]);
    if (Math.min(j < bb.length ? Math.abs(si[k] - bb[j]) : Infinity, j > 0 ? Math.abs(si[k] - bb[j - 1]) : Infinity) > rad) off.push(Math.abs(sv[k]));
  }
  if (off.length < 6) return out;
  const q = median(peaks) + 1e-9,
    [x, y, z] = [Math.log10(percentile(off, 90) / q + 1e-4), Math.log10(percentile(off, 99) / q + 1e-4), off.filter((v) => v > 0.3 * q).length / off.length].map((v, i) => (v - GUARD.mean1[i]) / GUARD.scale1[i]);
  out.db = [x, y, z, x * x, x * y, x * z, y * y, y * z, z * z].reduce((s, v, i) => s + ((v - GUARD.mean2[i]) / GUARD.scale2[i]) * GUARD.coef[i], 0) + GUARD.intercept;
  return out;
}

/* ── the decision over one recording ─────────────────────────────────────────────────────────── */
/** The low point between the outer peaks of the density of p, or null with fewer than two peaks. */
function valley(p) {
  const h = SEN.kde_width,
    lo = p.reduce((a, b) => Math.min(a, b)) - 3 * h,
    hi = p.reduce((a, b) => Math.max(a, b)) + 3 * h,
    xi = Array.from({ length: 100 }, (_, i) => lo + (i * (hi - lo)) / 99),
    f = xi.map((x) => p.reduce((s, v) => s + Math.exp(-0.5 * ((x - v) / h) ** 2), 0) / (p.length * h * Math.sqrt(2 * Math.PI))),
    need = SEN.peak_prom * Math.max(...f),
    peaks = [];
  for (let i = 1; i < 99; i++) {
    if (!(f[i - 1] < f[i])) continue;
    let e = i;
    while (e < 98 && f[e + 1] === f[i]) e++;
    if (f[e + 1] < f[i]) {
      const c = (i + e) >> 1;
      let l = f[c],
        r = f[c];
      for (let k = c; k >= 0 && f[k] <= f[c]; k--) l = Math.min(l, f[k]);
      for (let k = c; k < 100 && f[k] <= f[c]; k++) r = Math.min(r, f[k]);
      if (f[c] - Math.max(l, r) >= need) peaks.push(c);
    }
    i = e;
  }
  if (peaks.length < 2) return null;
  let best = peaks[0];
  for (let i = peaks[0]; i <= peaks[peaks.length - 1]; i++) if (f[i] < f[best]) best = i;
  return xi[best];
}
const logit = (q) => Math.log(q / (1 - q)),
  expit = (v) => 1 / (1 + Math.exp(-v));
function viterbi(q) {
  const T = q.length,
    from0 = new Uint8Array(T),
    from1 = new Uint8Array(T),
    out = new Uint8Array(T),
    [p0, p1] = SEN.hmm,
    c = q.map((v) => clip(v, 1e-10, 1 - 1e-10));
  let d0 = Math.log(0.5) + Math.log(1 - c[0]),
    d1 = Math.log(0.5) + Math.log(c[0]);
  for (let t = 1; t < T; t++) {
    const a = d0 + Math.log(p0),
      b = d1 + Math.log(1 - p1),
      e = d0 + Math.log(1 - p0),
      g = d1 + Math.log(p1);
    from0[t] = b > a ? 1 : 0;
    from1[t] = g > e ? 1 : 0;
    d0 = Math.max(a, b) + Math.log(1 - c[t]);
    d1 = Math.max(e, g) + Math.log(c[t]);
  }
  out[T - 1] = d1 > d0 ? 1 : 0;
  for (let t = T - 2; t >= 0; t--) out[t] = out[t + 1] ? from1[t + 1] : from0[t + 1];
  return out;
}

/** One decision for each 64 beats of one signal in millivolts: { beats, windows: [{ af, t0, t1 }] }. */
export function detect(mv, fs) {
  if (!(fs > 2 * TITEN.band[1])) throw new Error('the sampling rate must be above 64 Hz');
  if (mv.some((v) => !Number.isFinite(v))) throw new Error('a sample is not a number');
  const { beats, si, sv } = beatsAndStream(mv, fs),
    nw = beats.length > BEATS ? Math.floor((beats.length - 1) / BEATS) : 0,
    W = [];
  for (let w = 0; w < nw; w++) {
    const b = beats.slice(w * BEATS, (w + 1) * BEATS + 1),
      bb = b.slice(0, BEATS),
      z = intervalLogit(b, fs);
    W.push({ t0: b[0] / fs, t1: b[BEATS] / fs, p: expit(clip(z, -30, 30)), timing: timingEvidence(bb, si, sv, fs), ...noiseOf(bb, b[BEATS], si, sv, fs) });
  }
  if (!nw) return { beats, windows: [] };
  const v = SEN.adaptive && nw > SEN.min_windows ? valley(W.map((w) => w.p)) : null,
    q = W.map((w) => {
      const p = v === null ? w.p : expit(logit(clip(w.p, 1e-6, 1 - 1e-6)) - logit(clip(v, 1e-3, 1 - 1e-3)));
      return expit(clip((w.db - NR.zero_db) / (NR.full_db - NR.zero_db), 0, 1) * (logit(clip(p, 1e-6, 1 - 1e-6)) + w.timing));
    }),
    path = viterbi(q);
  return {
    beats,
    windows: W.map((w, i) => {
      const d = w.t1 - w.t0;
      return { t0: w.t0, t1: w.t1, af: path[i] === 1 && d >= (BEATS * 60) / SEN.hr[1] && d <= (BEATS * 60) / SEN.hr[0] && w.severe <= SEN.noise_thresh };
    })
  };
}
/** The share of the analysed time that reads as fibrillation, 0 to 1, or null with no window. */
export function burden(windows) {
  const all = windows.reduce((s, w) => s + w.t1 - w.t0, 0);
  return all > 0 ? windows.reduce((s, w) => s + (w.af ? w.t1 - w.t0 : 0), 0) / all : null;
}
