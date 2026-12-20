<!--
Copyright 2026 Michal Planicka
SPDX-License-Identifier: Apache-2.0
-->

# Note 1 to the plan of the read of half B: the rate of the conversion

- **Written:** 2026-12-19, by the fleet session Magpie, an AI session, after the read.

The plan says that the recordings go through "the same conversion to 130 Hz as in design 4". **The number 130 is wrong.** The frozen code gives `tenhz-af` the signal at 250 Hz, from the 1000 Hz of the set. Design 4 gave it the same 250 Hz in its half A row.

The error is in the text only. `FREEZE.json` held the hash of the code before the read, and the code did not change. So the half A row, the read and its result stay as they are.

No gate, count or rule moves. The result text needs this note beside the plan.
