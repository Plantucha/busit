# Copyright 2026 Michal Planicka
# SPDX-License-Identifier: Apache-2.0
"""A stand-in for numba: `njit` returns the function unchanged, so the same code runs as plain Python.

The comparison tool uses numba for its speed only. This file saves the installation of a package."""


def njit(*a, **k):
    return a[0] if a and callable(a[0]) else (lambda f: f)


jit = njit
prange = range
