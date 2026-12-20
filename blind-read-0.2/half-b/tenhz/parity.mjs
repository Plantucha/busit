// Copyright 2026 Michal Planicka
// SPDX-License-Identifier: Apache-2.0
/*
 * parity.mjs — does a stand-in change the output of tenhz-af? Made-up ECG only.
 *   node tenhz/parity.mjs --python /usr/bin/python3 --real numba,joblib,sklearn
 * The reference uses the real packages in one Python. The row uses the stand-ins in that same Python, and
 * again in the Python of the study.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { knownAnswers, madeUpEcg } from '../busit3.mjs';
import * as S from '../dev-vendor/tools/af-screen-rhythm-study.mjs';
const a = process.argv,
  py = a[a.indexOf('--python') + 1],
  real = a[a.indexOf('--real') + 1];
const row = new URL('row.py', import.meta.url).pathname,
  cache = mkdtempSync(join(tmpdir(), 'numba-'));
const run = (bin, x, fs, extra = []) => {
  const r = spawnSync(bin, ['-B', row, '--tool', '/srv/data/tenhz-af', '--fs', String(fs), ...extra], { input: Buffer.from(x.buffer), maxBuffer: 1 << 28, env: { ...process.env, NUMBA_CACHE_DIR: cache } });
  if (r.status !== 0) throw new Error(String(r.stderr).trim().split('\n').pop());
  return JSON.parse(r.stdout);
};
const key = (o) => JSON.stringify([o.n, o.af, o.t0, o.t1, o.burden]);
let cases = 0, windows = 0, af = 0, same = 0, study = 0;
for (const fs of [128, 200, 250, 360, 1000])
  for (const seed of [1, 2, 3])
    for (const k of knownAnswers(S.mulberry32(100 * seed + fs))) {
      const x = madeUpEcg({ ...k.ecg, fs, rnd: S.mulberry32(seed) }),
        R = run(py, x, fs, ['--real', real]),
        P = run(py, x, fs),
        Q = run('python3', x, fs);
      if (!cases) console.log('reference: ' + JSON.stringify([R.real, R.stand_ins]) + ' · row: ' + JSON.stringify(P.stand_ins));
      cases++;
      windows += R.n;
      af += R.af.filter(Boolean).length;
      if (key(R) === key(P)) same++;
      else console.log('  ✗ same Python: ' + fs + ' Hz, seed ' + seed + ', ' + k.name);
      if (key(R) === key(Q)) study++;
      else console.log('  ✗ study Python: ' + fs + ' Hz, seed ' + seed + ', ' + k.name + ' · ' + R.burden + ' against ' + Q.burden);
    }
rmSync(cache, { recursive: true });
console.log(`${cases} inputs, ${windows} windows, ${af} in fibrillation · equal in the same Python: ${same} · equal in the Python of the study: ${study}`);
process.exit(same === cases && study === cases ? 0 : 1);
