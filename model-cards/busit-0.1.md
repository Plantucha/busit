<!--
Copyright 2026 Michal Planicka
SPDX-License-Identifier: Apache-2.0
-->

# Model card: Busit 0.1, the old rule

**Not a medical device. The rule does not diagnose, and a clear screen does not exclude atrial fibrillation.**

## Limits

1. **The rule gives many false alarms.** It read `possible-af` for 6.07 % of 1121 people without known atrial fibrillation
   (95 % interval 4.74 % to 7.63 %). The plan permitted 2 % at its upper limit, and the result was 7.37 %: **FAIL**. The
   recordings were short and at rest. The share does not transfer to a night. An alarm can be true, so the share is an
   upper figure. [The table](#false-alarms-in-people-without-known-fibrillation) has the groups.
2. **The rule can miss fast fibrillation.** On made-up ECG with random intervals and a spread of 0.12, it read `possible-af`
   for 20 of 20 records at 75 beats per minute. At 120 beats per minute it was 3 of 20, and at 150 it was 0 of 20. A larger
   spread helps, but at 150 beats per minute and a spread of 0.20 it was 15 of 20.
3. **A large breathing swing can give a false alarm.** On made-up ECG of a regular heart, a swing of 240 ms gave an alarm for 20
   of 20 records at 65 and at 90 beats per minute. A swing of 180 ms or less gave none.
   [The tables](../README-0.1.md#two-weak-points-from-made-up-heartbeats) have the other rates.
4. **The rule misses one gate on the fit sets.** In the earlier study of Tepna, gate G1 needs a sensitivity of 85 % on
   `afdb`, with a lower limit of 80 %. The rule gives 88.31 %, with a lower limit of 79.83 %. It meets the other four
   gates. [This command](../REPLICATION.md#5-the-gate-that-the-rule-misses) prints the figures.
5. **The record verdict finds much fibrillation, not little.** Of 37 blind records with a share under 30 %, 4 read
   `possible-af`, 13 read `occasional-irregular` and 20 read `no-af`.
6. **It does not find the edges of an episode.** The mean over five windows blurs them. Windows at a rhythm change are
   in no rate, and that helps each rule.
7. **Frequent early beats cost specificity.** On `mitdb`, which has many of them, the specificity is 92.4 %.
8. **Flutter is in no rate.** The rule looks for uneven intervals, and flutter can have even ones.
9. **No set comes from a chest strap.** The sampling rates of the sets are 128 Hz, 250 Hz and 360 Hz.
10. **Two designs used the same fit sets.** The first design ended at its fit. A look at the same sets then gave the second
   design. Its fit figures are optimistic.
11. **It is not known if a patient is in both `afdb` and the blind set.**
12. **The read was blind between sessions of one author.** One session built the rule. A different session held the set and
    scored it. No outside group has repeated it.

## Table

| | |
|---|---|
| **Predicts** | For a window of 32 intervals: a flag or no flag. For a record: `no-af`, `occasional-irregular`, `possible-af` or `insufficient`. |
| **Needs** | One ECG lead in microvolts, and its sampling rate. |
| **Settings from** | 89 records of three open sets: `afdb`, `mitdb` and `nsrdb`. |
| **Tested on** | 84 records of LTAFDB 1.0.0, one read. For false alarms, 1121 people of Autonomic Aging 1.0.0, one read. |
| **Compared with** | The rhythm labels of the sets. `nsrdb` has no such labels, and the study reads all of it as normal rhythm. |
| **Files** | `rule-2.json` (settings), `busit2.mjs` (formulas), `vendor/` (beats, quality, beat types), `run.mjs` (one file). |
| **Grade in Tepna** | `experimental`. It was `emerging` before the false-alarm study. |

## The rule

- **Window:** 32 intervals, and windows do not overlap.
- **Usable interval:** signal quality of 0.4 or more, and a length of 300 ms to 2000 ms. A window needs 20 or more. A window
  with a gap has no score.
- **Clean step:** interval `j` is out when beat `j` or beat `j-1` has type `S` or `V`. A beat of type `U` (unknown) does not
  remove an interval.
- **Spread:** the standard deviation of the kept intervals divided by their mean. The deviation has the divisor n, not n-1.
- **Disorder:** the entropy of the changes between adjacent kept intervals, each rounded to the nearest 25 ms. The divisor is the logarithm of
  the number of changes, so the range is 0 to 1. With fewer than 12 changes, the window has no features.
- **Context:** the mean of both features over the window and two windows on each side. It stops at a window with a gap.
- **Ventricular share:** `V` beats divided by the beats of type `N`, `S` or `V`. With fewer than 8 such beats it is null.
- **Flag:** spread above 0.08, disorder above 0.74, and a ventricular share that is null or below 0.50.
- **Record:** `possible-af` at 30 % flagged or more, and `occasional-irregular` at 8 % or more.

A scored window with no features in its context gets no flag, and it counts in the share. `run.mjs` prints the number of such
windows. If all windows are like that, `run.mjs` answers `insufficient`. The frozen tool reads such a record as not
`possible-af`.

`run.mjs` reads the full signal. The frozen tool stops one second after the last reference beat. Thus the two can give a
different share on a record of the sets.

## Figures of the blind read

The limits are a 95 % bootstrap over records: 2000 resamples, seed 20261217.

| quantity | Busit | shipped rule of Tepna |
|---|---|---|
| window sensitivity | 89.1 % (139,328 of 156,441), lower limit 84.5 % | 52.9 % |
| window specificity | 97.8 % (105,987 of 108,329), lower limit 96.4 % | 97.6 % |
| `possible-af` in records with a share of 30 % or more | 44 of 46 | 39 of 46 |
| `possible-af` in records with a share under 30 % | 4 of 37 | 0 of 37 |
| `possible-af` in the record with no fibrillation | 0 of 1 | 0 of 1 |

- The gain in sensitivity is 36.2 points, with a lower limit of 31.9 points.
- Windows with a null ventricular share: the sensitivity is 95.9 % on 1,982 windows, with a lower limit of 74.4 %. The
  specificity is 92.9 % on 5,146 windows, with a lower limit of 89.6 %.
- Windows with no features: 1,920 fibrillation windows and 3,807 others. The rule does not flag them, and they count in the
  rates.

## False alarms in people without known fibrillation

One read of 2026-12-19, with a stamped plan. The gate was an upper limit of 2 % on the first row. Its one-sided upper limit is
7.37 %, so the status is **FAIL**.

| group | people | `possible-af` | share | 95 % interval |
|---|---|---|---|---|
| Autonomic Aging, all | 1121 | 68 | 6.07 % | 4.74 to 7.63 |
| under 60 years | 1013 | 60 | 5.92 % | 4.55 to 7.56 |
| 60 years or more | 82 | 5 | 6.10 % | 2.01 to 13.66 |
| Fantasia, younger | 20 | 1 | 5.00 % | 0.13 to 24.87 |
| Fantasia, older | 20 | 0 | 0 % | 0 to 16.84 |

- The count of 68 holds one recording that has no signal file. The plan counts it as an alarm.
- The two age rows leave out that recording and 25 people with no stated age. Two of those 25 read `possible-af`.
- A later development count on POPANE, studies 2 and 3, gave 3 of 265 young people, 1.13 % (0.23 to 3.27). It is not a test.
- The cause of the alarms is not known. The read measured no breath and no P wave.

The [result](../pre-statements/2026-12-19-busit-false-alarm-study.result.md) has all groups, with the 18 long records of BUT QDB.

## Figures of the fit (development figures, not a result)

| rule | sensitivity, `afdb` | specificity, `afdb` | specificity, `mitdb` | specificity, `nsrdb` | `possible-af`, share of 30 % or more | `possible-af`, no fibrillation |
|---|---|---|---|---|---|---|
| shipped | 27.9 % | 99.3 % | 92.4 % | 98.8 % | 7 of 17 | 5 of 58 |
| first design, ended at its fit | 64.7 % | 97.6 % | 92.0 % | 99.0 % | 17 of 17 | 2 of 58 |
| **second design (Busit)** | 88.3 % | 98.6 % | 92.4 % | 98.3 % | 16 of 17 | 2 of 58 |

The first design had 896 candidates, and 141 were eligible. The second had 1980, and 305 were eligible. The leave-one-record-out
sensitivity on `afdb` is 60.6 % for the first design and 88.3 % for the second.

## Use

- **Good for:** research, and a pointer to the part of a long record that a person must look at.
- **Not for:** a diagnosis, a decision about medicine, or an alarm.
