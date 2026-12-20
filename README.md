<!--
Copyright 2026 Michal Planicka
SPDX-License-Identifier: Apache-2.0
-->

<div align="center">

# Busit — atrial fibrillation from one ECG lead

**Version 0.2 has a new engine: the open method `tenhz-af` of Titus Jayarathna, written again in JavaScript.**

**Version 0.3 keeps that engine. It adds an answer for short episodes, and it refuses a signal with too few beats.**

**In one blind read, the original program found 96.9 % of the fibrillation windows, as a mean over 42 patients.
In one held-out read, it gave a false alarm for 2 of 560 people without known fibrillation.**

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25418381.svg)](https://doi.org/10.5281/zenodo.25418381)

*"Bušit" is Czech for "to pound", as a heart does.*

A byproduct project of **[Tepna](https://github.com/Plantucha/Tepna)**

</div>

**Not a medical device. A clear screen does not exclude atrial fibrillation.**

## Run it on one file

Node.js 22 or newer, with no package to install:

    node screen.mjs record.hea            # a WFDB record, format 212 or 16
    node screen.mjs signal.txt --fs 250   # one sample a line, in microvolts

`--signal N` selects a different signal of a WFDB record, and `--json` prints one line of JSON. The answer is one of four:

| answer | meaning |
|---|---|
| `possible-af` | 30 % or more of the analysed time has the fibrillation mark |
| `short-episode` | less than 30 % has it, but 5 or more marked windows come one after the other. The tool prints the start and the length of each episode |
| `no-af` | less than 30 % has it, and no episode has 5 windows. Shorter episodes can still be there, and the tool prints the share |
| `insufficient` | the signal has no window of 64 beats, or beats are in less than half of it and the tool found no fibrillation |

The tool needs no annotation file. A line of a text file that is not a number stops the tool. In a WFDB record with absent samples,
the tool reads the longest stretch without one. It prints how many hours it read.

## What the engine does

It is a formula with published numbers. It is not a neural network.

1. It finds the beats with the detector TiTen, on a signal of 10 numbers a second. Each 0.2 s gives its minimum and its maximum.
2. It takes windows of 64 beats and measures five things on the beat intervals.
3. It also measures how constant the time before each beat is. A normal heart has a P wave there, and fibrillation has none.
4. It gives less weight to the timing when the signal is noisy.
5. It smooths the decisions of neighbour windows.

The author of `tenhz-af` fitted its numbers on the MIT-BIH Arrhythmia Database. The noise estimate also used
the added noise of the MIT-BIH Noise Stress Test Database. The author selected the features and some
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

## What version 0.3 adds

No blind read has tested these two rules. Their numbers come from the open sets on which we selected them.

`node tests/open-sets.mjs` makes the numbers again, and [`tests/open-sets.result.json`](tests/open-sets.result.json) has our run.

**Short episodes.** Five windows are 320 beats. That is 2.1 minutes at 150 beats per minute, and 5.3 minutes at 60.

| open records, signal 1 | records | `possible-af` | `short-episode` | `no-af` | `insufficient` |
|---|---|---|---|---|---|
| fibrillation or flutter in the labels, share under the 30 % cut, signal readable | 13 | 0 | **9** | 4 | 0 |
| no such label: `mitdb`, `nsrdb` and half A, 624 hours | 618 | **4** | **0** | 610 | 4 |

- **The false answers of the whole tool in the second row are 4, not 0.** They are `possible-af`: 2 in `mitdb` and 2 in half A. Of the 624
  hours, 55 have no beats.
- **We selected the length of 5 on these same records.** With 4 windows, the tool found 10 of the 13, and one more record of the second row had
  a false run.
- **The result depends on the lead and on the start.** On the lead of the false-alarm read, 1 of the 560 people of half A reads
  `short-episode`. When each `nsrdb` record starts 1 hour later, 2 of the 18 healthy people read it. Starts at 1 s, 10 s, 10 minutes and
  2 hours gave none.
- **In one of these two people, a shift of 1 second changes the answer.** A second session of the assistant found this.
- **The 2 of 560 of half B says nothing about `short-episode`.** That read counted only `possible-af`.
- **One of the 9 records is weak.** In `04015`, 29 %, 4 % and 0 % of its three episodes are inside a label. In the other 8 records it is 81 % or more.
- **The labelled records have false runs too.** A run of 5 windows that touches no label came 0.71 times in 100 hours outside the labels.

In the 4 other records of the first row, the longest labelled episode has 154 seconds or less.

**Too few beats.** Record `07162` of `afdb` has fibrillation for its whole 10 hours. Its signal 1 is very small, and the engine found beats in
only 2.9 % of it. Version 0.2 read `no-af` there, which is false comfort. Version 0.3 reads `insufficient` and tells you to try another
signal.

On signal 2, each of the 626 windows has the mark. In the open sets, this rule changed two answers: `07162` and one person of half A.

## The two reads of version 0.2

Each read had a stamped plan. A session that did not write the plan ran it one time.

| read | gate | result | met |
|---|---|---|---|
| CPSC2021, 42 of the 53 patients with fibrillation | mean share found, lower limit 80 % | 96.94 %, lower limit 92.13 % | yes |
| CPSC2021, 51 patients without fibrillation or flutter | alarms, upper limit 15 % | 0 of 51, upper limit 5.70 % | yes |
| Autonomic Aging, half B, 560 people | alarms, upper limit 2 % | 2 of 560, upper limit 1.12 % | yes |
| Autonomic Aging, half B, 560 people | no verdict, 10 % or less | 6 of 560 | yes |

- **Half B was held out, not fully blind.** The false-alarm study of version 0.1 had read the same people.
- **11 of the 53 patients with fibrillation are in no sensitivity figure.** They had too little fibrillation for it.
- **The reads used the original Python program.** They did not test `screen.mjs`, its file reader or its choice of a lead. The JavaScript port
  came after them. [`tests/parity.mjs`](tests/parity.mjs) compares
  the two on open sets, and the next section has the result.

The texts: blind read [plan](pre-statements/2026-12-19-busit-3-blind-read.md), [note](pre-statements/2026-12-19-busit-3-blind-read.note-1.md),
[result](pre-statements/2026-12-19-busit-3-blind-read.result.md). False alarms [plan](pre-statements/2026-12-19-busit-3-false-alarms.md),
[note](pre-statements/2026-12-19-busit-3-false-alarms.note-1.md), [result](pre-statements/2026-12-19-busit-3-false-alarms.result.md).

## Is the port the same as the original?

Yes, on each window that we compared. Both programs read the same signal, and each beat and each window must be equal.

| open set, signal 1 | records | beats | windows | beats or windows that differ |
|---|---|---|---|---|
| `mitdb` | 48 | 109,168 | 1,682 | 0 |
| `afdb` | 23 | 1,103,971 | 17,237 | 0 |
| `nsrdb` | 18 | 1,737,334 | 27,135 | 0 |
| Autonomic Aging, half A | 560 | 681,974 | 10,383 | 0 |
| all | 649 | 3,632,447 | 56,437 | **0** |

A second session of the assistant made its own comparison and found the same. It also tried 1,077 made-up records with damage or an odd
rate. Windows differed in 33 of them, all with a flat or constant stretch or other damage. The port refuses a sample that is not a number, and the original continues.

The port did not run on the two sets of the reads, because each plan permitted one read.

## Weak points

**Made-up heartbeats** show where each version can fail. No person is in these tables, and the signal is clean. `node tests/made-up-limits.mjs`
prints them in full, and `--old` prints those of version 0.1. Each cell has the records of 20 that read `possible-af`.

Random intervals with no P wave and with small irregular waves between the beats, as in fibrillation. More is better:

| beats per minute | spread | 0.1 | 0.2 |
|---|---|---|---|
| 75 | 0.12 | 20 | 20 |
| 100 | 0.12 | 16 | 20 |
| 120 | 0.12 | 2 | 20 |
| 150 | 0.12 | 0 | 20 |
| 150 | 0.20 | 13 | 20 |

The small waves matter. With a flat line between the beats, version 0.2 sees a steady wave where none is, and it finds only 2 of 20
records at 75 beats per minute with the spread 0.12. A real recording with no visible waves can do the same.

A regular heart with deep breathing. Less is better:

| beats per minute | swing | 0.1 | 0.2 |
|---|---|---|---|
| 55 | 300 ms | 19 | 0 |
| 65 | 240 ms | 20 | 0 |
| 75 | 300 ms | 20 | 0 |
| 90 | 240 ms | 20 | 0 |
| 90 | 300 ms | 19 | **18** |

- **Slow fibrillation with almost even beats has little evidence.** In `afdb` and `mitdb`, 867 windows have fibrillation under 80 beats per
  minute. Only 4 of them have a spread under 0.14, and version 0.2 found 3.
- **A very large breathing swing at 90 beats per minute still gives a false alarm.**
- **The lead matters.** The false-alarm read used the second ECG signal at 250 Hz. `screen.mjs` takes signal 1 at its own rate. On half A, 11 of 560
  answers of version 0.3 differ between the two. The alarms are 3 on the path of the read, and 2 on the default path.
- **An absent sample can remove a large part of a record.** The tool reads only the longest part with no absent sample, as in the read of
  CPSC2021. It prints a warning.
- **A long stretch with no beats counts as time with no fibrillation.** It can hide an alarm. The tool prints how much of the signal
  has beats. It prints a warning when more than 1 minute or more than 5 % has none. It reads `insufficient` only when beats are in less than half of the signal.
- **The figure of 95.6 % in `afdb` counts only the windows that the engine made.** In signal 1 of `07162` it made 24 windows in 10 hours, so
  almost all of that fibrillation is outside the figure.
- **Noise can look like fibrillation.** We added made-up bursts of noise, about one each second, to the first hour of the 18 healthy records of
  `nsrdb`. Then 5 read `possible-af` and 1 read `short-episode`. Bursts with no heartbeat at all read `possible-af` in 20 of 20 records.
- **Strong noise can hide that a record is unreadable.** We added strong noise to healthy records, so that 40 % or more of the beats were
  wrong. Of 1,391 such versions, 1,327 read `no-af` (95 %). **Do not trust a `no-af` from a very noisy record. Look at the signal first.**
- **Frequent extra beats can give a false alarm.** The records 200 and 208 of `mitdb` have many extra beats and no fibrillation label. Both read
  `possible-af`.
- **A very small signal gets no amplification.** On made-up noise, amplification gave false alarms.
- **A record with only episodes under 5 windows reads `no-af`.** Of the 13 open records with little fibrillation or flutter, the tool missed 4.
- **Flutter has no answer.** The blind read had 13 windows of it.
- **No set comes from a chest strap,** and no set is a whole night of a healthy person at home.
- **One author made Busit,** with sessions of one AI assistant. No second group has repeated it.

## What is in this repository

| path | content |
|---|---|
| `screen.mjs` | version 0.3 on one file |
| `engine3.mjs` | the engine: the port of `tenhz-af` v2.2 |
| `third-party/tenhz-af/` | the numbers and the licence of the original, with no change |
| `run.mjs`, `busit2.mjs`, `rule-2.json`, `vendor/` | version 0.1, with no change. `screen.mjs` takes its file readers from here |
| `busit.mjs`, `rule.json` | the first design, which ended at its fit |
| `pre-statements/` | the plans, the notes and the results, with their time stamps |
| `blind-read-0.2/` | the programs of the two reads of version 0.2 |
| `blind-read/`, `false-alarm/`, `fit-logs/`, `explore/` | the studies of version 0.1 |
| `tests/` | the comparison with the original, the numbers of version 0.3, the tables of the weak points, and a test of the old features |
| `FROZEN.sha256` | the SHA-256 of each file that must not change |

No ECG signal and no annotation file is here. [`ATTRIBUTION.md`](ATTRIBUTION.md) names the sources.

## Check it

    npm test

All tests run on made-up input. [`REPLICATION.md`](REPLICATION.md) has the commands for the stamps and the studies.

## Cite and licence

[`CITATION.cff`](CITATION.cff) has the citation. **Please cite `tenhz-af` too: the method is the work of its author.** The code and the texts of
Busit are under [Apache-2.0](LICENSE). The files in `third-party/tenhz-af/` are under the [MIT licence](third-party/tenhz-af/LICENSE). The ECG
sets stay under their own licence, which is in [`ATTRIBUTION.md`](ATTRIBUTION.md).
