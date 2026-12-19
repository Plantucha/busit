<!--
Copyright 2026 Michal Planicka
SPDX-License-Identifier: Apache-2.0
-->

<div align="center">

# Busit — atrial fibrillation from the beats of one ECG lead

**A rule that flags fibrillation in windows of 32 beat intervals. Three open ECG sets selected its settings.
One blind read tested it on a fourth set.**

**It finds recordings with much fibrillation. It is not a general detector of the condition.**

**It also gives a false alarm for about 6 of 100 people without known fibrillation. The study of that is a FAIL.**

**It can miss fast fibrillation. Tests with made-up heartbeats show this.**

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25418381.svg)](https://doi.org/10.5281/zenodo.25418381)

*"Bušit" is Czech for "to pound", as a heart does.* Busit is a study, and the name of its rule.

A byproduct project of **[Tepna](https://github.com/Plantucha/Tepna)**

</div>

**Not a medical device. A clear screen does not exclude atrial fibrillation.**

## What the rule does

The ECG code of Tepna finds the beats, grades the signal and gives each beat a type. Busit changes only the
decision that follows.

1. It reads windows of 32 intervals. A window needs 20 or more usable intervals.
2. It takes out each interval that touches an early beat (type `S` or `V`). A beat of unknown type stays.
3. It measures two things on the intervals that stay: their spread, and the disorder of their changes.
4. It takes the mean of both over five neighbour windows. A gap in the signal stops the mean.
5. It flags the window when the spread is above 0.08 and the disorder is above 0.74. If half of the known beats
   or more are ventricular, there is no flag.
6. A record reads `possible-af` at 30 % flagged windows or more, and `occasional-irregular` at 8 % or more.

The shipped rule of Tepna counted an unknown beat as an early beat. Thus it stood down in fibrillation. That
defect started this study. The exact formulas are in the [model card](model-cards/busit.md).

## Run it on one file

Node.js 22 or newer, with no package to install:

    node run.mjs record.hea            # a WFDB record, format 212 or 16
    node run.mjs signal.txt --fs 250   # one sample a line, in microvolts

`--signal N` selects a different signal of a WFDB record, and `--json` prints one line of JSON. The tool needs no
annotation file. A line of a text file that is not a number stops the tool. It never becomes a zero.

## Two designs, one blind read

| design | what it changed | leave-one-record-out sensitivity on `afdb` | blind read |
|---|---|---|---|
| first ([plan](pre-statements/2026-12-18-busit.md), [note](pre-statements/2026-12-18-busit.note-1.md)) | an unknown beat is absent from the ectopy count, and only `V` beats are in it | 60.6 % | **none: it ended at its fit** |
| second ([plan](pre-statements/2026-12-18-busit-2.md), [note](pre-statements/2026-12-18-busit-2.note-1.md)) | the same, with intervals at `S` and `V` beats out, and a mean over neighbour windows | 88.3 % | one, with the result below |

The first design reached a fit sensitivity of 64.7 %, and the gate of the blind read was 85 %. Its blind set stayed
closed. The second design came from a look at the same fit sets. Thus its fit figures are optimistic.

## The gates of the blind read

The set is the Long Term AF Database of PhysioNet (LTAFDB): 84 long records. A session that did not build the rule
ran the frozen tool one time. The tool refused no record.

| gate | needs | result | met |
|---|---|---|---|
| B1, window sensitivity | 85 %, lower limit 80 % | 89.1 %, lower limit 84.5 % | yes |
| B2, window specificity | 90 %, lower limit 85 % | 97.8 %, lower limit 96.4 % | yes |
| B3, records with 30 % fibrillation or more that read `possible-af` | 80 % | 95.7 % (44 of 46) | yes |
| B4, gain in sensitivity over the shipped rule | lower limit above 0 | 36.2 points, lower limit 31.9 points | yes |

The lower limits come from a 95 % bootstrap over records. All four gates are met: **PASS**. The full text is the
[result](pre-statements/2026-12-18-busit-2.result.md).

## One gate that the rule misses

Tepna has an earlier study of its screen on the three fit sets, with five gates of its own. The new rule meets four
of them and **misses one**. Thus the status of that study is FAIL.

| gate | needs | new rule | met |
|---|---|---|---|
| G1, window sensitivity on `afdb` | 85 %, lower limit 80 % | 88.31 %, lower limit **79.83 %** | **no** |
| G2a, window specificity on `nsrdb` | 97 %, lower limit 95 % | 98.3 %, lower limit 96.4 % | yes |
| G2b, specificity on the non-AF windows of `afdb` | 90 %, lower limit 85 % | 98.6 %, lower limit 97.5 % | yes |
| G3a, records with no fibrillation that read `possible-af` | 5 % or less | 3.4 % (2 of 58) | yes |
| G3b, records with 30 % fibrillation or more that read `possible-af` | 80 % | 94.1 % (16 of 17) | yes |

No stamped text has these figures. [Step 5 of the replication text](REPLICATION.md#5-the-gate-that-the-rule-misses) has the command that prints them.

The lower limit of G1 is 0.17 points under its gate. These sets also selected the rule, so a met gate here is no
evidence for it.

## How often it gives a false alarm

**Busit read `possible-af` for 6.07 % of 1121 people without known atrial fibrillation.** The exact 95 % interval is 4.74 %
to 7.63 %. The plan permitted an upper limit of 2 %, and the result was 7.37 %, so the study is a **FAIL**.

The people were 18 to 92 years old. The recordings were at rest and short, 19 minutes on average. In a group where
fibrillation is rare, most alarms of this rule are false.

The data are Autonomic Aging 1.0.0. The [plan](pre-statements/2026-12-19-busit-false-alarm-study.md), its
[note](pre-statements/2026-12-19-busit-false-alarm-study.note-1.md) and the
[result](pre-statements/2026-12-19-busit-false-alarm-study.result.md) have time stamps. The rule did not change after this study.

**A later and smaller count gave fewer alarms.** The same rule read `possible-af` for 3 of 265 young people, 1.13 %. The
exact 95 % interval is 0.23 % to 3.27 %. This is a development count and not a test, and it does not change the FAIL.

These people sat still for five minutes or less. The shorter recordings, the posture and the people all differ from the
first study, so the cause of the lower share is not known. The data are studies 2 and 3 of POPANE.

## Two weak points, from made-up heartbeats

These tables came after the two blind reads. They use made-up ECG with a clean signal, and no person is in them.

**Fast fibrillation.** Each record has random intervals and no P wave. The table gives the records of 20 that read
`possible-af`. The spread is the standard deviation of the intervals as a share of their mean.

| beats per minute | spread 0.12 | spread 0.16 | spread 0.20 |
|---|---|---|---|
| 75 | 20 | 20 | 20 |
| 100 | 17 | 20 | 20 |
| 120 | 3 | 20 | 20 |
| 130 | 0 | 20 | 19 |
| 140 | 0 | 18 | 20 |
| 150 | 0 | 7 | 15 |

The rule counts changes in steps of 25 ms. At a fast rate the intervals are short, so their changes fill fewer steps. The
disorder then stays under its limit.

**Deep breathing.** Each record is a regular heart with P waves and 17 breaths per minute. The swing is the longest interval
less the shortest. A swing of 180 ms or less gave no alarm. These are the records of 20 that read `possible-af`:

| beats per minute | swing 180 ms | swing 240 ms | swing 300 ms |
|---|---|---|---|
| 55 | 0 | 0 | 19 |
| 65 | 0 | 20 | 20 |
| 75 | 0 | 5 | 20 |
| 90 | 0 | 20 | 19 |

A large swing is normal in some healthy people. It can be one cause of the false alarms, but no study has shown that.
`node tests/made-up-limits.mjs` prints both tables in full, in about four minutes.

## What the result does not say

- **The record verdict does not name most records with little fibrillation.** Of 37 records with a share under 30 %, 33 do
  not read `possible-af`. Of those 33, 20 read `no-af`.
- **No set comes from a chest strap.**
- **One author made all of it,** with sessions of one AI assistant. No second group has repeated it.

The [model card](model-cards/busit.md) has the full list.

## What is in this repository

| path | what |
|---|---|
| `run.mjs` | the rule on one file. It came after the read, and no stamp covers it. Its share is not a figure of the study |
| `busit2.mjs`, `rule-2.json` | the frozen tool and settings of the second design. `run.mjs` uses these |
| `busit.mjs`, `rule.json` | the tool and settings of the first design, which ended at its fit. Nothing uses them |
| `vendor/` | unchanged files of Tepna: the ECG code and the study tool |
| `pre-statements/` | the plans, the notes and the results. Each has two signed time stamps and a Bitcoin proof |
| `false-alarm/` | the two tools of the false-alarm study |
| `blind-read/` | the output of the one read: pooled figures, and window counts for each public record |
| `FROZEN.sha256` | the SHA-256 of each file that must not change |
| `tests/` | a second calculation of the features, from the text of the model card, and the tables of the two weak points |
| `fit-logs/` | the logs and the times of the two fits |
| `explore/` | the look at the fit sets between the two designs |

No ECG signal and no annotation file is here. [`ATTRIBUTION.md`](ATTRIBUTION.md) names the sources.

## Check it

    node busit2.mjs --selftest
    node run.mjs --selftest
    node tests/features.mjs

All three run on made-up input. [`REPLICATION.md`](REPLICATION.md) has the commands for the stamps, the fit and the read.

## Cite and licence

[`CITATION.cff`](CITATION.cff) has the citation. [`ATTRIBUTION.md`](ATTRIBUTION.md#method-literature) names the papers
behind the method, the ECG sets and the files of Tepna. Code and texts are under [Apache-2.0](LICENSE). The ECG sets
stay under their own licence, which is in [`ATTRIBUTION.md`](ATTRIBUTION.md).
