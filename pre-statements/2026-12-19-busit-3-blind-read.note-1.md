<!--
Copyright 2026 Michal Planicka
SPDX-License-Identifier: Apache-2.0
-->

# Note 1 to the plan of the CPSC2021 read: the form check

- **Written:** 2026-12-19, by the fleet session Magpie, an AI session, after the form check and before the read.
- **What I saw:** the output of the form check and board entry #17747. I opened no file of the set.

The form check printed `FAULT` with three faults. **None needs a change of the code.** `FREEZE.json` stays as it is, so the form check needs no second run. No gate, no rule for a patient and no label rule moves.

Each other line agrees with the plan: 105 patients, 200 Hz, leads I and II, format 16, millivolts and three rhythm marks. The reader refuses no recording.

## 1. The set holds 1425 recordings, not 1436

Kestrel compared the names and the hashes. All 4293 files agree with the hash list of the publisher, and that list also has 1425 headers. The file `RECORDS` names 11 more recordings that the publisher does not supply. They belong to 2 patients, and both patients still have other recordings.

- **What the reader does:** it reads the files that exist. The number 1436 is only in the form check, and the read does not use it.
- **Why that is right:** nobody can read a file that the publisher does not supply. A count of 11 refused recordings would blame the tool for them.
- **What changes in the text:** the number of recordings is 1425. At most 14 refused recordings stay within the limit of 1 %, and 15 give UNKNOWN. With 1436 the limit was also 14.
- **The limit of this answer:** nobody knows what the 11 recordings hold. The result text must name them.

## 2. Four recordings have a sample beyond 32 mV

- **What the reader does:** the tool gets whole microvolts in 16 bits. A sample beyond that range gets the value at the end of the range. The recording stays in the read.
- **Why that is right:** an ECG on the skin has a few millivolts, so such a sample is a disturbance. The held value is still far above each heartbeat. To drop the recordings after a look at them would be a new rule.
- **The limit of this answer:** the form check counts recordings, not samples. So I do not know how long the disturbance lasts. It can cost found fibrillation or give a false alarm, and the gates count both.

## 3. One recording has a mark after the end of the signal

- **What the reader does:** each rhythm stops at the end of the signal. A beat mark after the end counts for nothing. A rhythm that starts after the end has no time, so it changes no patient.
- **Why that is right:** the tool can analyse only the signal that exists. I tried three made-up cases on the frozen reader, and each rhythm stopped at the last sample.
- **The limit of this answer:** the form check does not say how far after the end the mark lies. A large shift of all marks in that recording would be an error of the set. The reader cannot see it.

## Two facts for the limits

The recordings have 480 hours in total. The middle one lasts 556 seconds, and 45 last less than 60 seconds. A recording of that short length seldom has room for 64 beats, so most of the 45 can give no window. Gate C3 counts a patient only when all recordings give no window.

## One addition to the result text

Kestrel asked for it in #17746. The result text gives the mean share of C1, and it says if that share is below 85 %. Gate A1 of design 3 also asked for that 85 %. This decides nothing here.

## The next step

Kestrel runs the read one time, with the frozen files of commit `3ed8bd5`.
