<!--
Copyright 2026 Michal Planicka
SPDX-License-Identifier: Apache-2.0
-->

# Model card: Busit 0.3

**Not a medical device. The tool does not diagnose, and a clear screen does not exclude atrial fibrillation.**

| | |
|---|---|
| **Predicts** | For a window of 64 beats: fibrillation or not. For a record: `possible-af`, `short-episode`, `no-af` or `insufficient` |
| **Needs** | One ECG lead in microvolts, at 100 Hz or more |
| **Engine** | `tenhz-af` v2.2 of Titus Jayarathna, commit `30b7651e`, as a JavaScript port |
| **Settings from** | The MIT-BIH Arrhythmia Database, with the noise of the MIT-BIH Noise Stress Test Database, by the author of `tenhz-af`, who selected the features with other sets in view. Busit fitted nothing |
| **Record cut** | 30 % of the analysed time, with no rounding before the cut. It is the cut of Busit 0.1 |
| **Added in 0.3** | `short-episode`: 5 or more marked windows in a row, under the cut. `insufficient`: beats in less than half of the signal, with no fibrillation found. The engine is that of 0.2 |
| **Tested on** | CPSC2021 1.0.0, 105 patients, one read. Half B of Autonomic Aging 1.0.0, 560 people, one read |
| **Files** | `screen.mjs`, `engine3.mjs`, `third-party/tenhz-af/` |

## Limits

1. **The tested program was the original in Python.** The port, its file reader and its choice of a lead came after the reads. The port gave the same beats and windows on each open set that we
   compared, and the [README](../README.md#is-the-port-the-same-as-the-original) has the counts.
2. **It can miss slow fibrillation with almost even beats and no visible small waves.** On made-up ECG at 75 beats per minute with a spread
   of 0.12 and a flat line between the beats, it read `possible-af` for 2 of 20 records. With small waves it was 20 of 20.
3. **A very large breathing swing can give a false alarm.** On made-up ECG at 90 beats per minute with a swing of 300 ms, it read
   `possible-af` for 18 of 20 records.
4. **It does make false marks.** In CPSC2021 it marked 402 of 17,052 windows in patients without fibrillation and flutter. No patient reached 30 %.
5. **The answer `short-episode` has no blind test.** On the open sets, it found 9 of 13 records with little fibrillation or flutter, and it gave no
   false `short-episode` in 618 records without such a label. We selected its length on those same records. With another start, 2 of 18 healthy people read
   `short-episode`. The 2 of 560 of half B says nothing about this answer. The blind sensitivity says nothing about short episodes.
6. **It does not find the edges of an episode.** A window has 64 beats, and the engine smooths over neighbour windows.
7. **Flutter has no answer.** The read had 13 flutter windows, and the engine marked 11 of them.
8. **The people of the false-alarm read were mostly young and at rest.** 35 of the 560 were 60 years or older. A worn strap, motion and a
   whole night have no test.
9. **Half B was held out, not fully blind.** An earlier study had read the same people with the old rule.
10. **Gaps can change the answer.** The tool reads the longest part with no absent sample, and a long stretch with no beats counts as time
    with no fibrillation. It prints a warning for each, also when the record ends
    without beats. It reads `insufficient` only when beats are in less than half of the signal.
11. **The lead matters.** On half A, 11 of 560 answers of version 0.3 differ between signal 1 and the lead of the read. In record `07162` of `afdb`, signal 1 is too small for
    the beat finder, and signal 2 gives the right answer.
12. **Noise and extra beats can give a false alarm.** Made-up bursts of noise on 18 healthy records gave 5 `possible-af` and 1 `short-episode`. Bursts with no
    heartbeat read `possible-af` in 20 of 20 records. The records 200 and 208 of `mitdb` have many extra beats, and both read `possible-af`.

## Figures

| quantity | result |
|---|---|
| mean share of the fibrillation windows found, 42 patients of CPSC2021 | 96.94 %, lower limit 92.13 % |
| alarms in patients of CPSC2021 with 30 % fibrillation or more | 37 of 38 |
| alarms in patients of CPSC2021 without fibrillation or flutter | 0 of 51, upper limit 5.70 % |
| alarms in half B of Autonomic Aging | 2 of 560, upper limit 1.12 % |
| people of half B with no verdict | 6 of 560 |

The lower limit comes from the bootstrap in the plan. The upper limits are exact, one-sided, at 95 %.

Development figures, with no gate: in `afdb`, a sensitivity of 95.60 % and a specificity of 99.57 % over the windows that the engine made. In half A of
Autonomic Aging, 3 alarms in 560 people, and 11 people with no verdict.

## Version 0.1

The old rule has its own [model card](busit-0.1.md).
