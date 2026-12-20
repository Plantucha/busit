# Copyright 2026 Michal Planicka
# SPDX-License-Identifier: Apache-2.0
"""The comparison row of design 3: tenhz-af at commit 30b7651e, MIT licence, read from its own directory.

    python3 -B row.py --tool /srv/data/tenhz-af --fs HZ < int16-microvolts > json

The input is raw little-endian int16 in microvolts. The output holds each 64-beat window and the AF burden."""
import argparse
import hashlib
import importlib
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
COMMIT = "30b7651e"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tool", required=True)
    ap.add_argument("--fs", type=float, required=True)
    ap.add_argument("--real", default="", help="names of the real packages to use, for example numba,joblib,sklearn")
    a = ap.parse_args()
    git = ["git", "-C", a.tool]
    head = subprocess.run(git + ["rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    dirty = subprocess.run(git + ["status", "--porcelain"], capture_output=True, text=True, check=True).stdout.strip()
    if not head.startswith(COMMIT) or dirty:
        sys.exit("refused: the tool is not the clean commit " + COMMIT)
    real = [m for m in a.real.split(",") if m]
    mods = {m: importlib.import_module(m) for m in real}  # a real package loads first, so no stand-in replaces it
    sys.path[:0] = [os.path.join(HERE, "shim"), a.tool]
    import numpy as np
    import v2

    model = hashlib.sha256(open(os.path.join(a.tool, "v2", "model.json"), "rb").read()).hexdigest()
    if model != v2.MODEL_SHA256:
        sys.exit("refused: the model file does not have the hash that the tool names")
    x = np.frombuffer(sys.stdin.buffer.read(), dtype="<i2").astype(np.float64) / 1000  # millivolts
    r = v2.detect(x, a.fs)
    n = len(r["af"])
    shim = [m for m in ("numba", "joblib", "sklearn") if os.path.join(HERE, "shim") in (sys.modules[m].__file__ or "")]
    json.dump({"stand_ins": shim, "real": {m: v.__version__ for m, v in mods.items()}, "n": n, "af": [int(v) for v in r["af"]], "t0": [round(float(v), 3) for v in r["t_start"]],
               "t1": [round(float(v), 3) for v in r["t_end"]], "burden": float(r["af_burden"]) if n else None}, sys.stdout)


if __name__ == "__main__":
    main()
