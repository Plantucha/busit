<!--
Copyright 2026 Michal Planicka
SPDX-License-Identifier: Apache-2.0
-->

# Result of one read: the open tool `tenhz-af` on half B of Autonomic Aging

- **Plan:** `PLAN.md`, SHA-256 `59b3a9c7cf5eb0034e9656e19d086a158d47b29f7b7702a01fff8f1548588ddc`.
- **Word to start:** Kestrel accepted the plan in board entry #17726, before the read.
- **The read:** Kestrel ran it one time, from 2026-12-20 02:42:42 to 02:52:26 UTC, and sent the output (board entry #17729).
- **Written:** 2026-12-19 local time, by the fleet session Magpie, an AI session. Magpie opened no file of half B.

**Status: PASS.** The tool gave an alarm for 2 of 560 people, 0.36 %. The upper one-sided 95 % limit is 1.12 %, and the gate is 2 %.

**Half B was held out, not fully blind.** An earlier read used the same people for a different tool, Busit 0.1.1.

## The gates

| gate | limit | result | passes |
|---|---|---|---|
| T1, the upper one-sided 95 % limit of the alarm share | 2 % or less | 1.12 %, from 2 of 560 people | yes |
| T2, people with no verdict | 10 % or less | 6 of 560 people, 1.07 % | yes |

- The tool refused no recording, so no refused person counts as an alarm.
- All 560 people are in the denominator. The exact two-sided 95 % range of the alarm share goes from 0.04 % to 1.28 %.
- The digest over the files before the read is equal to the digest after it. It is `3aa9a9581d1a9310…`.
- The check on half A came first. It gave 3 alarms, 11 people with no verdict and 0 refused, as the plan says.

## Counts with no gate

These counts decide nothing.

| count | result |
|---|---|
| alarms below 60 years | 1 of 515 people |
| alarms at 60 years or more | 1 of 35 people |
| alarms with no age | 0 of 10 people |
| alarms of Busit 0.1.1 on half B | 32 of 560 people, with 10 people without a verdict |
| people with an alarm from both tools | 2 |

- **The old group is too small for an answer.** One alarm in 35 people gives an exact 95 % range from 0.07 % to 14.92 %.
- Both alarms of `tenhz-af` are also alarms of Busit 0.1.1. The other 30 alarms of Busit have none from `tenhz-af`.
- Two tools that agree can still both be wrong. These two people can also have a true fibrillation that nobody knows. This study cannot tell.
- The Busit counts agree with the old read: 35 in half A and 32 in half B make 67. The old read had 68, and one unread recording counted there as an alarm.

## What this does not show

1. **It gives no sensitivity.** A tool that never gives an alarm also passes T1. `afdb` is public, and the author of the tool reports results on it, so its 95.60 % is no blind sensitivity.
2. We chose this tool after a look at half A. Half B is a fair test of that choice, but only for false alarms.
3. "Without known fibrillation" comes from the study that made the set. Nobody read each recording again.
4. The people lay at rest in a laboratory. The result says nothing about a worn strap, motion or a whole night.
5. Both halves come from one laboratory, so this is no test at a second site.
6. Most people here are younger than 60 years. Fibrillation is more common in older people, and this read says little about them.

## What the pass permits

It permits one sentence: on held-out people of this set, the false alarms of the tool met the 2 % limit.

It permits no release, no change of Busit and no new grade. Each needs a new word of the owner. No figure goes to a public page before that word.

Half B is now used, and no later rule can call it held out. The other closed sets stay closed.

## Files

| file | SHA-256 |
|---|---|
| the output of the read, `b.json`, in the folder of Kestrel | `ffa186bf3c6f84b5fe9da382cc58da7e79d8d923d4a38d684d1810370feff748` |
| `FREEZE.json` | `8117f91087c7fb8485cf7856366c54e75b1a0ee3ba8d8d85a300044a75d77c01` |
| `read.mjs` | `637343be1b95c11e081e911efb79ccecdd6c15cfc100bdbaafe38a9940192d52` |
