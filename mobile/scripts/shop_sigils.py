"""The big sign each PULL of the shop throws up (gen-shop-art.py): a vortex of leaves, a star of ice, a moth before its moon, a tolling
bell, a wheel of candle flames, a cherry blossom. Made of light, from the shop's own paintings where there is one, so all six have
their own shape in a fight and on the shelf, not only their own colour."""
import math, random
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

N = 1120   # painted at twice the shelf's size
C = N / 2


def light(im, dark, mid, lit=(255, 255, 255), low=0.3):
    """A painting turned to light: its darks thin out, its brights burn."""
    a = np.asarray(im.convert("RGBA")).astype(float); v = (0.35 * a[..., 0] + 0.5 * a[..., 1] + 0.15 * a[..., 2]) / 255
    inside = v[a[..., 3] > 128]; lo, hi = np.percentile(inside, 4), np.percentile(inside, 97); v = np.clip((v - lo) / (hi - lo), 0, 1)
    k, m, l = (np.array(c, float) for c in (dark, mid, lit)); t = v[..., None]
    c = np.where(t < 0.55, k + (m - k) * t / 0.55, m + (l - m) * (t - 0.55) / 0.45)
    return Image.fromarray(np.dstack([c, a[..., 3] * (low + (1 - low) * np.clip(v * 1.5, 0, 1))]).astype(np.uint8), "RGBA")


def trim(im): return im.crop(im.getchannel("A").point(lambda v: 255 if v > 60 else 0).getbbox())


def blank(): return Image.new("RGBA", (N, N), (0, 0, 0, 0))


def glow(im, color, radius, gain=1.0):
    """The same shape as a soft light of one colour, to lie under it."""
    a = im.getchannel("A").filter(ImageFilter.GaussianBlur(radius)).point(lambda v: min(255, int(v * gain)))
    out = Image.new("RGBA", im.size, (*color, 0)); out.putalpha(a); return out


def lay(im, thing, x, y, width, turn=0.0, alpha=1.0):
    k = width / thing.width; q = thing.resize((max(1, round(width)), max(1, round(thing.height * k))), Image.LANCZOS)
    if turn: q = q.rotate(turn, Image.BICUBIC, expand=True)
    if alpha < 1: q.putalpha(q.getchannel("A").point(lambda v: int(v * alpha)))
    layer = Image.new("RGBA", im.size, (0, 0, 0, 0)); layer.paste(q, (round(x - q.width / 2), round(y - q.height / 2))); im.alpha_composite(layer)


def disc(color, r, strength=150, power=1.6, hollow=0.0):
    """A round light, brightest in the middle or (hollow) at its rim."""
    yy, xx = np.mgrid[0:N, 0:N]; d = np.hypot(xx - C, yy - C) / r
    a = np.clip(1 - d, 0, 1) ** power if not hollow else np.exp(-((d - 1) / hollow) ** 2)
    out = np.zeros((N, N, 4)); out[..., :3] = color; out[..., 3] = a * strength
    return Image.fromarray(out.clip(0, 255).astype(np.uint8), "RGBA")


def strokes(r, arms, turns, color, lit, inner=70, outer=520, lines=16, wide=0.5):
    """Brushed arcs winding out from the middle: `turns` of a circle from first to last."""
    im = blank(); d = ImageDraw.Draw(im)
    for arm in range(arms):
        for j in range(lines):
            off = (r.random() - 0.5) * wide; start = r.uniform(0, 0.35); end = r.uniform(0.7, 1); thick = r.uniform(3, 15); mix = r.random()
            c = tuple(round(a + (b - a) * mix ** 2) for a, b in zip(color, lit)); last = None
            for s in range(61):
                u = start + (end - start) * s / 60; rad = inner + (outer - inner) * u ** 0.9; a = arm / arms * 2 * math.pi + off + u * turns * 2 * math.pi
                p = (C + math.cos(a) * rad, C + math.sin(a) * rad); f = math.sin(math.pi * s / 60) ** 0.7
                if last: d.line([last, p], fill=(*c, int(210 * f)), width=max(1, round(thick * f * (0.4 + 0.9 * u))))
                last = p
    return im.filter(ImageFilter.GaussianBlur(1.4))


def vortex(art, bits):
    r = random.Random("leaves"); im = disc((255, 130, 20), 540, 215, 1.2); arms = strokes(r, 4, 0.6, (255, 120, 16), (255, 240, 160), inner=40, lines=30, wide=0.95)
    im.alpha_composite(glow(arms, (255, 110, 10), 26, 0.8)); im.alpha_composite(arms)
    for j in range(52):
        u = (j % 13 + r.random() * 0.8) / 13; a = (j // 13) / 4 * 2 * math.pi + 0.1 + u * 0.6 * 2 * math.pi + r.uniform(-0.2, 0.2); rad = 90 + 400 * u ** 0.9
        lay(im, bits[f"leaf{r.randrange(4)}"], C + math.cos(a) * rad, C + math.sin(a) * rad, (58 + 92 * u) * r.uniform(0.85, 1.15), -math.degrees(a) + r.uniform(-60, 60))
    return im


def shard(d, a, long, wide, base, light_, dark):
    """One splinter of ice: a kite of four facets."""
    ux, uy, px, py = math.cos(a), math.sin(a), -math.sin(a), math.cos(a); at = lambda f, s: (C + ux * f + px * s, C + uy * f + py * s)
    tip, left, right, root, mid = at(long, 0), at(long * 0.55, wide), at(long * 0.55, -wide), at(base, 0), at(long * 0.62, 0)
    d.polygon([tip, left, mid], fill=light_); d.polygon([tip, right, mid], fill=dark); d.polygon([root, left, mid], fill=tuple((a + b) // 2 for a, b in zip(light_, dark))); d.polygon([root, right, mid], fill=(*[int(c * 0.82) for c in dark[:3]], dark[3]))
    d.line([root, tip], fill=(255, 255, 255, 235), width=5); d.line([tip, left, root, right, tip], fill=(236, 250, 255, 255), width=5, joint="curve")


def frost(art, bits):
    r = random.Random("ice"); im = disc((90, 170, 255), 520, 120); top = blank(); d = ImageDraw.Draw(top)
    for j in range(24): a = j / 24 * 2 * math.pi + r.uniform(-0.05, 0.05); shard(d, a, r.uniform(270, 380), 15, 120, (190, 232, 255, 200), (70, 140, 235, 190))
    for j in range(6): shard(d, j / 6 * 2 * math.pi + math.pi / 6, 420, 44, 90, (214, 242, 255, 235), (82, 156, 245, 225))
    for j in range(6):
        a = j / 6 * 2 * math.pi - math.pi / 2; shard(d, a, 535, 64, 60, (240, 251, 255, 250), (104, 178, 252, 240))
        for f, l in ((250, 105), (345, 84), (430, 56)):   # the branches of a snowflake
            for s in (1, -1):
                x, y = C + math.cos(a) * f, C + math.sin(a) * f; b = a + s * 0.95; tip = (x + math.cos(b) * l, y + math.sin(b) * l)
                d.line([(x, y), tip], fill=(60, 130, 230, 255), width=21); d.line([(x, y), tip], fill=(232, 248, 255, 255), width=12)
    im.alpha_composite(glow(top, (110, 190, 255), 30, 1.0)); im.alpha_composite(top)
    for j in range(16): a = j * 2.399; lay(im, bits["flake"], C + math.cos(a) * r.uniform(400, 520), C + math.sin(a) * r.uniform(400, 520), r.uniform(44, 84), r.uniform(0, 60))
    return im


def moon(art, bits):
    im = disc((130, 80, 255), 540, 130); m = Image.new("L", (N, N), 0); d = ImageDraw.Draw(m); d.ellipse((C - 430, C - 450, C + 430, C + 410), fill=255)
    a = np.asarray(m).astype(float); yy, xx = np.mgrid[0:N, 0:N]; shade = np.clip(1.05 - np.hypot(xx - C + 130, yy - C + 170) / 760, 0.25, 1)
    r = np.random.RandomState(5)
    for _ in range(26):   # craters
        cx, cy, q = C + r.uniform(-360, 360), C - 20 + r.uniform(-360, 360), r.uniform(18, 74); e = np.hypot(xx - cx, yy - cy) / q
        shade -= np.where(e < 1, 0.13, 0) - np.where((e >= 1) & (e < 1.18), 0.07, 0)
    face = np.array((112, 84, 190)) + (np.array((238, 226, 255)) - np.array((112, 84, 190))) * shade.clip(0, 1)[..., None]
    ball = Image.fromarray(np.dstack([face, a * 0.62]).astype(np.uint8), "RGBA"); im.alpha_composite(glow(ball, (170, 130, 255), 40, 1.1)); im.alpha_composite(ball)
    wings = light(art("moth_wings"), (74, 34, 140), (196, 150, 255), (255, 250, 255), 0.72); moth = blank(); lay(moth, wings, C, C + 34, 900)
    b = Image.new("RGBA", (N, N), (0, 0, 0, 0)); q = ImageDraw.Draw(b)
    for s in (1, -1): q.line([(C + s * 12, C - 150), (C + s * 46, C - 250), (C + s * 120, C - 318)], fill=(255, 246, 255, 255), width=12, joint="curve")
    for y, w in ((-150, 44), (-90, 60), (-20, 56), (50, 48), (112, 38), (166, 26)): 
        q.ellipse((C - w, C + y - 44, C + w, C + y + 44), fill=(176, 134, 240, 255), outline=(92, 50, 160, 255), width=8)
        for k in range(-6, 7): x = C + w * 0.86 * math.sin(k / 6 * 1.4); q.line([(x, C + y - 20 * math.cos(k / 6 * 1.4)), (x + k * 1.6, C + y + 34 * math.cos(k / 6 * 1.4))], fill=(252, 240, 255, 255) if k % 2 else (214, 178, 255, 255), width=6)
    moth.alpha_composite(b); im.alpha_composite(glow(moth, (200, 140, 255), 22, 0.9)); im.alpha_composite(moth)
    return im


def toll(art, bits):
    im = disc((90, 220, 20), 540, 120); top = blank(); d = ImageDraw.Draw(top)
    for side in (0, 180):   # the sound going out on both sides
        for j, rad in enumerate((345, 425, 505)): d.arc((C - rad, C - rad, C + rad, C + rad), side - 38 + j * 3, side + 38 - j * 3, fill=(190, 255, 90, 235 - j * 50), width=26 - j * 5)
    bell = art("bell_toll"); w, h = bell.size; ghost = light(bell.crop((0, 0, w, round(h * 0.86))), (18, 60, 10), (120, 226, 50), (244, 255, 190), 0.78)
    r = random.Random("toll"); smoke = blank(); q = ImageDraw.Draw(smoke)
    for _ in range(46): a = r.uniform(0, 6.28); f = r.uniform(120, 470); s = r.uniform(30, 90); x, y = C + math.cos(a) * f, C + 210 + math.sin(a) * f * 0.42; q.ellipse((x - s, y - s * 0.7, x + s, y + s * 0.7), fill=(96, 190, 40, 80))
    im.alpha_composite(smoke.filter(ImageFilter.GaussianBlur(26))); body = blank(); lay(body, ghost, C, C - 10, 640, 9)
    im.alpha_composite(glow(top, (130, 255, 30), 18, 0.9)); im.alpha_composite(top); im.alpha_composite(glow(body, (120, 255, 30), 30, 1.0)); im.alpha_composite(body)
    for j in range(20): a = j * 2.399; f = 300 + 220 * r.random(); lay(im, bits["bubble" if j % 3 else "orb"], C + math.cos(a) * f, C + math.sin(a) * f, r.uniform(44, 100))
    return im


def wheel(art, bits):
    im = disc((40, 90, 255), 540, 130); flame = bits["flame"]; top = blank()
    def tongue(a, near, long, wide, c0, c1):
        d = ImageDraw.Draw(top); pts = []
        for s in (1, -1):
            row = [(near + long * u, s * wide * math.sin(math.pi * u ** 0.55) * (1 - 0.3 * u)) for u in np.linspace(0, 1, 24)]; pts += row if s == 1 else row[::-1]
        for k, c in ((1, c0), (0.6, c1), (0.3, (255, 255, 255, 250))):
            at = lambda f, w: (near + (f - near) * (0.35 + 0.65 * k), w * k + math.sin((f - near) / long * 3.4) * wide * 0.75 * (0.35 + 0.65 * k))
            d.polygon([(C + math.cos(a) * f - math.sin(a) * w, C + math.sin(a) * f + math.cos(a) * w) for f, w in (at(*q) for q in pts)], fill=c)
    for j in range(12): tongue(j / 12 * 2 * math.pi + math.pi / 12, 190, 235, 52, (44, 96, 246, 225), (128, 196, 255, 240))
    for j in range(12): tongue(j / 12 * 2 * math.pi - math.pi / 2, 170, 372, 74, (36, 84, 240, 240), (120, 200, 255, 250))
    im.alpha_composite(glow(top, (50, 120, 255), 34, 1.1)); im.alpha_composite(top.filter(ImageFilter.GaussianBlur(1.5)))
    wings = art("candle_wings"); w, h = wings.size; stick = trim(wings.crop((round(w * 0.2), 0, round(w * 0.268), round(h * 0.2))))   # one candle of the painted wings
    for j in range(8): a = j / 8 * 2 * math.pi + math.pi / 8; lay(im, stick, C + math.cos(a) * 455, C + math.sin(a) * 455, 88)
    return im


def blossom(art, bits):
    im = disc((255, 110, 180), 540, 120); r = random.Random("cherry"); wind = strokes(r, 5, 0.3, (255, 120, 180), (255, 236, 246), inner=250, outer=540, lines=10, wide=0.6); im.alpha_composite(glow(wind, (255, 110, 180), 24, 0.8)); im.alpha_composite(wind)
    yy, xx = np.mgrid[0:N, 0:N]; flower = blank()
    for j in range(5):
        a = j / 5 * 2 * math.pi - math.pi / 2; f = (xx - C) * math.cos(a) + (yy - C) * math.sin(a); s = -(xx - C) * math.sin(a) + (yy - C) * math.cos(a); u = f / 430
        half = 165 * np.sin(np.pi * np.clip(u, 0, 1) ** 0.85) ** 0.62; notch = np.where(np.abs(s) < 40, (40 - np.abs(s)) * 1.5, 0)
        edge = np.minimum(half - np.abs(s), 430 - notch - f); on = np.clip(edge / 3, 0, 1) * (u > 0); rim = np.clip(1 - edge / 13, 0, 1)
        vein = np.exp(-((s / (8 + 26 * u.clip(0, 1))) % 1 - 0.5) ** 2 / 0.02) * 0.10
        t = np.clip(u * 0.95 + 0.12 - vein + 0.12 * s / 165, 0, 1)[..., None]
        c = np.array((236, 60, 134)) + (np.array((255, 226, 240)) - np.array((236, 60, 134))) * t; c = c * (1 - rim[..., None]) + np.array((150, 34, 92)) * rim[..., None]
        flower.alpha_composite(Image.fromarray(np.dstack([c, on * 246]).clip(0, 255).astype(np.uint8), "RGBA"))
    d = ImageDraw.Draw(flower)
    for j in range(15): a = j / 15 * 2 * math.pi; l = 128 if j % 2 else 96; x, y = C + math.cos(a) * l, C + math.sin(a) * l; d.line([(C, C), (x, y)], fill=(170, 36, 96, 255), width=7); d.ellipse((x - 13, y - 13, x + 13, y + 13), fill=(255, 220, 96, 255), outline=(150, 70, 30, 255), width=4)
    im.alpha_composite(glow(flower, (255, 120, 190), 30, 1.0)); im.alpha_composite(flower)
    for j in range(24): a = j * 2.399; f = 380 + 150 * r.random(); lay(im, bits["petal"], C + math.cos(a) * f, C + math.sin(a) * f, r.uniform(38, 70), r.uniform(0, 360))
    return im


SIGILS = {"leaf_storm": vortex, "blizzard": frost, "moth_moon": moon, "plague_toll": toll, "vigil": wheel, "cherry_gust": blossom}
def sigil(name, art, bits):
    """art(piece) gives one of the shop's paintings, bits the small things (shop_bits.py). Nothing reaches the picture's edge."""
    im = SIGILS[name](art, bits); yy, xx = np.mgrid[0:N, 0:N]; fade = np.clip((N / 2 - np.hypot(xx - C, yy - C)) / 26, 0, 1)
    im.putalpha(ImageChops.multiply(im.getchannel("A"), Image.fromarray((fade * 255).astype(np.uint8))))
    return im.resize((N // 2, N // 2), Image.LANCZOS)
