# Copyright 2026 Michal Planicka
# SPDX-License-Identifier: Apache-2.0
"""The original tenhz-af on one signal, for parity.mjs.

    python3 -B original.py --tool DIR --fs HZ < int16-microvolts > json

The output holds each beat, each window of 64 beats, and the decision of each window."""
import argparse
import json
import os
import subprocess
import sys

COMMIT = "30b7651e"
SHIM = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../blind-read-0.2/cpsc2021/tenhz/shim")

ap = argparse.ArgumentParser()
ap.add_argument("--tool", required=True)
ap.add_argument("--fs", type=float, required=True)
a = ap.parse_args()
head = subprocess.run(["git", "-C", a.tool, "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout
dirty = subprocess.run(["git", "-C", a.tool, "status", "--porcelain"], capture_output=True, text=True, check=True).stdout.strip()
if not head.startswith(COMMIT) or dirty:
    sys.exit("refused: the tool is not the clean commit " + COMMIT)
sys.path[:0] = [SHIM, os.path.abspath(a.tool)]
import numpy as np  # noqa: E402
import v2  # noqa: E402

r = v2.detect(np.frombuffer(sys.stdin.buffer.read(), dtype="<i2").astype(np.float64) / 1000, a.fs)
json.dump({"n": len(r["af"]), "af": [int(v) for v in r["af"]], "t0": [float(v) for v in r["t_start"]], "t1": [float(v) for v in r["t_end"]], "beats": [int(v) for v in r["beats"]]}, sys.stdout)
