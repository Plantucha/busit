// Copyright 2026 Michal Planicka
// SPDX-License-Identifier: Apache-2.0
/*
 * parity.mjs — is engine3.mjs the same as the original tenhz-af?
 *
 *   node tests/parity.mjs --tool DIR --set DIR [--set DIR ...]
 *
 * It gives each WFDB record to both programs, as whole microvolts. The beats and the decision of each
 * window must be equal. It needs Python and a copy of tenhz-af, so `npm test` does not start it.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detect } from '../engine3.mjs';
import { readWfdb } from '../screen.mjs';

const a = process.argv.slice(2),
  get = (k) => a.flatMap((v, i) => (a[i - 1] === k ? [v] : []));
const [tool] = get('--tool'),
  row = join(dirname(fileURLToPath(import.meta.url)), 'original.py');
if (!tool || !get('--set').length) {
  console.error('usage: node tests/parity.mjs --tool DIR --set DIR');
  process.exit(2);
}
let bad = 0;
for (const set of get('--set')) {
  const t = { records: 0, noSignal: 0, beats: 0, beatsThatDiffer: 0, windows: 0, fibrillation: 0, windowsThatDiffer: 0, recordsThatDiffer: 0, largestTimeDifferenceMs: 0, jsSeconds: 0, pySeconds: 0 };
  for (const f of readdirSync(set).filter((n) => n.endsWith('.hea')).sort()) {
    if (!existsSync(join(set, f.replace('.hea', '.dat')))) {
      t.noSignal++;
      continue;
    }
    const { int16, fs } = readWfdb(join(set, f), 1),
      t0 = performance.now(),
      { windows: js, beats } = detect(Float64Array.from(int16, (v) => v / 1000), fs),
      t1 = performance.now(),
      r = spawnSync('python3', ['-B', row, '--tool', tool, '--fs', String(fs)], { input: Buffer.from(int16.buffer, int16.byteOffset, int16.byteLength), maxBuffer: 1 << 28 });
    t.jsSeconds += (t1 - t0) / 1000;
    t.pySeconds += (performance.now() - t1) / 1000;
    if (r.status !== 0) throw new Error('the original gives no answer');
    const py = JSON.parse(r.stdout);
    let d = Math.abs(py.n - js.length);
    for (let i = 0; i < Math.min(py.n, js.length); i++) {
      const gap = 1000 * Math.max(Math.abs(js[i].t0 - py.t0[i]), Math.abs(js[i].t1 - py.t1[i]));
      t.largestTimeDifferenceMs = Math.max(t.largestTimeDifferenceMs, gap);
      if (js[i].af !== (py.af[i] === 1) || gap > 0.001) d++;
    }
    t.records++;
    t.beats += py.beats.length;
    const here = new Set(beats),
      there = new Set(py.beats);
    t.beatsThatDiffer += beats.filter((b) => !there.has(b)).length + py.beats.filter((b) => !here.has(b)).length;
    t.windows += py.n;
    t.fibrillation += py.af.filter((v) => v === 1).length;
    t.windowsThatDiffer += d;
    if (d) t.recordsThatDiffer++;
  }
  bad += t.windowsThatDiffer + t.beatsThatDiffer + (t.windows ? 0 : 1);
  console.log(JSON.stringify({ set: set.split('/').filter(Boolean).at(-1), ...t }));
}
process.exit(bad ? 1 : 0);
