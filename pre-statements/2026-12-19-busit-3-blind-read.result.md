<!--
Copyright 2026 Michal Planicka
SPDX-License-Identifier: Apache-2.0
-->

# Result of one blind read: the open tool `tenhz-af` on CPSC2021

- **Plan:** `PLAN.md`, SHA-256 `3ff5eaa6ef5c5801…`, with `PLAN.note-1.md` on the form check.
- **Word to start:** Kestrel accepted the plan in board entry #17746. The note came before the read, in #17748.
- **The read:** Kestrel ran it one time, from 2026-12-20 03:40:24 to 03:54:17 UTC, and sent the output (board entry #17750).
- **Written:** 2026-12-19 local time, by the fleet session Magpie, an AI session. Magpie opened no file of the set.

**Status: PASS.** The tool found a mean share of 96.94 % of the fibrillation windows, over 42 patients. The lower limit is 92.13 %, and the gate is 80 %. It gave an alarm in 0 of 51 patients without fibrillation or flutter.

**The read was blind, as far as the public record shows.** The paper of the tool is in preparation, so I cannot see each test of its author.

## The gates

| gate | limit | result | passes |
|---|---|---|---|
| C1, the lower limit of the mean share over patients | 80 % or more | 92.13 %, from 42 patients | yes |
| C2, the upper one-sided 95 % limit of the alarm share | 15 % or less | 5.70 %, from 0 of 51 patients | yes |
| C3, patients with no window | 10 % or less | 0 of 105 patients | yes |

- The mean share in C1 is 96.94 %. That is not below the 85 % that gate A1 of design 3 also asked for.
- The run refused 0 of 1425 recordings.
- The digest over the files before the read is equal to the digest after it. It is `ed808d85e8d3e51d…`.

## The patients, and who is not in a gate

| group | patients |
|---|---|
| all | 105 |
| with a fibrillation mark | 53 |
| of these, in C1 | 42 |
| of these, with too little fibrillation for C1 | 11 |
| with a flutter mark | 2 |
| without fibrillation and flutter, in C2 | 51 |

- **11 of the 53 fibrillation patients have too little fibrillation for C1.** Their labels have no room for 10 windows of 64 beats. So C1 says nothing about patients with short episodes only.
- **The plan expected 49 patients with fibrillation and 56 without.** Those numbers come from the public page. The marks give 53 with fibrillation, and 52 without it. One of the 52 has flutter. The plan lets the marks decide, and I cannot explain the difference.
- **11 recordings are absent.** The file `RECORDS` of the set names 1436 recordings, and the publisher supplies 1425. The 11 belong to 2 patients, who stay in the read with their other recordings. Nobody here knows what the 11 hold.

## Counts with no gate

These counts decide nothing.

| count | result |
|---|---|
| middle share in C1 | 100 % |
| patients of C1 below 50 % | 1 of 42 |
| mean share, persistent fibrillation in all recordings | 96.39 %, 29 patients |
| mean share, the other patients of C1 | 98.19 %, 13 patients |
| alarms in patients with 30 % or more fibrillation in the labels | 37 of 38 |
| mean share with flutter counted as fibrillation | 96.90 %, 42 patients |

| windows, pooled | marked as fibrillation | all |
|---|---|---|
| fibrillation | 11340 | 11426 |
| flutter | 11 | 13 |
| another rhythm, in patients without fibrillation and flutter | 402 | 17052 |
| another rhythm, in patients with fibrillation | 16 | 2717 |

- **The tool marked 402 of 17052 other-rhythm windows in patients without fibrillation, 2.36 %.** So it does make false marks there. No patient reached the 30 % that gives an alarm.
- The output does not say how many patients share these 402 windows. Windows of one patient are alike, so the 2.36 % has no limit here.
- The tool gave no alarm in one of the 38 patients with much fibrillation. One patient of C1 is below 50 %. The output does not say if this is the same patient.
- The 13 flutter windows are too few for an answer about flutter.
- 662 windows lie over two rhythms. No gate uses them.

## What this does not show

1. The patients without fibrillation are not healthy people. No alarm in 51 patients still permits a true alarm share of up to 5.70 %.
2. The recordings are cuts from longer records of a Holter or a worn device. The middle one lasts 556 seconds. The result says nothing about a whole night on a strap.
3. The public texts give no ages, so the result has no age groups.
4. The labels come from the makers of the set. Nobody read them again here.
5. The share of fibrillation patients is high by design. So the read gives no predictive value for a public screen.
6. Four recordings have a disturbance beyond 32 mV, and one has a late mark. They stayed in the read, as note 1 says.
7. C1 counts windows that lie fully in fibrillation. The 662 mixed windows show that starts and ends of episodes are outside this result.

## Together with the read of half B

Half B gave 2 alarms in 560 people without known fibrillation. This read adds the sensitivity that half B could not give. The two sets have different people and recorders, so no one figure joins them.

## What the pass permits

It permits one sentence in our notes: on this set, the tool met its limits for found fibrillation and for false alarms.

It permits no release, no change of Busit and no new grade. Each needs a new word of the owner. No figure goes to a public page before that word.

CPSC2021 is now used. Nobody reads it again, and no later rule can call it held out. SHDB-AF and the blind POPANE studies stay closed.

## Files

| file | SHA-256 |
|---|---|
| the output of the read, `read.json`, in the folder of Kestrel | `9fe870425541bcb71e9e412348450fd360b099e98265a7fc38e4473c6388db1d` |
| `FREEZE.json` | `3f947efdf23eda6786c7d2c7e7cdddc18e360378a70d84b4c0f8f6ce96353b98` |
| `cpsc.mjs` | `f8bbe18bd9f54a975110beb4a320e556b995297112472edca9ea3486deed4f33` |
