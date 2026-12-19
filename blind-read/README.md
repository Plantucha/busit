<!--
Copyright 2026 Michal Planicka
SPDX-License-Identifier: Apache-2.0
-->

# The output of the one blind read

Nobody edits `result.json` or `read.log`. `FROZEN.sha256` has the SHA-256 of both. This page came after the read, and no stamp
covers it.

## A note on the publication, 2026-12-19

The stamped texts say that no rate leaves "this private repository" without the word of the owner. The owner gave that word on
2026-12-19, after the read, and the repository became public on the same day. The stamped texts stay as they were.

## The fields of `result.json`

| field | what |
|---|---|
| `status`, `why` | the verdict of the read, and the reasons when it is not PASS |
| `gates` | for each gate: `id`, `value`, `lower` (the lower limit, where the gate has one) and `met` |
| `rule` | the settings, equal to `rule-2.json` |
| `refused` | the records that the tool did not score |
| `arms` | one entry for the new rule and one for the shipped rule of Tepna |
| `arms.*.R` | one entry for each record, with the fields of the next table |
| `arms.*.out` | the pooled rates, and the `possible-af` count of each record class |
| `nullShare` | the rates on the windows that have a null ventricular share |
| `tally` | window and beat counts for each window class: `AF`, `nonAF`, `mixed` and `unknown` |

| field of a record | what |
|---|---|
| `set`, `id` | the set and the public name of the record |
| `cls` | the record class from the reference labels, see below |
| `se` | flagged fibrillation windows, then all scored fibrillation windows |
| `sp` | non-AF windows with no flag, then all scored non-AF windows |
| `pct` | the flagged share of all scored windows, in percent. It is null when no window has a score |
| `possible` | true when `pct` is 30 or more |

The record classes:

- `H`: a fibrillation share of 30 % or more.
- `L`: a fibrillation share above 0 and under 30 %.
- `F`: flutter, and no fibrillation.
- `Z`: no fibrillation and no flutter.

In a rate, `k` of `n` windows or records count, and `pct` is the percentage. `lo` and `hi` are the limits of the 95 % bootstrap over
records. `recordsWithTrials` is the number of records with such a window. `resamplesEmpty` is the number of resamples with no
window.
