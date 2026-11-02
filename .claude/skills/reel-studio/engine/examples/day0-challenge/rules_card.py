# -*- coding: utf-8 -*-
"""Animated rules card: the rules land one by one, the callout never leaves."""
import math, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from bidi.algorithm import get_display
W, H, FPS, DUR = 1080, 1920, 30, 4.6
RS = 0.58
F = r"C:/Users/savir/Projects/Rushpoint/.claude/skills/reel-studio/engine/fonts/Rubik-700.ttf"
OR = (255, 87, 34); WH = (255, 255, 255); BG = (14, 13, 11)
RULES = [("5:00", "קמים כל יום"), ("10", "דקות מתיחות"), ("1:00", "שעה בפלאפון"), ("0", "סדרות וסרטים"),
         ("4+2", "אירובי וכוח בשבוע"), ("19:30", "המטבח נסגר"), ("20:30", "במיטה")]
def fnt(s): return ImageFont.truetype(F, s)
def heb(t): return get_display(t, base_dir="R")
def ease(x):
    x = min(1, max(0, x)); return 1 - (1 - x) ** 3
def ctr(d, t, s, y, c):
    x = heb(t); f = fnt(s); d.text((W / 2 - d.textlength(x, font=f) / 2, y), x, font=f, fill=c)
proc = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                         "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", "clips/rules.mp4"], stdin=subprocess.PIPE)
for n in range(round(DUR * FPS)):
    t = n / FPS
    im = Image.new("RGB", (W, H), BG); d = ImageDraw.Draw(im)
    ctr(d, "מתחילים מחר בערב", 76, 262, WH)
    y0, step = 372, 104
    for i, (num, lab) in enumerate(RULES):
        p = ease((t - 0.15 - i * RS) / 0.22)
        if p <= 0: continue
        y = y0 + i * step + (1 - p) * 40
        c = tuple(int(BG[k] + (OR[k] - BG[k]) * p) for k in range(3)); w = tuple(int(BG[k] + (255 - BG[k]) * p) for k in range(3))
        d.rounded_rectangle((110, y, 970, y + 88), 18, fill=(30, 28, 25))
        f = fnt(58); d.text((934 - d.textlength(heb(lab), font=f), y + 11), heb(lab), font=f, fill=w)
        f = fnt(62); d.text((142, y + 8), num, font=f, fill=c)
    # the most important thing on the card: on screen from the first frame
    pulse = 1 + 0.035 * math.sin(t * 2 * math.pi * 1.4)
    bw, bh = 840 * pulse, 196 * pulse; cx, cy = 540, 1234
    d.rounded_rectangle((cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2), 30, fill=OR)
    x = heb("החוקים בתיאור"); f = fnt(int(104 * pulse)); d.text((cx - d.textlength(x, font=f) / 2, cy - 66 * pulse), x, font=f, fill=WH)
    ay = 1344 + 14 * abs(math.sin(t * math.pi * 2.2))
    d.polygon([(cx - 56, ay), (cx + 56, ay), (cx, ay + 62)], fill=OR)
    proc.stdin.write(np.asarray(im).tobytes())
proc.stdin.close(); proc.wait()
im.save("q/rules_last.jpg", quality=85)
print("RULES_OK")
