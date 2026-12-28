# -*- coding: utf-8 -*-
"""Pure verdicts behind qa.py's 2026-11-02 checks (reel 41, every one a note he had to give).

No ffmpeg and no files here, so test_reelchecks.py can feed each verdict a made up case."""
from __future__ import annotations

import numpy as np

CARD_MIN_S = 3.0
CARD_S_PER_ITEM = 0.5
CARD_BASE_S = 1.0
OFF_CENTRE_PX = 20
WEAK_LINE_DB = 4.0
QUIET_STRETCH_S = 0.8


def card_min_seconds(items: int) -> float:
    """How long a card with `items` things to read must stay (7 rules at 4.6 s was approved, 2 s was not)."""
    return max(CARD_MIN_S, CARD_BASE_S + CARD_S_PER_ITEM * max(int(items), 0))


def active_level_db(x: np.ndarray, sr: int, hop: float = 0.1, floor: float = 15.0) -> float | None:
    """Level of the windows within `floor` dB of the file's loudest one: speech, not the air around it.
    Relative on purpose: the quiet opening line of reel 41 fell under any absolute threshold."""
    n = int(sr * hop)
    if len(x) < n or n <= 0:
        return None
    pw = np.array([np.mean(x[i:i + n] ** 2) for i in range(0, len(x) - n + 1, n)])
    top = float(pw.max())
    if top <= 1e-12:
        return None
    return float(10 * np.log10(np.mean(pw[pw >= top * 10 ** (-floor / 10)])))


def weak_lines(levels: dict[str, float], limit: float = WEAK_LINE_DB) -> list[str]:
    """Lines more than `limit` dB under the median line, the "הקול שלי חלש" a mix average hides."""
    if len(levels) < 2:
        return []
    mid = float(np.median(list(levels.values())))
    return [f"{k} {v - mid:+.1f} dB" for k, v in levels.items() if v < mid - limit]


def quiet_stretches(spans: list[tuple[float, float]], start: float, end: float,
                    limit: float = QUIET_STRETCH_S) -> list[tuple[float, float]]:
    """Stretches of [start, end] of `limit` seconds or more that nothing in `spans` covers."""
    out, at = [], start
    for a, b in sorted(spans):
        if a >= end:
            break
        if a - at >= limit:
            out.append((round(at, 2), round(a, 2)))
        at = max(at, b)
    if end - at >= limit:
        out.append((round(at, 2), round(end, 2)))
    return out


def flat_share(gray: np.ndarray) -> float:
    """Share of the frame within 8 levels of its commonest level: high on a designed card, low on footage."""
    hist = np.bincount(gray.astype(np.uint8).ravel(), minlength=256).astype(float)
    peak = int(hist.argmax())
    return float(hist[max(peak - 8, 0):peak + 9].sum() / max(hist.sum(), 1))


def content_centre(gray: np.ndarray, top: float = 0.10, bottom: float = 0.13) -> float | None:
    """Middle of the frame's content as a share of the width, from where the edges are. Skips the status
    bar and the platform's bottom, which are lopsided by design on a phone screen."""
    h = gray.shape[0]
    g = gray[int(h * top):int(h * (1 - bottom))].astype(np.float32)
    edges = np.abs(np.diff(g, axis=1)).sum(axis=0)
    total = float(edges.sum())
    if total <= 0:
        return None
    c = np.cumsum(edges) / total
    lo, hi = int(np.searchsorted(c, 0.01)), int(np.searchsorted(c, 0.99))
    return (lo + hi + 1) / 2 / gray.shape[1]
