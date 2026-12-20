<!--
Copyright 2026 Michal Planicka
SPDX-License-Identifier: Apache-2.0
-->

<div align="center">

# Busit — atrial fibrillation from one ECG lead

**Version 0.2 has a new engine: the open method `tenhz-af` of Titus Jayarathna, written again in JavaScript.**

**It found 96.9 % of the fibrillation in a set that it had not seen.
It gave a false alarm for 2 of 560 people without known fibrillation.**

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25418381.svg)](https://doi.org/10.5281/zenodo.25418381)

*"Bušit" is Czech for "to pound", as a heart does.*

A byproduct project of **[Tepna](https://github.com/Plantucha/Tepna)**

</div>

**Not a medical device. A clear screen does not exclude atrial fibrillation.**

## Run it on one file

Node.js 22 or newer, with no package to install:

    node screen.mjs record.hea            # a WFDB record, format 212 or 16
    node screen.mjs signal.txt --fs 250   # one sample a line, in microvolts

`--signal N` selects a different signal of a WFDB record, and `--json` prints one line of JSON. The answer is one of three:

| answer | meaning |
|---|---|
| `possible-af` | 30 % or more of the analysed time has the fibrillation mark |
| `no-af` | less than 30 % has it. Short episodes can still be there, and the tool prints their share |
| `insufficient` | the signal has no window of 64 beats, so there is no share |

The tool needs no annotation file. A line of a text file that is not a number stops the tool. In a WFDB record with absent samples,
the tool reads the longest stretch without one. It prints how many hours it read.

## What the engine does

It is a formula with published numbers. It is not a neural network.

1. It finds the beats with the detector TiTen, on a signal of 10 pairs of numbers a second.
2. It takes windows of 64 beats and measures five things on the beat intervals.
3. It also measures how constant the time before each beat is. A normal heart has a P wave there, and fibrillation has none.
4. It gives less weight to the timing when the signal is noisy.
5. It smooths the decisions of neighbour windows.

The author of `tenhz-af` fitted its numbers on the MIT-BIH Arrhythmia Database only. The author selected the features and some
settings with other sets in view, as `model.json` says. Busit changes none of them. The [model card](model-cards/busit.md) has the details.

## Version 0.1 and version 0.2

| what | 0.1 | 0.2 |
|---|---|---|
| false alarms, the same 560 people | 32 (5.7 %) | **2 (0.36 %)** |
| fibrillation windows found in `afdb`, an open set | 88.3 % | **95.6 %** |
| the one blind read of sensitivity | 89.1 %, LTAFDB | 96.9 %, CPSC2021 |

The two blind reads used different sets, so their difference is no measure of the gain. `afdb` is no blind set for either version. It
helped to select the rule of 0.1. The author of `tenhz-af` reports results on it, and we looked at it before we chose this engine.

The old rule is still here, with no change: `run.mjs`, its [README](README-0.1.md) and its [model card](model-cards/busit-0.1.md).

## The two reads of version 0.2

Each read had a stamped plan. A session that did not write the plan ran it one time.

| read | gate | result | met |
|---|---|---|---|
| CPSC2021, 42 patients with fibrillation | mean share found, lower limit 80 % | 96.94 %, lower limit 92.13 % | yes |
| CPSC2021, 51 patients without fibrillation or flutter | alarms, upper limit 15 % | 0 of 51, upper limit 5.70 % | yes |
| Autonomic Aging, half B, 560 people | alarms, upper limit 2 % | 2 of 560, upper limit 1.12 % | yes |
| Autonomic Aging, half B, 560 people | no verdict, 10 % or less | 6 of 560 | yes |

- **Half B was held out, not fully blind.** The false-alarm study of version 0.1 had read the same people.
- **The reads used the original Python program.** The JavaScript port came after them. [`tests/parity.mjs`](tests/parity.mjs) compares
  the two on open sets, and the next section has the result.

The texts: blind read [plan](pre-statements/2026-12-19-busit-3-blind-read.md), [note](pre-statements/2026-12-19-busit-3-blind-read.note-1.md),
[result](pre-statements/2026-12-19-busit-3-blind-read.result.md). False alarms [plan](pre-statements/2026-12-19-busit-3-false-alarms.md),
[note](pre-statements/2026-12-19-busit-3-false-alarms.note-1.md), [result](pre-statements/2026-12-19-busit-3-false-alarms.result.md).

## Is the port the same as the original?

Yes, on each window that we compared. Both programs read the same signal, and each window must have the same decision and the same
times. The times can differ by 0.6 ms, because the original prints them in whole milliseconds.

| open set | records | windows | windows that differ |
|---|---|---|---|
| `mitdb` | 48 | 1,682 | 0 |
| `afdb` | 23 | 17,237 | 0 |
| `nsrdb` | 18 | 27,135 | 0 |
| Autonomic Aging, half A | 560 | 10,542 | 0 |
| all | 649 | 56,596 | **0** |

The port did not run on the two sets of the reads, because each plan permitted one read.

## Weak points

**Made-up heartbeats** show where each version can fail. No person is in these tables, and the signal is clean. `node tests/made-up-limits.mjs`
prints them in full, and `--old` prints those of version 0.1. Each cell has the records of 20 that read `possible-af`.

Random intervals with no P wave, as in fibrillation. More is better:

| beats per minute | spread | 0.1 | 0.2 |
|---|---|---|---|
| 75 | 0.12 | 20 | **2** |
| 75 | 0.16 | 20 | 19 |
| 100 | 0.12 | 17 | 20 |
| 120 | 0.12 | 3 | 20 |
| 150 | 0.12 | 0 | 20 |
| 150 | 0.20 | 15 | 20 |

A regular heart with deep breathing. Less is better:

| beats per minute | swing | 0.1 | 0.2 |
|---|---|---|---|
| 55 | 300 ms | 19 | 0 |
| 65 | 240 ms | 20 | 0 |
| 75 | 300 ms | 20 | 0 |
| 90 | 240 ms | 20 | 0 |
| 90 | 300 ms | 19 | **18** |

- **Version 0.2 can miss slow fibrillation with almost even beats.** Version 0.1 found those records. This is the one point where the new
  engine is worse.
- **A very large breathing swing at 90 beats per minute still gives a false alarm.**
- **A record with little fibrillation reads `no-af`.** The cut is 30 % of the time.
- **Flutter has no answer.** The blind read had 13 windows of it.
- **No set comes from a chest strap,** and no set is a whole night of a healthy person at home.
- **One author made Busit,** with sessions of one AI assistant. No second group has repeated it.

## What is in this repository

| path | content |
|---|---|
| `screen.mjs` | version 0.2 on one file |
| `engine3.mjs` | the engine: the port of `tenhz-af` v2.2 |
| `third-party/tenhz-af/` | the numbers and the licence of the original, with no change |
| `run.mjs`, `busit2.mjs`, `rule-2.json`, `vendor/` | version 0.1, with no change. `screen.mjs` takes its file readers from here |
| `busit.mjs`, `rule.json` | the first design, which ended at its fit |
| `pre-statements/` | the plans, the notes and the results, with their time stamps |
| `blind-read-0.2/` | the programs of the two reads of version 0.2 |
| `blind-read/`, `false-alarm/`, `fit-logs/`, `explore/` | the studies of version 0.1 |
| `tests/` | the comparison with the original, the tables of the weak points, and a test of the old features |
| `FROZEN.sha256` | the SHA-256 of each file that must not change |

No ECG signal and no annotation file is here. [`ATTRIBUTION.md`](ATTRIBUTION.md) names the sources.

## Check it

    npm test

All tests run on made-up input. [`REPLICATION.md`](REPLICATION.md) has the commands for the stamps and the studies.

## Cite and licence

[`CITATION.cff`](CITATION.cff) has the citation. **Please cite `tenhz-af` too: the method is the work of its author.** The code and the texts of
Busit are under [Apache-2.0](LICENSE). The files in `third-party/tenhz-af/` are under the [MIT licence](third-party/tenhz-af/LICENSE). The ECG
sets stay under their own licence, which is in [`ATTRIBUTION.md`](ATTRIBUTION.md).
