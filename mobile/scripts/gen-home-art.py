#!/usr/bin/env python3
"""Trash Pull's home screen backgrounds and its PULL! plate, put together from the game's own art (mobile/assets/play).
One 720 x 1560 picture per zone: the zone's painted banner as the sky, its monsters closing in behind the hero, and darkness at the
top and bottom where the words go. A painted scene for a zone (docs/plans/TRASH_PULL_ART_TODO.md, home-<zone>.webp) simply replaces
the file. Run from the repo root: python3 mobile/scripts/gen-home-art.py  (needs Pillow)"""
import os, random
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

A = "mobile/assets/play/"
OUT = "mobile/assets/game/home/"
W, H = 720, 1560
ROAD = ("brightvale", "harrowfields", "gloamwood", "mirefen", "sunscar", "frosthollow", "cinderdeep", "blightmarch")
def pools():
    """Each zone's monsters, read from content.ts so the two never drift."""
    import re
    text = open("mobile/src/campaign/content.ts", encoding="utf8").read()
    out = {}
    for m in re.finditer(r'zone\("(\w+)".*?\{ 1: \[(.*?)\], 2: \[(.*?)\], 3: \[(.*?)\], elite', text, re.S):
        out[m.group(1)] = re.findall(r'"(\w+)"', ",".join(m.groups()[1:]))
    return out

def ramp(stops):
    """A column of alpha, straight lines between (y, alpha) points."""
    col = Image.new("L", (1, H))
    for y in range(H):
        for (y0, a0), (y1, a1) in zip(stops, stops[1:]):
            if y0 <= y <= y1:
                col.putpixel((0, y), int(a0 + (a1 - a0) * (y - y0) / max(1, y1 - y0)))
                break
    return col.resize((W, H))

def scene(zone, monsters):
    random.seed(zone)
    sky = Image.open(f"{A}banners/{zone}.jpg").convert("RGB")
    h = 1120
    sky = sky.resize((int(sky.width * h / sky.height), h), Image.LANCZOS)
    x = (sky.width - W) // 2
    im = Image.new("RGB", (W, H), (14, 8, 20))
    im.paste(sky.crop((x, 0, x + W, h)), (0, 60))
    im.paste(sky.crop((x, 0, x + W, 60)).transpose(Image.FLIP_TOP_BOTTOM), (0, 0))
    # the ground runs on into the dark
    ground = sky.crop((x, h - 330, x + W, h)).transpose(Image.FLIP_TOP_BOTTOM).filter(ImageFilter.GaussianBlur(7)).resize((W, H - h - 60))
    im.paste(ground, (0, h + 60))
    im.paste((12, 6, 20), (0, 0), ramp([(0, 175), (230, 90), (520, 20), (900, 40), (1130, 150), (1300, 225), (H, 250)]))
    # the crowd behind the hero, three rows, the far ones small and dim
    for row, (y, size, n, light) in enumerate([(770, 118, 9, 0.42), (850, 150, 8, 0.6), (940, 190, 6, 0.82)]):
        for i in range(n):
            name = monsters[(i * 2 + row) % min(len(monsters), 5)]
            p = f"{A}painted/m-{name}.png"
            if not os.path.exists(p):
                continue
            s = Image.open(p).convert("RGBA")
            k = size * random.uniform(0.9, 1.15) / max(s.size)
            s = s.resize((int(s.width * k), int(s.height * k)), Image.LANCZOS)
            cx = int((i + 0.5) * W / n + random.uniform(-18, 18))
            if row == 2 and abs(cx - W / 2) < 130:
                continue  # the hero stands there
            if cx > W / 2:
                s = s.transpose(Image.FLIP_LEFT_RIGHT)
            a = s.getchannel("A")
            s = ImageEnhance.Brightness(s.convert("RGB")).enhance(light)
            im.paste(s, (cx - s.width // 2, y - s.height + int(random.uniform(-14, 14))), a)
    # a pool of warm light where the hero stands
    glow = Image.new("L", (W, H), 0)
    ImageDraw.Draw(glow).ellipse((90, 930, W - 90, 1170), fill=120)
    im.paste((190, 104, 52), (0, 0), glow.filter(ImageFilter.GaussianBlur(70)))
    im.save(f"{OUT}home-{zone}.webp", quality=74, method=6)

def plate():
    """The big button: a cut-corner gold plate with a lip, a shine and a bright rim."""
    s, w, h = 2, 660, 190
    def shape(d, box, cut, fill):
        x0, y0, x1, y1 = box
        d.polygon([(x0 + cut, y0), (x1 - cut, y0), (x1, y0 + cut), (x1, y1 - cut), (x1 - cut, y1), (x0 + cut, y1), (x0, y1 - cut), (x0, y0 + cut)], fill=fill)
    im = Image.new("RGBA", (w * s, h * s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    shape(d, (4 * s, 14 * s, (w - 4) * s, (h - 2) * s), 34 * s, (58, 20, 6, 255))
    shape(d, (8 * s, 14 * s, (w - 8) * s, (h - 8) * s), 32 * s, (150, 66, 12, 255))
    shape(d, (4 * s, 2 * s, (w - 4) * s, (h - 24) * s), 34 * s, (92, 36, 8, 255))
    mask = Image.new("L", im.size, 0)
    shape(ImageDraw.Draw(mask), (9 * s, 7 * s, (w - 9) * s, (h - 29) * s), 31 * s, 255)
    grad = Image.new("RGBA", im.size)
    for y in range(im.height):
        t = min(1, y / ((h - 29) * s))
        c = tuple(int(a + (b - a) * t) for a, b in zip((255, 214, 92), (240, 138, 24)))
        ImageDraw.Draw(grad).line((0, y, im.width, y), fill=c + (255,))
    g = ImageDraw.Draw(grad)
    g.rectangle((0, 0, im.width, 12 * s), fill=(255, 240, 176, 255))
    shine = Image.new("RGBA", im.size, (0, 0, 0, 0))
    ImageDraw.Draw(shine).polygon([(500 * s, 0), (560 * s, 0), (510 * s, h * s), (450 * s, h * s)], fill=(255, 246, 210, 90))
    ImageDraw.Draw(shine).polygon([(576 * s, 0), (592 * s, 0), (542 * s, h * s), (526 * s, h * s)], fill=(255, 246, 210, 70))
    im.paste(Image.alpha_composite(grad, shine), (0, 0), mask)
    im.resize((w * 3 // 2, h * 3 // 2), Image.LANCZOS).save(f"{OUT}pull-plate.webp", quality=86, method=6)

os.makedirs(OUT, exist_ok=True)
for zone, monsters in pools().items():
    if zone in ROAD and os.path.exists(f"{A}banners/{zone}.jpg"):
        scene(zone, monsters)
plate()
print(sorted((f, os.path.getsize(OUT + f)) for f in os.listdir(OUT)))
