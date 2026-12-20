<!--
Copyright 2026 Michal Planicka
SPDX-License-Identifier: Apache-2.0
-->

# Repeat the study

Steps 1 to 9 are for version 0.1. [Step 10](#10-versions-02-and-03) is for versions 0.2 and 0.3.

One author made this study, with sessions of one AI assistant. The time stamps show when each text existed. They cannot
show that the read was honest. Only a second group can show that, and no group has done it yet.

You need Node.js 22 or newer, `sha256sum`, and OpenSSL for the stamps. No package is necessary.

## 1. The tests and the frozen bytes

    node busit.mjs --selftest
    node busit2.mjs --selftest
    node run.mjs --selftest
    node tests/features.mjs
    sha256sum --check FROZEN.sha256
    sha256sum rule-2.json busit2.mjs
    git ls-files vendor | LC_ALL=C sort | xargs sha256sum | sha256sum

| what | SHA-256 |
|---|---|
| `rule-2.json` | `765d46ecbddcd14b86e4b23899492c33321337b3eb2683294bf422e07d5a9013` |
| `busit2.mjs` | `cf3be69318b6323c8f3ae6b403e275437e5eba576c0b6d162ef0e9301d59d6b2` |
| `vendor/`, the last command | `6af561cfb9923c3b775193d86c9d526cddee06154e7d2b257c15f57483b3a8da` |

`FROZEN.sha256` lists each file that must not change: both tools and their settings, `vendor/`, the stamped texts and the output of
the read. GitHub runs these checks at each push.

## 2. The stamps

Each text in `pre-statements/` has two signed time stamps (RFC 3161) and a proof in the Bitcoin chain:

    for f in pre-statements/*.md; do
      for t in digicert sectigo; do
        openssl ts -verify -data "$f" -in "$f.$t.tsr" -CAfile /etc/ssl/certs/ca-certificates.crt
      done
    done
    ots verify pre-statements/2026-12-18-busit-2.md.ots

The last line needs the OpenTimestamps client and a Bitcoin node.

## 3. The data

| name | set | version | records | DOI |
|---|---|---|---|---|
| `afdb` | MIT-BIH Atrial Fibrillation Database | 1.0.0 | 25, of which 23 have a signal | 10.13026/C2MW2D |
| `mitdb` | MIT-BIH Arrhythmia Database | 1.0.0 | 48 | 10.13026/C2F305 |
| `nsrdb` | MIT-BIH Normal Sinus Rhythm Database | 1.0.0 | 18 | 10.13026/C2NK5R |
| `ltafdb` | Long Term AF Database | 1.0.0 | 84 | 10.13026/C2QG6Q |

The page of each set on PhysioNet gives a download command. For the three fit sets:

    wget -r -N -c -np https://physionet.org/files/afdb/1.0.0/
    wget -r -N -c -np https://physionet.org/files/mitdb/1.0.0/
    wget -r -N -c -np https://physionet.org/files/nsrdb/1.0.0/

Put the files of each set in one flat folder: `data/afdb`, `data/mitdb`, `data/nsrdb`. Subfolders are not necessary. Then compare
your copy with the copy of this study:

    for s in afdb mitdb nsrdb; do
      ( cd data/$s && ls | grep -E '\.(hea|dat|atr|qrs|qrsc)$' | LC_ALL=C sort | xargs sha256sum | sha256sum )
    done

| set | files | digest |
|---|---|---|
| `afdb` | 100 | `c6e79bf6b11f07c0f3fce59bd020003de3647175edb18b5ca89e79fb8b95ad1b` |
| `mitdb` | 144 | `da7faaeeb4f8d982fc86e4ca0cc684dc16dd13a964bf7107259d0300f51e0386` |
| `nsrdb` | 54 | `519c13f311e589079621b0ec647289ba71bb9b1d9916b57902e07f875d7126df` |

The study has only the `.hea`, `.dat` and `.atr` files of `mitdb` and `nsrdb`. If your count of files is higher, remove the other
files first.

## 4. The fit

`fit` writes its settings file again, so work in a copy of the repository. `D` is the full path of your `data` folder:

    cp -r . /tmp/busit-fit && cd /tmp/busit-fit
    node busit2.mjs capture --afdb D/afdb --mitdb D/mitdb --nsrdb D/nsrdb --out windows.json
    node busit2.mjs fit --in windows.json
    sha256sum rule-2.json

The capture prints 89 records and 2 refused: two records of `afdb` have no signal file. The fit prints 305 eligible candidates of 1980,
and the figures of the [model card](model-cards/busit-0.1.md). The last digest must be the one of step 1.
The capture took 18 minutes for this study, and the fit took nine. [`fit-logs/`](fit-logs/README.md) has the logs and the times.

**The first design** has the same commands with `busit.mjs`, and it writes `rule.json`. It prints 141 eligible candidates of 896. Its
sensitivity on `afdb` is 64.7 %, and the gate of the blind read was 85 %. Thus it ended there, and it has no blind read.

The look between the two designs has these commands:

    mkdir out
    node busit.mjs capture --afdb D/afdb --mitdb D/mitdb --nsrdb D/nsrdb --out out/fit-windows.json
    node explore/fit-diagnosis.mjs

## 5. The gate that the rule misses

The study tool of Tepna scores its own screen on the three fit sets. Tepna commit `aea8e64f2` has the new rule in that screen:

    git clone https://github.com/Plantucha/Tepna && cd Tepna
    git switch --detach aea8e64f2
    node tools/af-screen-rhythm-study.mjs --afdb D/afdb --mitdb D/mitdb --nsrdb D/nsrdb

It prints FAIL, because the rule misses gate G1. The sensitivity on `afdb` is 88.31 % and its lower limit is 79.83 %, where the gate
needs 80 %. The rule meets the other four gates.

## 6. The blind read

A session that did not build the rule ran this command one time, before the result text of 2026-12-19:

    node busit2.mjs score --ltafdb D/ltafdb --json result.json

The output is in `blind-read/`, and its [README](blind-read/README.md) explains the fields. The SHA-256 of `result.json` is `83c3ee7277371f7c11a522f5c5250291d4f11611b049a4770dcf3eb39a7dc731`.
A second group can run the command to check the arithmetic. That is not new evidence. **LTAFDB is spent for this rule**, and for each
rule that a person selects after a look at these figures.

## 7. The false-alarm study

The two tools expect the folder of the study. These commands make it, and then run the self-test:

    ln -s .. false-alarm/busit
    P=pre-statements/2026-12-19-busit-false-alarm-study
    for x in "" .digicert.tsr .sectigo.tsr; do
      cp "$P.md$x" "false-alarm/PLAN.md$x"
      cp "$P.note-1.md$x" "false-alarm/PLAN.note-1.md$x"
    done
    node false-alarm/fa-study.mjs --selftest

The read has this command. It took 43 minutes:

    node false-alarm/fa-study.mjs --run --aging D/autonomic-aging --fantasia D/fantasia --butqdb D/butqdb > result.json

It prints FAIL: 68 of 1121 people, which is 6.07 %. The exit code is 1. The limit of the plan was 2 %. The SHA-256 in the result covers
the output of the author, with the folder names of one computer, so your file has a different one. Compare the figures.

**These three sets are spent for this rule**, and for each rule that a person selects after a look at these figures.

## 8. What is worth more: a set that this study did not read

Do not change the rule. Score it one time on a set with rhythm labels, and write your gates before you start. Three questions are open:

- long records of healthy people, because the false-alarm study has few of them;
- records from a chest strap or a patch;
- records with flutter or with frequent early beats.

Report each gate that the rule misses, and each record that the tool refuses.

## 9. Known points of the frozen tool

An outside reader found these points. `busit2.mjs` cannot change, and none of them changes a figure of this study:

- The selection accepts a fit set with no class Z record, because it reads the empty share as 0. The fit sets have 58 such records.
- The gain over the shipped rule pairs the two arms by position, not by record name. Both arms come from one list of 84 records.
- `score` prints the heading `new rule` two times. The second one is above the rates of the windows with a null share.
- An import of `busit2.mjs` alone uses the divisor n-1 for the spread. The spread is then about 2 % too high. Each command of the tool
  selects n first, and so does `run.mjs`.

## 10. Versions 0.2 and 0.3

The engine and its two reads are the same for both versions.

    npm test
    node tests/made-up-limits.mjs

**The port against the original.** You need Python with NumPy and SciPy, and the original at commit `30b7651e`. The sets are public:

    git clone https://github.com/titusnkumara/tenhz-af
    git -C tenhz-af switch --detach 30b7651e
    node tests/parity.mjs --tool tenhz-af --set afdb --set mitdb --set nsrdb

`tests/original.py` gives one signal to the original program. The files in `blind-read-0.2/cpsc2021/tenhz/shim/` stand in for packages that its detector imports but does not need here.

**The numbers of version 0.3.** The sets `afdb`, `mitdb` and `nsrdb` are whole. The folder for `--half-a` has the 560 records of `blind-read-0.2/half-b/half-a.txt`:

    node tests/open-sets.mjs --afdb afdb --mitdb mitdb --nsrdb nsrdb --half-a half-a

**The two reads.** The folder `blind-read-0.2/` has the programs, and the plans in `pre-statements/` have their hashes. The programs check
the hash of each file before they start. Their paths are those of the computer of the study, so change `PATHS` for your folders. After
that change, the check names the changed file.
