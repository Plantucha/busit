<!--
Copyright 2026 Michal Planicka
SPDX-License-Identifier: Apache-2.0
-->

# The logs of the two fits

The programs wrote these four files during the fits of 2026-12-19 (UTC). They hold pooled figures and public record names. An outside
reader asked for them, and they came into this repository after the blind read. No stamp covers the logs.

The times answer one question: can the second fit be complete in the 28 minutes between its plan and its note?

| step of the second design | time (UTC) | source |
|---|---|---|
| the stamp of plan 2 | 02:02:20 | the RFC 3161 stamp |
| the capture of the windows starts | 02:02:20, to a few seconds | the session, which started it directly after the stamp |
| the capture ends: 1,076 s over 91 records | 02:20:22 | `design-2-capture.log`, and its file time |
| the fit ends: 8 min 45 s | 02:29:07 | the file time of `design-2-fit.log` |
| the stamp of note 1 | 02:30:26 | the RFC 3161 stamp |

| capture | `afdb` | `mitdb` | `nsrdb` | all |
|---|---|---|---|---|
| first design | 439 s | 53 s | 577 s | 1,069 s |
| second design | 442 s | 54 s | 580 s | 1,076 s |

The first design has 21 minutes between its plan and its note. Its capture is 1,069 s of that, and its fit took about one minute.

A file time is not proof, because a person can change it. A better check is to repeat the fit and to compare the times on your computer.
[`REPLICATION.md`](../REPLICATION.md#4-the-fit) has the commands.

## The repeat of the second fit

A session that did not build the rule repeated the capture and the fit on 2026-12-19, from a new clone. It used the same computer and
the same downloaded sets, so this is not an outside repeat.

| step | time (UTC) | result |
|---|---|---|
| the capture starts | 12:07:52 | |
| the capture ends: 1,053 s | 12:25:25 | the windows file has the SHA-256 `1bb8a75c…`, the value in note 1 |
| the fit ends: 8 min 59 s | 12:34:24 | `rule-2.json` has the SHA-256 `765d46ec…`, the value in note 1 |

The two steps took 26 min 32 s together.
