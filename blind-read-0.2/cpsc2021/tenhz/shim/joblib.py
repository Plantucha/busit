# Copyright 2026 Michal Planicka
# SPDX-License-Identifier: Apache-2.0
"""A stand-in for joblib. The tool uses joblib to fit, and this row fits nothing, so a call is an error."""


def _no(*a, **k):
    raise RuntimeError("joblib is absent: the comparison row fits nothing")


Parallel = delayed = _no
