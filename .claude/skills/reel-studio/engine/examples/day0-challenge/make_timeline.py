# -*- coding: utf-8 -*-
"""Day 0 of the 30 day challenge. Every time comes from measured.json."""
import json, sys
from pathlib import Path
RD = Path(__file__).resolve().parent
sys.path.insert(0, str(RD.parent))
import _portrait as P
G = RD / "graphics"
M = json.loads((RD / "measured.json").read_text(encoding="utf-8"))

import subprocess
TYPE_DUR = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(RD / "clips/typing-laptop-hands.mp4")]))
TYPE_SP = min(1, round((TYPE_DUR - 0.2) / M["l7"], 3))
M["l9a"] = 2.17; M["l9b"] = round(M["l9"] - 2.17, 3)
# (voice id, caption, [(clip, in, speed, share)], hold after)
L = [
 ("l1", "בואו תנסו איתי את האתגר הזה", [("clips/l1.mp4", 0, 1, 1)], 0),
 ("l2a", "בחמש בבוקר אני קם, גם בשבת", [("clips/bed.mp4", 0.2, 1, 1)], 0),
 ("l2b", "ויש חוק אחד שאני עדיין לא מאמין שהסכמתי אליו", [("clips/l2b_s.mp4", 0, 1, 1)], 0),
 ("l3a", "כל יום אפשר להיות רק שעה בפלאפון", [("clips/l3a_s.mp4", 0, 1, 1)], 0),
 ("l3b", "אפס סדרות", [("clips/l3b_s.mp4", 0, 1, 1)], 0),
 ("l3c", "ומשננים כל פעם משהו חדש", [("clips/l3c_s.mp4", 0, 1, 1)], 0),
 ("l4a", "ארבעה אימוני אירובי בשבוע", [("clips/stairs-flowers-up-run.mp4", 0.5, 1, 1)], 0),
 ("l4b", "שתי אימוני כוח", [("clips/pullups-bar.mp4", 1.0, 1, 1)], 0.25),
 ("l5", None, [("clips/board.mp4", 0, 1.32, 1)], 0.35),
 ("l6a", "בשבע וחצי בערב המטבח נסגר", [("clips/l6a_s.mp4", 0, 1, 1)], 0),
 ("l6b", "רק מים", [("clips/door.mp4", 0, 1, 1)], 0.3),
 ("l7", "קיבלתי את האתגר הזה מבן אדם שתומך בי ונותן לי השראה בבנייה של האפליקציה",
  [("clips/typing-laptop-hands.mp4", 0.1, TYPE_SP, 1)], 0),
 ("l8", "ואני מקווה מאוד שאני אצליח בו", [("clips/l8_s.mp4", 0, 1, 1)], 0),
 ("l9a", None, [("clips/rules.mp4", 0, 1, 1)], 4.6 - M["l9a"]),
 ("l9b", "תכתבו אני בפנים, או שפשוט תגידו שאתם מוותרים עכשיו", [("clips/l9_s.mp4", 2.17, 1, 1)], 0),
]
TITLES = {"l1": "אתגר 30 יום", "l2a": "5:00 גם בשבת", "l6b": "רק מים", "l7": "בשביל רשפוינט", "l9b": "החוקים בתיאור"}

SHOUT_GAIN = -3
shots, caps, sfx, ovs = [], [], [], []
HOOK = 2.4
shots.append({"id": "hook", "start": 0.0, "end": HOOK, "clip": "clips/hook.mp4", "in": 0, "effect": "none", "cut": True, "audio_gain": 0.0, "screen": True})
sfx += [{"at": 0.0, "file": "sfx/ring_cut.wav", "gain": -6}, {"at": 1.62, "file": "sfx/whoosh.wav", "gain": -8},
        {"at": round(HOOK - 0.06, 3), "file": "sfx/hit.wav", "gain": -3}]
t = HOOK
marks = {}
for lid, line, pics, hold in L:
    d = M[lid] + hold
    a, b = t, t + d
    marks[lid] = (a, b)
    x = a
    for i, (clip, tin, sp, share) in enumerate(pics):
        e = b if i == len(pics) - 1 else x + d * share
        src = {"graphic": clip} if clip.startswith("graphics/") else {"clip": clip, "in": tin}
        shots.append({"id": f"{lid}_{i}", "start": round(x, 3), "end": round(e, 3), **src,
                      "effect": "none", "cut": True, **({"audio_gain": 0.0} if "clip" in src else {}), **({"speed": sp} if sp != 1 else {}),
                      **({"card": {"items": 7}} if lid == "l9a" else {})})
        x = e
    sfx.append({"at": round(a, 3), "file": f"voice/{lid}.wav", "gain": 11 if lid == "l1" else 5})
    if line:
        ws = line.split()
        lo = a + (0.7 if lid == "l1" else 0.03)
        hi = a + M[lid] - 0.03
        tot = sum(len(w) + 1 for w in ws)
        k, wt = lo, []
        for w in ws:
            q = (hi - lo) * (len(w) + 1) / tot
            wt.append([w, round(k, 3), round(k + q, 3)])
            k += q
        caps.append({"start": round(lo, 3), "end": round(hi + hold, 3), "words": wt, "style": "sub", "size": 84, "max_words": 3, **({"style": "box"} if lid == "l9b" else {})})
    if lid == "l9a":
        sfx += [{"at": round(a + 0.15 + i * 0.58, 3), "file": "sfx/tick.wav", "gain": -4} for i in range(7)]
        sfx.append({"at": round(a + 2.25, 3), "file": "sfx/shout.wav", "gain": 1})
    t = b
total = t
tl = {"id": "41-day0", "title": "אתגר שלושים יום, יום אפס", "source": "takes of 2026-11-02, make_timeline.py",
      "rules": ["no logo", "no dates"], "shots": shots, "captions": caps, "overlays": ovs, "sfx": sfx, "voice": {},
      "keep_clip_audio": 0.0, "dissolve": 0.0, "min_seconds": 15, "max_seconds": 45, "progress_bar": False,
      "music": {"file": "music/track.wav", "style": "mixkit-34-raising-me-higher", "offset": 0, "gain": -19}, "todo": []}
for lid, txt in TITLES.items():
    a, b = marks[lid]
    if lid == "l7": b = a + (b - a) * 0.5
    ovs.append({"png": P.title_mid(G, "t_" + lid, txt, 270, 100), "start": round(a, 3), "end": round(b, 3), "kind": "text"})
(RD / "timeline.json").write_text(json.dumps(tl, ensure_ascii=False, indent=1), encoding="utf-8")
print("timeline", len(shots), "shots", round(total, 2), "s")
