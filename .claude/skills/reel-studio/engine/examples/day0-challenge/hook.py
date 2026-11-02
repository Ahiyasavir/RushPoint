# -*- coding: utf-8 -*-
"""Double hook: incoming call, thumb slides, the kitchen is revealed behind the thumb, door shuts on the drop."""
import subprocess, math, numpy as np, soundfile as sf
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import skia
RD = Path(__file__).resolve().parent
W, H, FPS = 1080, 1920, 30
RING, WIPE = 1.6, 0.8
R = str(RD.parents[1] / "x")
F = r"C:/Users/savir/Projects/Rushpoint/.claude/skills/reel-studio/engine/fonts/Rubik-700.ttf"
def font(s): return ImageFont.truetype(F, s)
PATH = "M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"
def icon(size, col):
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 24 24"><path d="{PATH}" fill="rgb{col}"/></svg>'
    st = skia.MemoryStream(svg.encode()); dom = skia.SVGDOM.MakeFromStream(st)
    sf_ = skia.Surface(size, size); c = sf_.getCanvas(); c.clear(skia.ColorTRANSPARENT); dom.setContainerSize(skia.Size(size, size)); dom.render(c)
    return Image.fromarray(sf_.makeImageSnapshot().toarray(colorType=skia.kRGBA_8888_ColorType), "RGBA")
TH = 142; PX0, PX1, PY = 130, 950, 1205; PH = 174
ICON = icon(84, (40, 180, 75))
LIGHT = r"C:/Windows/Fonts/segoeuil.ttf"; REG = r"C:/Windows/Fonts/segoeui.ttf"; SEMI = r"C:/Windows/Fonts/seguisb.ttf"
def lf(s): return ImageFont.truetype(LIGHT, s)
def rf(s): return ImageFont.truetype(REG, s)
def sf_(s): return ImageFont.truetype(SEMI, s)
def status(d, S, al):
    d.text((70 * S, 44 * S), "19:30", font=sf_(40 * S), fill=(255, 255, 255, al))
    d.rounded_rectangle((405 * S, 34 * S, 675 * S, 104 * S), 35 * S, fill=(0, 0, 0, 255))
    for i, h in enumerate((12, 18, 24, 30)):
        d.rounded_rectangle(((850 + i * 13) * S, (78 - h) * S, (859 + i * 13) * S, 78 * S), 2 * S, fill=(255, 255, 255, al))
    d.arc((918 * S, 48 * S, 958 * S, 88 * S), 215, 325, fill=(255, 255, 255, al), width=6 * S)
    d.arc((928 * S, 60 * S, 948 * S, 80 * S), 215, 325, fill=(255, 255, 255, al), width=6 * S)
    d.rounded_rectangle((968 * S, 50 * S, 1022 * S, 78 * S), 8 * S, outline=(255, 255, 255, al), width=2 * S)
    d.rounded_rectangle((972 * S, 54 * S, 1012 * S, 74 * S), 5 * S, fill=(255, 255, 255, al))
def ctr(d, t, f, y, fill):
    d.text((W * 2 / 2 - d.textlength(t, font=f) / 2, y), t, font=f, fill=fill)
def ui(t, slide):
    S = 2; im = Image.new("RGBA", (W * S, H * S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    fade = 1 - slide; al = int(255 * fade)
    status(d, S, al)
    ctr(d, "New Challenge", lf(106 * S), 290 * S, (255, 255, 255, al))
    ctr(d, "mobile", rf(44 * S), 440 * S, (235, 235, 235, int(210 * fade)))
    for cx, lab in ((290, "Remind Me"), (790, "Message")):
        f = rf(34 * S); w = d.textlength(lab, font=f)
        d.text((cx * S - w / 2, 1120 * S), lab, font=f, fill=(235, 235, 235, int(220 * fade)))
    d.ellipse((262 * S, 1050 * S, 318 * S, 1106 * S), outline=(235, 235, 235, int(220 * fade)), width=5 * S)
    d.line((290 * S, 1062 * S, 290 * S, 1080 * S, 302 * S, 1088 * S), fill=(235, 235, 235, int(220 * fade)), width=5 * S)
    d.rounded_rectangle((762 * S, 1052 * S, 818 * S, 1098 * S), 16 * S, fill=(235, 235, 235, int(220 * fade)))
    d.rounded_rectangle((PX0 * S, PY * S, PX1 * S, (PY + PH) * S), PH * S // 2, fill=(255, 255, 255, int(46 * max(fade, .25))))
    x = PX0 + 16 + (PX1 - PX0 - 32 - TH) * slide
    if slide < 0.5:
        msg = "slide to answer"; f = lf(60 * S); tx = (PX0 + 235) * S; base = int(170 * (1 - slide * 2))
        d.text((tx, (PY + 42) * S), msg, font=f, fill=(255, 255, 255, base))
        tw = int(d.textlength(msg, font=f)); hl = Image.new("L", im.size, 0); hd = ImageDraw.Draw(hl)
        sx = tx - 240 + ((t * 0.75) % 1) * (tw + 480)
        hd.rectangle((sx, 0, sx + 240, im.height), fill=255); hl = hl.filter(ImageFilter.GaussianBlur(70))
        tl = Image.new("RGBA", im.size, (0, 0, 0, 0)); ImageDraw.Draw(tl).text((tx, (PY + 42) * S), msg, font=f, fill=(255, 255, 255, 255 - base))
        tl.putalpha(Image.fromarray((np.array(tl.getchannel("A")).astype(float) * np.array(hl) / 255).astype(np.uint8))); im.alpha_composite(tl)
    d = ImageDraw.Draw(im); d.ellipse((x * S, (PY + 16) * S, (x + TH) * S, (PY + 16 + TH) * S), fill=(255, 255, 255, 255))
    small = im.resize((W, H), Image.LANCZOS)
    small.alpha_composite(ICON, (int(x + (TH - 84) / 2), PY + 16 + 29))
    return small, int(x + TH / 2)
frames = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", str(RD / "clips/door2.mp4"), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout, np.uint8).reshape(-1, H, W, 3)
nr, nw = round(RING * FPS), round(WIPE * FPS)
WALL = Image.fromarray(frames[0]).resize((270, 480)).filter(ImageFilter.GaussianBlur(26)).resize((W, H), Image.BICUBIC)
WALL = Image.fromarray((np.array(WALL).astype(float) * 0.30).astype(np.uint8))
p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", str(RD / "clips/hook.mp4")], stdin=subprocess.PIPE)
for f in range(nr + nw):
    t = f / FPS
    slide = 0.0 if f < nr else ((f - nr + 1) / nw) ** 2 * (3 - 2 * (f - nr + 1) / nw)
    bg = WALL.copy()
    edge_ui, edge = ui(t, slide)
    if f >= nr:
        src = Image.fromarray(frames[min(f - nr, len(frames) - 1)])
        edge_x = int((W + 120) * slide) - 60
        m = Image.new("L", (W, H), 0); ImageDraw.Draw(m).rectangle((0, 0, max(0, edge_x), H), fill=255)
        bg.paste(src, (0, 0), m.filter(ImageFilter.GaussianBlur(14)))
    bg = bg.convert("RGBA"); bg.alpha_composite(edge_ui)
    p.stdin.write(np.array(bg.convert("RGB")).tobytes())
p.stdin.close(); p.wait()
print("HOOK_OK", nr + nw, len(frames))
