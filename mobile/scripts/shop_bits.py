"""The small things of the shop (gen-shop-art.py): what trails and PULL effects throw, cut out of the outfits' own paintings (leaves,
snowflakes, a candle's flame, the plague orb) or drawn here in the same thick outlines, the pictures the shop shows of them, the signs
on the painted name frames, and the coin of the Shinies."""
import math, os, random
from collections import deque
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from shop_sigils import sigil

BITS = "mobile/scripts/shop-bits/"
INK = (26, 16, 34, 255)
# where each cut piece is in its painting
CUTS = {"leaf0": ("autumn-stag-druid", (1410, 385, 1483, 451)), "leaf1": ("autumn-stag-druid", (1350, 223, 1416, 272)), "leaf2": ("autumn-stag-druid", (1455, 316, 1493, 385)),
        "leaf3": ("autumn-stag-druid", (1252, 261, 1340, 317)), 
        "orb": ("crow-doctor-warlock", (532, 334, 616, 418))}
# each trail: its things, its light (mobile/src/play/looks.ts has the same); the PULLs' big signs are in shop_sigils.py
TRAILS = {"leaves": (["leaf0", "leaf1", "leaf2", "leaf3"], (255, 150, 40)), "snow": (["flake"], (140, 200, 255)), "candles": (["flame"], (130, 190, 255)), "moths": (["moth"], (205, 180, 255)),
          "paws": (["paw"], (110, 240, 220)), "feathers": (["feather"], (120, 140, 230)), "bubbles": (["bubble"], (130, 230, 120)), "song": (["note"], (255, 215, 110))}
PULLS = ("leaf_storm", "blizzard", "moth_moon", "plague_toll", "vigil", "cherry_gust")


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


def shade(im, r=15):
    """Gives a flat drawing a round body: light from the top left, shadow opposite, a gleam where it bulges most."""
    a = np.asarray(im).astype(float); on = a[..., 3] / 255; v = a[..., :3].max(-1) / 255 * on
    h = np.asarray(Image.fromarray((v * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(float) / 255
    gy, gx = np.gradient(h); k = np.clip(-(gx + gy * 1.25) * r * 2.1, -1, 1) * -1; c = a[..., :3]; paint = np.clip((v - 0.3) / 0.25, 0, 1)
    lit = np.where(k[..., None] > 0, c + (255 - c) * np.clip(k, 0, 1)[..., None] * 0.75, c * (1 + np.clip(k, -1, 0)[..., None] * 0.5))
    return Image.fromarray(np.dstack([c + (lit - c) * paint[..., None], a[..., 3]]).clip(0, 255).astype(np.uint8), "RGBA")


def draw(paint, s=384):
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0)); paint(ImageDraw.Draw(im)); im = im if paint in (bubble, flame) else shade(im); im = im.crop(im.getbbox()); k = 96 / max(im.size)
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


def flake(d):
    for w, g, c in ((44, 9, (34, 62, 170, 255)), (20, 0, (226, 244, 255, 255))):
        for j in range(6):
            a = j / 6 * 2 * math.pi - math.pi / 2; at = lambda f, t=a, o=(192, 192): (o[0] + math.cos(t) * f, o[1] + math.sin(t) * f); d.line([(192, 192), at(168)], fill=c, width=w)
            for f, l in ((66, 40), (112, 46)):
                for s in (1, -1): d.line([at(f), at(l, a + s * 0.95, at(f))], fill=c, width=w - 4); q = at(l, a + s * 0.95, at(f)); e = (w - 4) / 2; d.ellipse((q[0] - e, q[1] - e, q[0] + e, q[1] + e), fill=c)
            q = at(168); e = w / 2; d.ellipse((q[0] - e, q[1] - e, q[0] + e, q[1] + e), fill=c)
    d.ellipse((160, 160, 224, 224), fill=(150, 206, 255), outline=(34, 62, 170), width=9)


def flame(d):
    for k, c in ((1, (22, 44, 150, 255)), (0.9, (48, 118, 255, 255)), (0.66, (124, 204, 255, 255)), (0.4, (255, 255, 255, 255))):
        side = lambda s: [(192 + s * 104 * k * math.sin(math.pi * u ** 0.62) * (1 - 0.25 * u) + 40 * k * math.sin(u * 3.6) * u, 344 - (1 - k) * 34 - 320 * k * u) for u in np.linspace(0, 1, 40)]
        d.polygon(side(1) + side(-1)[::-1], fill=c)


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
    bits.update({f.__name__: draw(f) for f in (moth, paw, feather, bubble, note, petal, bell, lily, flake, flame)})
    for n, im in bits.items():
        bits[n] = im = im.crop(im.getbbox())
        if n not in ("bell", "lily"): im.save(f"{BITS}{n}.webp", lossless=True)
    for n in ("bell", "moth", "flame", "lily", "feather", "leaf0"): sized(bits[n], *(round(v * 72 / max(bits[n].size)) for v in bits[n].size)).save(f"{out}mark-{n}.webp", quality=90)
    for n, (things, light) in TRAILS.items():
        r = random.Random(n); W, H = 640, 330; im = Image.new("RGBA", (W, H), (0, 0, 0, 0)); steps = 9 if n == "paws" else 15
        path = lambda u: (W - 100 - u * (W - 160), H * 0.56 + math.sin(u * 5) * 52)   # u: 1 at the far end, 0 at the hero's feet
        wake = Image.new("RGBA", im.size, (*light, 0)); d = ImageDraw.Draw(wake)
        for j in range(22):   # brushed streaks of its light, closing on the feet
            off, u0, u1, w = r.uniform(-1, 1), r.uniform(0, 0.25), r.uniform(0.55, 1), r.uniform(3, 12); last = None
            for q in range(61):
                u = u0 + (u1 - u0) * q / 60; x, y = path(u); y += off * 46 * (0.35 + 0.65 * math.sin(math.pi * min(1, u * 1.5 + 0.12))); f = math.sin(math.pi * q / 60) ** 0.6
                if last: d.line([last, (x, y)], fill=(*light, int(150 * f * (1 - 0.6 * u))), width=max(1, round(w * f)))
                last = (x, y)
        im.alpha_composite(wake.filter(ImageFilter.GaussianBlur(14))); im.alpha_composite(wake.filter(ImageFilter.GaussianBlur(1.6)))
        for j in range(26 if n != "paws" else 8):   # sparks in the wake
            u = r.random() ** 1.4; x, y = path(u); x += r.uniform(-30, 30); y += r.uniform(-62, 58); q = r.uniform(3, 8) * (1 - 0.5 * u); d = ImageDraw.Draw(im); c = (*[min(255, v + 70) for v in light], int(230 * (1 - u * 0.7)))
            d.polygon([(x, y - q * 2), (x + q * 0.5, y - q * 0.5), (x + q * 2, y), (x + q * 0.5, y + q * 0.5), (x, y + q * 2), (x - q * 0.5, y + q * 0.5), (x - q * 2, y), (x - q * 0.5, y - q * 0.5)], fill=c)
        for j in range(steps):
            u = 1 - j / steps; x, y = path(u); y += (38 if j % 2 else -38) if n == "paws" else r.uniform(-50, 46)
            put(im, bits[r.choice(things)], x, y, 78 if n == "paws" else (104 - 50 * u) * r.uniform(.8, 1.2), -90 if n == "paws" else r.uniform(-180, 180) if n in ("leaves", "feathers") else r.uniform(-25, 25), max(.3, 1 - u * .8))
        im.save(f"{out}trail_{n}.webp", quality=88)
    art = lambda name: Image.open(f"{out}{name}.webp").convert("RGBA")
    for n in PULLS: sigil(n, art, bits).save(f"{out}pull_{n}.webp", quality=88)
    coin().save(f"{out}shinies.webp", quality=92)
