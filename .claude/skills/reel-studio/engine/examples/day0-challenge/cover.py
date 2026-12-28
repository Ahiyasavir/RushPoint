# -*- coding: utf-8 -*-
import subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from bidi.algorithm import get_display
F = r"C:/Users/savir/Projects/Rushpoint/.claude/skills/reel-studio/engine/fonts/Rubik-700.ttf"
subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", "1.0", "-i", "clips/l8.mp4", "-frames:v", "1", "q/cover_src.png"], check=True)
im = Image.open("q/cover_src.png").convert("RGB").resize((1080, 1920))
a = np.array(im).astype(float)
g = np.clip((np.arange(1920) - 820) / 420, 0, 1)[:, None, None] * 0.82
a = a * (1 - g) + np.array((14, 13, 11)) * g
im = Image.fromarray(a.astype(np.uint8)); d = ImageDraw.Draw(im)
def T(t, sz, y, c):
    x = get_display(t, base_dir="R"); f = ImageFont.truetype(F, sz)
    d.text((540 - d.textlength(x, font=f) / 2, y), x, font=f, fill=c, stroke_width=4, stroke_fill=(14, 13, 11))
T("אתגר 30 יום", 170, 1000, (255, 255, 255))
T("אתם בפנים?", 104, 1190, (255, 87, 34))
T("מתחילים מחר בערב", 66, 1320, (255, 255, 255))
im.save("build/day0-cover.png")
im.resize((540, 960)).save("q/cover.jpg", quality=85)
print("COVER_OK")
