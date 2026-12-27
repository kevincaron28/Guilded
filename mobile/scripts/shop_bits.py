"""The small things of the shop (gen-shop-art.py): what trails and PULL effects throw, cut out of the outfits' own paintings (leaves,
snowflakes, a candle's flame, the plague orb) or drawn here in the same thick outlines, the pictures the shop shows of them, the signs
on the painted name frames, and the coin of the Shinies."""
import math, os, random
from collections import deque
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

BITS = "mobile/scripts/shop-bits/"
INK = (26, 16, 34, 255)
# where each cut piece is in its painting
CUTS = {"leaf0": ("autumn-stag-druid", (1410, 385, 1483, 451)), "leaf1": ("autumn-stag-druid", (1350, 223, 1416, 272)), "leaf2": ("autumn-stag-druid", (1455, 316, 1493, 385)),
        "leaf3": ("autumn-stag-druid", (1252, 261, 1340, 317)), "flake": ("snowy-owl-mage", (1660, 250, 1691, 285)), "flame": ("candle-keeper-priest", (1451, 300, 1476, 342)),
        "orb": ("crow-doctor-warlock", (532, 334, 616, 418))}
# each trail: its things, its light; each PULL: its things, its colour (mobile/src/game/shop.ts and mobile/src/play/looks.ts have the same)
TRAILS = {"leaves": (["leaf0", "leaf1", "leaf2", "leaf3"], (255, 150, 40)), "snow": (["flake"], (140, 200, 255)), "candles": (["flame"], (130, 190, 255)), "moths": (["moth"], (205, 180, 255)),
          "paws": (["paw"], (110, 240, 220)), "feathers": (["feather"], (120, 140, 230)), "bubbles": (["bubble"], (130, 230, 120)), "song": (["note"], (255, 215, 110))}
PULLS = {"leaf_storm": (["leaf0", "leaf1", "leaf2", "leaf3"], (255, 140, 40)), "blizzard": (["flake"], (150, 210, 255)), "moth_moon": (["moth"], (205, 170, 255)),
         "plague_toll": (["orb", "bubble"], (160, 255, 60)), "vigil": (["flame"], (120, 180, 255)), "cherry_gust": (["petal"], (255, 170, 210))}


def piece(im, box):
    """The largest thing in the box, alone."""
    a = np.asarray(im.crop(box)).copy(); on = a[..., 3] > 40; seen = np.zeros(on.shape, bool); best = []
    for y0, x0 in zip(*np.nonzero(on)):
        if seen[y0, x0]: continue
        q, got = deque([(y0, x0)]), []; seen[y0, x0] = True
        while q:
            y, x = q.popleft(); got.append((y, x))
            for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= ny < on.shape[0] and 0 <= nx < on.shape[1] and on[ny, nx] and not seen[ny, nx]: seen[ny, nx] = True; q.append((ny, nx))
        if len(got) > len(best): best = got
    m = np.zeros(on.shape, bool); m[tuple(np.array(best).T)] = True
    a[..., 3] = np.where(m, a[..., 3], 0)
    return Image.fromarray(a, "RGBA")


def draw(paint, s=384):
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0)); paint(ImageDraw.Draw(im)); im = im.crop(im.getbbox()); k = 96 / max(im.size)
    return im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)


def moth(d):
    for s in (1, -1):
        X = lambda v: 192 + s * v
        d.polygon([(X(8), 190), (X(56), 80), (X(150), 50), (X(182), 86), (X(168), 160), (X(112), 212)], fill=(222, 206, 246), outline=INK, width=11)
        d.polygon([(X(8), 200), (X(112), 208), (X(132), 262), (X(104), 316), (X(64), 322), (X(20), 270)], fill=(160, 130, 214), outline=INK, width=11)
        d.ellipse((X(118) - 27, 95, X(118) + 27, 149), fill=(255, 248, 255), outline=(150, 118, 206), width=10); d.ellipse((X(118) - 11, 111, X(118) + 11, 133), fill=INK)
        d.line([(X(6), 122), (X(22), 72), (X(50), 48)], fill=INK, width=9, joint="curve")
    d.ellipse((170, 108, 214, 304), fill=(126, 100, 160), outline=INK, width=10)


def paw(d):
    for grow, c in ((12, (8, 60, 70, 255)), (0, (130, 245, 225, 255))):
        d.ellipse((112 - grow, 172 - grow, 272 + grow, 318 + grow), fill=c)
        for x, y, r in ((68, 152, 35), (140, 92, 39), (244, 92, 39), (316, 152, 35)): d.ellipse((x - r - grow, y - r * 1.25 - grow, x + r + grow, y + r * 1.25 + grow), fill=c)


def feather(d):
    n = 24; pts = [(192 - 74 * math.sin(math.pi * (i / n) ** .8) * (1 - .25 * (i % 4 == 3)), 24 + 300 * i / n) for i in range(n + 1)]
    pts += [(192 + 62 * math.sin(math.pi * (i / n) ** .9) * (1 - .22 * (i % 5 == 2)), 24 + 300 * i / n) for i in range(n, -1, -1)]
    d.polygon(pts, fill=(74, 84, 150), outline=INK, width=11)
    for i in range(3, 21, 3):
        y = 24 + 300 * i / n; w = math.sin(math.pi * i / n)
        for x in (-46 * w, 40 * w): d.line([(192, y + 18), (192 + x, y - 6)], fill=(138, 152, 222), width=8)
    d.line([(192, 40), (192, 370)], fill=(232, 222, 200), width=11)


def bubble(d):
    d.ellipse((34, 34, 350, 350), fill=(130, 235, 130, 80), outline=(150, 245, 140, 255), width=22); d.arc((74, 74, 310, 310), 20, 80, fill=(235, 255, 225, 220), width=14); d.ellipse((96, 82, 172, 142), fill=(255, 255, 255, 235))


def note(d):
    for w, g, c in ((50, 14, INK), (26, 0, (255, 218, 116, 255))):
        d.line([(150, 300), (150, 84), (304, 52), (304, 262)], fill=c, width=w, joint="curve")
        d.ellipse((70 - g, 258 - g, 164 + g, 332 + g), fill=c); d.ellipse((222 - g, 222 - g, 316 + g, 296 + g), fill=c)


def petal(d):
    side = lambda s: [(192 + s * 112 * math.sin(math.pi * (i / 14) ** 1.3), 36 + 300 * i / 14) for i in range(15)]
    d.polygon(side(1) + side(-1)[::-1], fill=(255, 176, 210), outline=(128, 40, 86, 255), width=12)
    d.polygon([(192, 300), (170, 200), (192, 96), (214, 200)], fill=(255, 214, 232))


def bell(d):
    brass, dark = (222, 164, 66, 255), (122, 142, 104, 255)
    d.ellipse((164, 24, 220, 80), outline=INK, width=26); d.ellipse((170, 30, 214, 74), outline=brass, width=12); d.ellipse((160, 290, 224, 354), fill=brass, outline=INK, width=11)
    d.polygon([(192, 66), (250, 90), (276, 170), (290, 240), (330, 296), (54, 296), (94, 240), (108, 170), (134, 90)], fill=dark, outline=INK, width=12)
    d.rounded_rectangle((52, 272, 332, 310), 16, fill=brass, outline=INK, width=11); d.line([(112, 168), (272, 168)], fill=brass, width=16); d.line([(150, 110), (128, 250)], fill=(176, 196, 152), width=14)


def lily(d):
    d.pieslice((30, 60, 354, 330), 300, 250, fill=(104, 164, 62), outline=INK, width=12)
    for a in range(-40, 250, 36): d.line([(192, 195), (192 + 128 * math.cos(math.radians(a)), 195 + 104 * math.sin(math.radians(a)))], fill=(150, 206, 96), width=9)
    for a in (-90, -50, -130, -10, -170): t = math.radians(a); d.polygon([(192, 200), (192 + 70 * math.cos(t - .4), 190 + 70 * math.sin(t - .4)), (192 + 112 * math.cos(t), 190 + 112 * math.sin(t)), (192 + 70 * math.cos(t + .4), 190 + 70 * math.sin(t + .4))], fill=(255, 196, 222), outline=INK, width=8)
    d.ellipse((166, 160, 218, 208), fill=(255, 214, 96), outline=INK, width=8)


def coin(big=256):
    """A Shiny: a bottle cap polished like a coin, with the raccoon's paw struck into it."""
    n = big * 3; c, R = n / 2, n * .46; im = Image.new("RGBA", (n, n), (0, 0, 0, 0)); d = ImageDraw.Draw(im); ink = (24, 14, 44, 255)
    cap = lambda r: [(c + math.cos(a) * (r + R * .055 * math.cos(21 * a)), c + math.sin(a) * (r + R * .055 * math.cos(21 * a))) for a in np.linspace(0, 2 * math.pi, 900)]
    yy, xx = np.mgrid[0:n, 0:n]; light = np.clip(.5 - ((xx - c) + (yy - c) * 1.2) / (R * 3.2), 0, 1)
    def metal(shape, lo, hi, gain=1.0):
        m = Image.new("L", (n, n), 0); shape(ImageDraw.Draw(m)); lo, hi = np.array(lo), np.array(hi)
        im.paste(Image.fromarray((lo + (hi - lo) * np.clip(light * gain, 0, 1)[..., None]).astype(np.uint8), "RGB"), (0, 0), m)
    disc = lambda q, r, **k: q.ellipse((c - r, c - r, c + r, c + r), **k)
    d.polygon(cap(R * .95), fill=ink); metal(lambda q: q.polygon(cap(R * .89), fill=255), (70, 58, 150), (236, 232, 255))
    for i in range(21):
        a = (i + .5) / 21 * 2 * math.pi; d.line([(c + math.cos(a) * R * .74, c + math.sin(a) * R * .74), (c + math.cos(a) * R * .86, c + math.sin(a) * R * .86)], fill=(48, 36, 104, 255), width=int(R * .03))
    disc(d, R * .74, fill=ink); metal(lambda q: disc(q, R * .68, fill=255), (18, 128, 140), (150, 255, 240), 1.15)
    for ox, oy, col in ((R * .02, R * .035, (6, 70, 84, 255)), (0, 0, (240, 255, 250, 255))):
        d.ellipse((c - R * .27 + ox, c - R * .02 + oy, c + R * .27 + ox, c + R * .44 + oy), fill=col)
        for x, y, rx, ry in ((-.36, -.06, .105, .15), (-.15, -.30, .115, .165), (.15, -.30, .115, .165), (.36, -.06, .105, .15)): d.ellipse((c + R * (x - rx) + ox, c + R * (y - ry) + oy, c + R * (x + rx) + ox, c + R * (y + ry) + oy), fill=col)
    for a, long in ((0, .26), (90, .26), (45, .12), (135, .12)):   # a glint
        t = math.radians(a); gx, gy = c + R * .62, c - R * .62; dx, dy, px, py = math.cos(t) * R * long, math.sin(t) * R * long, -math.sin(t) * R * .035, math.cos(t) * R * .035
        d.polygon([(gx + dx, gy + dy), (gx + px, gy + py), (gx - dx, gy - dy), (gx - px, gy - py)], fill=(255, 255, 255, 255))
    return im.resize((big, big), Image.LANCZOS)


def put(im, bit, x, y, size, turn=0, alpha=1.0):
    k = size / max(bit.size); q = bit.resize((max(1, round(bit.width * k)), max(1, round(bit.height * k))), Image.LANCZOS).rotate(turn, Image.BICUBIC, expand=True)
    if alpha < 1: q.putalpha(q.getchannel("A").point(lambda v: int(v * alpha)))
    x, y = int(x - q.width / 2), int(y - q.height / 2); layer = Image.new("RGBA", im.size, (0, 0, 0, 0)); layer.paste(q, (x, y)); im.alpha_composite(layer)


def make(paintings, out, trim, sized):
    os.makedirs(BITS, exist_ok=True); bits = {n: piece(paintings[f], b) for n, (f, b) in CUTS.items()}
    bits.update({f.__name__: draw(f) for f in (moth, paw, feather, bubble, note, petal, bell, lily)})
    for n, im in bits.items():
        bits[n] = im = im.crop(im.getbbox())
        if n not in ("bell", "lily"): im.save(f"{BITS}{n}.webp", lossless=True)
    for n in ("bell", "moth", "flame", "lily", "feather", "leaf0"): sized(bits[n], *(round(v * 72 / max(bits[n].size)) for v in bits[n].size)).save(f"{out}mark-{n}.webp", quality=90)
    for n, (things, light) in TRAILS.items():
        r = random.Random(n); im = Image.new("RGBA", (420, 230), (0, 0, 0, 0)); steps = 9 if n == "paws" else 20
        for j in range(steps):
            u = 1 - j / steps   # 1 at the far end, 0 at the hero's feet
            x, y = 390 - u * 360, 130 + math.sin(u * 5) * 34 + ((24 if j % 2 else -24) if n == "paws" else r.uniform(-34, 30))
            put(im, bits[r.choice(things)], x, y, 48 if n == "paws" else (62 - 28 * u) * r.uniform(.8, 1.15), -90 if n == "paws" else r.uniform(-180, 180) if n in ("leaves", "feathers") else r.uniform(-25, 25), max(.25, 1 - u * .85))
        im.save(f"{out}trail_{n}.webp", quality=86)
    for n, (things, c) in PULLS.items():
        r = random.Random(n); im = Image.new("RGBA", (560, 560), (0, 0, 0, 0)); glow = Image.new("RGBA", im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(glow)
        d.ellipse((60, 60, 500, 500), fill=(*c, 60)); d.ellipse((62, 62, 498, 498), outline=(*c, 255), width=20); d.ellipse((112, 112, 448, 448), outline=(255, 255, 255, 170), width=7)
        for j in range(20):
            a = j / 20 * 2 * math.pi + .1; a0, a1 = (80, 214) if j % 2 else (104, 176); d.line([(280 + math.cos(a) * a0, 280 + math.sin(a) * a0), (280 + math.cos(a) * a1, 280 + math.sin(a) * a1)], fill=(*(min(255, v + 60) for v in c), 150), width=6)
        im.alpha_composite(glow.filter(ImageFilter.GaussianBlur(9))); im.alpha_composite(glow.filter(ImageFilter.GaussianBlur(1.2)))
        for j in range(30):
            a = j * 2.399; far = 128 + (j / 30) ** .7 * 112; put(im, bits[r.choice(things)], 280 + math.cos(a) * far, 280 + math.sin(a) * far, r.uniform(38, 66), -math.degrees(a) - 60 if things[0] in ("leaf0", "petal") else r.uniform(-20, 20))
        im.save(f"{out}pull_{n}.webp", quality=84)
    coin().save(f"{out}shinies.webp", quality=92)
