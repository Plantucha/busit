// Copyright 2026 Michal Planicka
// SPDX-License-Identifier: Apache-2.0
/*
 * compare.mjs — the two comparison rows of design 3. Neither can enter the rule.
 *
 *   busit011   the public Busit: rule-2.json, busit2.mjs and the detector copy of the public directory.
 *              Versions 0.1.1 and 0.1.2 have the same rule and the same detector.
 *   tenhz      tenhz-af at commit 30b7651e, MIT licence, through tenhz/row.py.
 *
 * Both give { verdict, se: [hits, windows], sp: [hits, windows] }, or { refused }.
 */
import { spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
export const PATHS = { busit: '/srv/data/busit-public', tenhz: '/srv/data/tenhz-af' };

const count = (wins) => {
  const n = (c, f) => wins.filter((w) => w.cls === c && f(w)).length;
  return { se: [n('AF', (w) => w.af), n('AF', () => true)], sp: [n('nonAF', (w) => !w.af), n('nonAF', () => true)] };
};

export async function makeComparer(paths = PATHS) {
  const at = (f) => import(pathToFileURL(join(paths.busit, f)).href);
  const { loadFrozen, verdictOf } = await at('run.mjs'),
    { rule, windowsOf, decide } = await loadFrozen(),
    S = await at('vendor/tools/af-screen-rhythm-study.mjs');
  const ctx = S.makeStudyRealm(),
    box = S.installCapture(ctx);
  return {
    busit011(x, fs, segs = []) {
      let run;
      try {
        run = S.runPipeline(ctx, box, x, fs);
      } catch (e) {
        return { refused: e.message };
      }
      if (!run.cap) return { refused: run.why };
      const w = windowsOf(run.cap, segs, run.cap.af),
        scored = w.wins.filter((z) => z.f).map((z) => ({ cls: z.cls, af: decide(z.f, rule) }));
      if (!w.consistent) return { refused: 'the windows do not agree with the vendored screen' };
      if (!scored.length) return { verdict: 'insufficient', ...count([]) };
      return { verdict: verdictOf(scored.filter((z) => z.af).length, scored.length).verdict, ...count(scored) };
    },
    /** A record reads possible-af when 30 % of its analysed time or more is fibrillation, the cut of Busit. */
    tenhz(x, fs, segs = []) {
      const r = spawnSync('python3', ['-B', join(HERE, 'tenhz/row.py'), '--tool', paths.tenhz, '--fs', String(fs)], { input: Buffer.from(x.buffer, x.byteOffset, x.byteLength), maxBuffer: 1 << 28 });
      if (r.status !== 0) return { refused: 'tenhz: ' + String(r.stderr || r.error).trim().split('\n').pop() };
      const o = JSON.parse(r.stdout);
      if (!o.n) return { verdict: 'insufficient', ...count([]) };
      const wins = o.af.map((v, i) => ({ af: v === 1, cls: S.classifySpan(segs, Math.round(o.t0[i] * fs), Math.round(o.t1[i] * fs)) }));
      return { verdict: o.burden >= 0.3 ? 'possible-af' : 'below the cut', burden: o.burden, ...count(wins) };
    }
  };
}

/** One comparison row over the records that hold `cmp[name]`. Refused records stay outside the rates. */
export function summary(rows, name) {
  const out = {};
  for (const r of rows) {
    const c = r.cmp && r.cmp[name];
    if (!c) continue;
    const o = (out[r.set] ??= { people: 0, alarms: 0, refused: 0, insufficient: 0, se: [0, 0], sp: [0, 0], z: [0, 0] });
    if (c.refused) o.refused++;
    else if (c.verdict === 'insufficient') o.insufficient++;
    else {
      o.people++;
      const hit = c.verdict === 'possible-af';
      if (hit) o.alarms++;
      for (const k of ['se', 'sp']) for (const i of [0, 1]) o[k][i] += c[k][i];
      if (r.cls === 'Z') {
        o.z[1]++;
        if (hit) o.z[0]++;
      }
    }
  }
  return out;
}
