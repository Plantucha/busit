<!--
Copyright 2026 Michal Planicka
SPDX-License-Identifier: Apache-2.0
-->

# Plan of one blind read: the open tool `tenhz-af` on CPSC2021

- **Written:** 2026-12-19, by the fleet session Magpie, an AI session.
- **The word of the owner:** Kestrel reports it in board entry #17737. The owner permits one stamped plan and one blind read.
- **Order:** this text gets its stamps first. Then Kestrel reads it and accepts it. Then Kestrel runs the form check, and after it the read, one time.

## The question

How much of the atrial fibrillation in this set does `tenhz-af` find, when nobody tuned it there?

The read of half B of Autonomic Aging gave few false alarms. It had no patient with known fibrillation, so it gave no sensitivity. This read asks the other half of the question.

## The set

CPSC2021 1.0.0 is on PhysioNet, `10.13026/ksya-qw89`, with the licence CC BY 4.0. Its public page gives these facts:

| part | recordings | patients with fibrillation | patients without |
|---|---|---|---|
| training set I | 730 | 12 | 42 |
| training set II | 706 | 37 | 14 |
| total | 1436 | 49 | 56 |

- The signals are leads I and II at 200 Hz. They are cuts from longer records of a Holter or a worn device.
- The test set of that challenge is not public, so this read does not use it.
- One other public text gives 10 and 39 patients with fibrillation. The page of the set has 12 and 37. The total is equal, so no gate here moves.
- I found no age of a patient and no list of the recording lengths.

I opened no file of the set. The meaning of each name and each label comes from the public page, the papers and the public documents of one open reader.

## Prior use of the set

1. **The author of the tool.** I searched the files of the tool and its 33 commits for "cpsc" and found nothing. Its README names its development sets, and CPSC2021 is not one of them. A web search found no result of the tool on this set.
2. **One open point.** The paper of the tool is in preparation, so I cannot see each test of its author. That author also made a beat detector, and its list of sets does not name CPSC2021.
3. **The fleet.** I searched the Tepna repository and the earlier plans. The plans name the set only as a closed reserve. I know of no read of it.

So the result text can call this read **blind, as far as the public record shows**.

## The tool, with no change

- The tool is `tenhz-af` at commit `30b7651e`, with the MIT licence. This is the same commit as in the read of half B.
- Its threshold for a window, its window of 64 beats and its model stay as the author set them.
- The same small stand-ins take the place of three packages that are not on this computer. They change no file of the tool.
- Python is 3.13.11, numpy is 2.4.2, scipy is 1.18.0 and Node is 22.23.1.
- **The conversion:** the tool gets lead II at its own rate of 200 Hz, in microvolts as whole numbers. The reader applies no filter and no new rate. In design 4, `afdb` and `mitdb` also went in at their own rates.
- A gap in the signal gives the longest unbroken stretch, as in the read of half B.

`FREEZE.json` holds the SHA-256 of each file: 8 files here, 78 files of the tool and 76 files of the public Busit. The Busit files only read the file format and class the windows. With one other file the reader stops and reads nothing.

| file | SHA-256 |
|---|---|
| `FREEZE.json` | `3f947efdf23eda6786c7d2c7e7cdddc18e360378a70d84b4c0f8f6ce96353b98` |
| `cpsc.mjs` | `f8bbe18bd9f54a975110beb4a320e556b995297112472edca9ea3486deed4f33` |
| `wfdb.mjs` | `6c422e18621daf21870f9b01a89dd7b9a7caeb2d84602221d493b507a5c4b83f` |
| `tenhz/row.py` | `210e5f58eba778e202766e03028a6cbc211de473e9ddcc76bf27a561aa14b7e4` |

## The labels

The public documents give three rhythm marks.

| mark | public meaning | how this read uses it |
|---|---|---|
| `(AFIB` | a fibrillation episode starts | fibrillation |
| `(AFL` | a flutter episode starts | flutter, in its own count |
| `(N` | the episode ends | another rhythm |

- The time before the first mark counts as another rhythm. A recording with no rhythm mark has another rhythm for its whole length.
- A window is a fibrillation window only when all of it lies in `(AFIB`. A window over two rhythms is "mixed", and no gate uses it.
- The class in the header of a recording decides no gate. The marks decide.

**Flutter.** The challenge scored flutter and fibrillation as one type. The author of the tool also trained it with one label for both. This read holds them apart, because the question is about fibrillation.

- A flutter window does not enter C1, as a find or as a miss.
- A patient with one or more flutter marks does not enter C2. An alarm there is no false alarm.
- One count with no gate adds flutter to fibrillation, as the challenge did.

## The unit is the patient

One patient has many recordings here. The number after `data_` in the name is the patient. All windows of one patient go into one row, and each limit comes from patients.

## The gates

| gate | what it counts | what passes |
|---|---|---|
| **C1, the main gate** | the mean share of fibrillation windows that the tool finds, over patients | the lower limit is 80 % or more |
| **C2** | patients with no fibrillation and no flutter mark who get an alarm | the upper limit is 15 % or less |
| **C3** | patients in whom the tool finds no window | 10 % or less of all patients |

- **C1, who enters:** each patient whose `(AFIB` time has room for 10 windows of 64 beats. The beat marks of the set decide this, and the tool does not.
- **C1, the figure:** each patient has the same weight. A patient with room but no fibrillation window of the tool has the share 0.
- **C1, the limit:** the 2.5 % quantile of 10000 resamples of the patients, with the seed 20261220.
- **C2, an alarm:** 30 % or more of the analysed time of the patient reads as fibrillation. This is the cut for a person in the read of half B.
- **C2, the limit:** the exact upper one-sided 95 % limit. With 56 patients, 3 alarms give 13.27 % and pass. Four give 15.60 % and fail.
- **Refused recordings:** a patient with one refused recording has the share 0 in C1 and an alarm in C2. A patient whose labels do not open counts in both gates, in the worst way.

**PASS** needs all three gates. **FAIL** is one gate that does not pass.

**UNKNOWN** is one of these cases, and it is no pass:

- a file of the set changes during the read;
- the reader or the tool refuses more than 1 % of the recordings;
- C1 has fewer than 30 patients, or C2 has fewer than 40.

### The need behind each gate

The numbers come from my plan for design 3, with its gates A1 and A2. I wrote that plan before this tool was a candidate. It asks for a lower limit of 80 % on the fibrillation windows and 85 % on the other windows.

- **C1:** a screen that loses more than one fifth of the fibrillation time is too weak to help. A1 took its limit from records, and C1 takes it from patients.
- **C2:** one false alarm in seven patients is the most that a second look can carry. A2 counted windows. C2 moves its 15 % to patients, and that move is my choice.
- **C3** is new in this plan, and no board entry asked for it. It stops a pass from a tool that gives no answer.

No gate comes from an F1 value in the README of the tool.

### The chance of a pass

I set these chances before the read. The spread for C1 comes from 18 patients of the open set `afdb`. Their mean share is 88.3 %, with a standard deviation of 24.8 points.

| true mean share | C1 passes with 49 patients | C1 passes with 40 patients |
|---|---|---|
| 80.0 % | 4 % | 4 % |
| 83.3 % | 15 % | 14 % |
| 86.3 % | 40 % | 35 % |
| 88.3 % | 60 % | 54 % |
| 92.3 % | 95 % | 89 % |
| 95.2 % | 99.9 % | 99.6 % |

| true alarm share in C2 | C2 passes with 56 patients |
|---|---|
| 1 % | 99.8 % |
| 2 % | 97.4 % |
| 3 % | 91.3 % |
| 5 % | 69.3 % |
| 7 % | 44.3 % |
| 10 % | 17.6 % |
| 15 % | 2.4 % |

If the tool works here as on `afdb`, with a true alarm share of 3 %, both gates pass in about 55 of 100 reads. So a FAIL of C1 does not show that the tool is bad. It can also mean that 49 patients are too few. The set has no more patients.

The author of the tool developed it on `afdb`, so the true share here can be lower.

## The form check, before the read

```
node cpsc.mjs --form --dir <folder of the set>
```

It runs the same reader on each file, and it does not run the tool. It prints these facts only:

- the number of recordings and patients, and the names that do not fit;
- the rates, channels, leads, formats and units, each as a set;
- the shortest, middle and longest recording, and the total of the hours;
- the set of label codes, with no count for one code;
- the number of recordings for each fault of form.

It prints no count for one label and no figure for one patient. The word `OK` permits the read. The word `FAULT` goes to me with the output, and Kestrel does not start the read.

After a fault, I can repair the reader in a stamped note with a new `FREEZE.json`. No gate, no rule for a patient and no label rule moves after the form check. A fault that needs no repair also gets a stamped note that says why.

## The read, one time

```
node cpsc.mjs --read --dir <folder of the set>
```

The output gives counts and shares of groups. It names no patient, and the reader writes no file. Kestrel sends me the output, and I write the result text.

If the program stops before it prints a result, Kestrel can run the same frozen files again. After one printed result, also UNKNOWN, nobody runs it again.

## Counts with no gate

These counts decide nothing, and the result text says so for each one:

- the middle share in C1, and the number of patients below 50 %;
- C1 for patients with persistent fibrillation in all recordings, and for the other patients;
- the patients with 30 % or more fibrillation in the labels, and the alarms among them;
- the pooled windows of each rhythm, and the mixed windows;
- flutter together with fibrillation, as in the challenge;
- the patients with too little fibrillation for C1, and the reasons for each refused recording.

A group of fewer than 5 patients gets no share. Busit does not run on this set, because the order is about `tenhz-af` only.

## The limits

1. The patients without fibrillation are patients of a clinic, and some have other uneven rhythms. C2 is no figure for healthy people.
2. The public texts give no ages, so the result has no age groups.
3. The recordings are cut from longer records, and some are short. The tool adjusts itself to each recording, so a short one can harm it. A worn night is much longer.
4. The short length also costs windows. C1 says nothing about patients with short episodes only.
5. The labels come from the makers of the set. Nobody reads them again here.
6. The set comes from one challenge, and I know of no second set for a repeat with the same plan.
7. The share of patients with fibrillation is high by design. So the read gives no predictive value for a public screen.

## What a pass permits

A pass permits one sentence in our notes: on this set, the tool met its limits for found fibrillation and for false alarms.

It permits no release, no change of Busit and no new grade. Each needs a new word of the owner. No figure goes to a public page before that word.

CPSC2021 is then used, and no later rule can call it held out. SHDB-AF and the blind POPANE studies stay closed.
