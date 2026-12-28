# -*- coding: utf-8 -*-
"""python test_reelchecks.py: each verdict against the case that reached him on reel 41."""
import numpy as np

from lib import reelchecks as rc

fails = 0


def check(name, cond):
    global fails
    fails += not cond
    print(("ok   " if cond else "FAIL ") + name)


check("7 rules need 4.5 s, and 4.6 passes", rc.card_min_seconds(7) == 4.5)
check("a short card still needs 3 s", rc.card_min_seconds(1) == 3.0)

check("a line 11 dB under the rest is weak", rc.weak_lines({"l1": -26, "l2": -15, "l3": -14}) == ["l1 -11.0 dB"])
check("level lines pass", rc.weak_lines({"l1": -15, "l2": -14, "l3": -14}) == [])
check("one line has nothing to compare with", rc.weak_lines({"l1": -40}) == [])

sr = 8000
tone = 0.1 * np.sin(np.arange(sr) * 0.3)
air = np.concatenate([tone, np.full(sr, 1e-5)])
check("air does not pull speech down", abs(rc.active_level_db(air, sr) - rc.active_level_db(tone, sr)) < 0.5)
check("digital silence has no level", rc.active_level_db(np.zeros(sr), sr) is None)

check("voice ends, card goes on: caught", rc.quiet_stretches([(10, 12.2)], 10, 14.6) == [(12.2, 14.6)])
check("ticks every 0.58 s fill it", rc.quiet_stretches([(10, 12.2), (12.3, 12.6), (12.9, 13.2), (13.5, 14.6)], 10, 14.6) == [])
check("a sound after the card does not close the gap", rc.quiet_stretches([(10, 11), (20, 21)], 10, 14) == [(11, 14)])
check("a sound that started earlier counts", rc.quiet_stretches([(5, 14)], 10, 14) == [])

card = np.full((480, 270), 14, np.uint8)
card[100:380, 27:243] = 200
check("a centred card reads as centred", abs(rc.content_centre(card) - 0.5) < 0.01)
check("6 of 270 columns right is caught", (rc.content_centre(np.roll(card, 6, axis=1)) - 0.5) * 1080 > rc.OFF_CENTRE_PX)
status = card.copy()
status[5:30, 200:260] = 255
check("a lopsided status bar is ignored", abs(rc.content_centre(status) - 0.5) < 0.01)
check("a blank frame has no centre", rc.content_centre(np.zeros((480, 270))) is None)

check("a card is flat", rc.flat_share(card) > 0.5)
noise = np.random.default_rng(1).integers(0, 255, (480, 270))
check("footage is not", rc.flat_share(noise) < 0.2)

raise SystemExit(1 if fails else 0)
