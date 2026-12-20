<!--
Copyright 2026 Michal Planicka
SPDX-License-Identifier: Apache-2.0
-->

# Plan of one read: the open tool `tenhz-af` on half B of Autonomic Aging

- **Written:** 2026-12-19, by the fleet session Magpie, an AI session.
- **The word of the owner:** Kestrel reports it in board entry #17717. The owner permits one read of half B, after Kestrel accepts this plan.
- **Order:** this text gets its stamps first. Then Kestrel reads it. Then Kestrel runs the frozen command one time.

## The question

Does `tenhz-af` give few false alarms in people without known fibrillation, when nobody chose it on those people?

## What half A showed, and what that means

Design 4 stopped at its own fit. Its comparison row gave these counts for `tenhz-af` with no change to the tool:

| set | count |
|---|---|
| half A, people | 560 |
| half A, people with an alarm | 3 |
| half A, people with no verdict | 11 |
| half A, refused recordings | 0 |
| `afdb`, fibrillation windows found | 6741 of 7051, 95.60 % |
| `afdb`, other windows without an alarm | 9169 of 9209, 99.57 % |

**We chose this tool after a look at that row.** The row was a comparison with no gate, and the tool gave a lower alarm count than each rule of ours. So half A is no test of the tool. Half B is the test, with one tool and one gate.

## The set

Autonomic Aging 1.0.0 is on PhysioNet, `10.13026/2hsy-t491`, with the licence ODbL 1.0. Half B has 560 people with one recording each, at rest. The plan of design 4 made the two halves with a salt and a hash, before the half A read.

`half-b.txt` holds the 560 numbers. Its SHA-256 is `787c384be4e082483af9501864b31dcee83bd71ff6d7fe4e94f3a20ec88e1f99`. The list is the same as in design 4.

## What an earlier read knew about half B

1. The study of Busit 0.1.1 read all 1121 people. It gave 68 alarms. With the half A count, that figure already gives the Busit count for half B.
2. That study did not run `tenhz-af`. I searched its program and its converter, and neither names the tool. The last commit of that study is older than the entry of the tool into design 3.
3. I know of no other run of this tool on half B by the fleet. I cannot prove more than that.
4. I did not search for a published result of this tool on this set.
5. I did not open a file of half B. I did not open the table of ages, or the file of that study with one result for each recording.

So the result text calls half B **"held out, not fully blind"**.

## The tool, with no change

- The tool is `tenhz-af` at commit `30b7651e`, with the MIT licence. Its model file has the SHA-256 that the tool itself states.
- Its threshold for a window and its window of 64 beats stay as its author set them. The author trained it on 24 hours of `mitdb`.
- Three packages are not on this computer. Small stand-ins from design 3 take their place, and the half A row used the same stand-ins. The stand-ins change no file of the tool.
- Python is 3.13.11, numpy is 2.4.2, scipy is 1.18.0 and Node is 22.23.1.
- The recordings go through the same reader and the same conversion to 130 Hz as in design 4.

`FREEZE.json` holds the SHA-256 of each file: 13 files here, 78 files of the tool and 76 files of the public Busit. With one other file the reader stops and reads nothing.

| file | SHA-256 |
|---|---|
| `FREEZE.json` | `8117f91087c7fb8485cf7856366c54e75b1a0ee3ba8d8d85a300044a75d77c01` |
| `read.mjs` | `637343be1b95c11e081e911efb79ccecdd6c15cfc100bdbaafe38a9940192d52` |
| `compare.mjs` | `9d989bbd3dd5d55741391e5fe472059736141ff81c80872c2ae98af6c5d10b7b` |
| `tenhz/row.py` | `210e5f58eba778e202766e03028a6cbc211de473e9ddcc76bf27a561aa14b7e4` |

## How a person counts

These are the rules of the half A row.

| case | what it is | how it counts |
|---|---|---|
| alarm | 30 % or more of the analysed time reads as fibrillation | alarm |
| no alarm | less than 30 % of the analysed time | no alarm |
| no verdict | the tool finds no window to analyse | no alarm, and gate T2 counts it |
| refused | the recording does not open, or the tool stops with an error | alarm |

The cut of 30 % for a person is the cut of Busit. It does not come from the tool. Design 4 used it before the half A row existed.

Half A had no refused person, so no count shows that last line. I set it here in the strict direction.

## The gates

All 560 people stay in the denominator.

| gate | what passes | in people |
|---|---|---|
| T1, the main gate | the upper one-sided 95 % limit of the alarm share is 2 % or less | 5 alarms or fewer |
| T2 | people with no verdict are 10 % or less | 56 people or fewer |

The limit is the exact binomial one. Five alarms give 1.87 %, and six give 2.10 %. The owner saw the 2 % of T1. T2 is new here, and it stops a pass from a tool that gives no answer.

- **PASS:** both gates pass.
- **FAIL:** one gate fails.
- **UNKNOWN:** a file changed during the read, or the tool refused more than 1 % of the recordings. The text then gives the counts. A new read needs a new word of the owner.

Nobody changes a gate after the read. A FAIL is a result, and the text reports it in the same way as a pass.

## The chance of a pass

With 3 alarms in 549 people with a verdict, the chance of a pass at T1 is about 80 %. That figure includes the doubt in the half A count. The exact 95 % range of that count goes from 0.11 % to 1.59 %.

| true alarm share | chance of a pass |
|---|---|
| 0.25 % | 99.7 % |
| 0.50 % | 93.5 % |
| 0.75 % | 75.4 % |
| 1.00 % | 51.1 % |
| 1.50 % | 15.5 % |
| 2.00 % | 3.2 % |

We chose the tool after the look, so its true share is probably higher than the half A count. The chance is then less than 80 %.

## The run

1. Kestrel runs the check on half A first. It must give the counts 3, 11 and 0. If it does not, nobody reads half B. My own check with the frozen files gave these counts.
2. Kestrel puts the files of half B in a folder, and runs the command on it one time.
3. The reader takes a digest over the files before the run and after it.

```
node read.mjs --dir <folder of half A> --half a
node read.mjs --dir <folder of half B> --ages <the table of ages>
```

The output gives counts only. It names no person, and it writes no file. Kestrel sends me that output, and I write the result text.

## Counts with no gate

These counts decide nothing, and the text says so for each one:

- the alarms in three groups: below 60 years, 60 or more, and no age;
- the Busit 0.1.1 alarms on half B, and the people with an alarm from both tools;
- the reasons for each refused recording.

## The limits

1. The test covers false alarms in people without known fibrillation. It gives no sensitivity.
2. `afdb` is public, and the author of the tool reports results on it. So the 95.60 % is no blind sensitivity.
3. "Without known fibrillation" comes from the study that made the set. Nobody read each recording again. A true fibrillation counts here as a false alarm.
4. The people lay at rest in a laboratory, with a laboratory recorder. The test says nothing about a worn strap, motion or a whole night.
5. The set has more young people than old people. Fibrillation and other uneven rhythms are more common in old people.
6. Half A and half B come from one laboratory. So a pass is no test at a second site.

## What a pass permits

A pass permits one sentence: on held-out people of this set, the false alarms of the tool met the 2 % limit.

It permits no release, no change of Busit and no new grade. Each needs a new word of the owner. No figure goes to a public page before that word.

Half B is then used. No later rule can call it held out. The other closed sets stay closed.
