// Copyright 2026 Michal Planicka
// SPDX-License-Identifier: Apache-2.0
/* convert.mjs — 1000 Hz → 250 Hz for the frozen Busit rule. Pure functions, no file access. */

/** Windowed-sinc low-pass, odd length, unit gain at 0 Hz. `fc` is the -6 dB point. */
export function lowpass(fs, fc, half) {
  const h = new Float64Array(2 * half + 1);
  let sum = 0;
  for (let i = -half; i <= half; i++) {
    const x = (2 * fc * i) / fs, s = i === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
    h[i + half] = s * (0.5 + 0.5 * Math.cos((Math.PI * i) / (half + 1)));
    sum += h[i + half];
  }
  return h.map((v) => v / sum);
}
export const FIR = Object.freeze({ fc: 100, half: 32 });
/** Filter and keep each `q`-th sample. The filter has no delay. At an end it repeats the last sample. */
export function firDecimate(x, fs, q, o = FIR) {
  const h = lowpass(fs, o.fc, o.half), n = Math.ceil(x.length / q), y = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    let a = 0;
    for (let k = -o.half; k <= o.half; k++) a += h[k + o.half] * x[Math.max(0, Math.min(x.length - 1, i * q + k))];
    y[i] = Math.max(-32768, Math.min(32767, Math.round(a)));
  }
  return y;
}
export const METHODS = {
  'no conversion (1000 Hz)': (x) => [Int16Array.from(x), 1000],
  'each 4th sample, no filter': (x) => [Int16Array.from({ length: Math.ceil(x.length / 4) }, (_, i) => x[4 * i]), 250],
  'mean of 4 samples': (x) => [Int16Array.from({ length: Math.floor(x.length / 4) }, (_, i) => Math.round((x[4 * i] + x[4 * i + 1] + x[4 * i + 2] + x[4 * i + 3]) / 4)), 250],
  'low-pass at 100 Hz, then each 4th sample': (x) => [firDecimate(x, 1000, 4), 250]
};
