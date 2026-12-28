# The class powers' card icons (engine POWERS), put together from the game's own painted art: a scene in the class's colour in the
# gold frame every other card icon has. Usage: python3 -I mobile/scripts/gen-power-icons.py   (needs Pillow)
import math, os, random
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "play")
S = 480  # drawn at three times the size, then brought down


def art(name, size, flip=False, turn=0, tint=None, alpha=1.0):
    im = Image.open(os.path.join(ROOT, "painted", name + ".png")).convert("RGBA")
    im = im.crop(im.getbbox())
    k = size / max(im.size)
    im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    if flip: im = im.transpose(Image.FLIP_LEFT_RIGHT)
    if turn: im = im.rotate(turn, Image.BICUBIC, expand=True)
    if tint: im = Image.merge("RGBA", (*Image.new("RGB", im.size, tint).split(), im.getchannel("A")))
    if alpha < 1: im.putalpha(im.getchannel("A").point(lambda v: int(v * alpha)))
    return im


def paste(base, im, x, y):
    layer = Image.new("RGBA", base.size); layer.paste(im, (round(x - im.width / 2), round(y - im.height / 2))); base.alpha_composite(layer)


def glow(base, x, y, r, color, a=1.0):
    m = Image.new("L", (S, S)); d = ImageDraw.Draw(m); d.ellipse((x - r * 0.45, y - r * 0.45, x + r * 0.45, y + r * 0.45), fill=int(255 * a))
    m = m.filter(ImageFilter.GaussianBlur(r * 0.32))
    add(base, Image.merge("RGB", [m.point(lambda v, c=c: v * c // 255) for c in color]))


def add(base, rgb):
    base.paste(ImageChops.add(base.convert("RGB"), rgb).convert("RGBA"))


def light(base, draw, color, blur=6, core=(255, 255, 255), width=5):
    """Lines that shine: `draw(d, width)` draws them, wide and blurred in the colour, then thin and white."""
    for w, b, c, k in ((width * 3.2, blur * 2.2, color, 0.8), (width * 1.6, blur, color, 1), (width * 0.7, 1, core, 1)):
        m = Image.new("L", (S, S)); draw(ImageDraw.Draw(m), max(1, round(w))); m = m.filter(ImageFilter.GaussianBlur(b)).point(lambda v: int(v * k))
        add(base, Image.merge("RGB", [m.point(lambda v, q=q: v * q // 255) for q in c]))


def ground(inner, outer, cx=0.5, cy=0.5):
    im = Image.new("RGBA", (S, S), (*outer, 255)); m = Image.new("L", (S, S)); d = ImageDraw.Draw(m)
    for i in range(60, 0, -1): r = S * 0.72 * i / 60; d.ellipse((S * cx - r, S * cy - r, S * cx + r, S * cy + r), fill=int(255 * (1 - i / 60) ** 1.2))
    im.paste(Image.new("RGBA", (S, S), (*inner, 255)), (0, 0), m)
    return im


def bolt(rnd, x0, y0, x1, y1, n=7, wob=26):
    p = [(x0, y0)]
    for i in range(1, n): p.append((x0 + (x1 - x0) * i / n + rnd.uniform(-wob, wob), y0 + (y1 - y0) * i / n + rnd.uniform(-wob, wob)))
    return p + [(x1, y1)]


def sparks(base, color, n, seed, lo=0.12):
    rnd = random.Random(seed)
    def draw(d, w):
        for x, y, r in pts: d.ellipse((x - r * w / 5, y - r * w / 5, x + r * w / 5, y + r * w / 5), fill=255)
    pts = [(rnd.uniform(lo, 1 - lo) * S, rnd.uniform(lo, 1 - lo) * S, rnd.uniform(2, 5)) for _ in range(n)]
    light(base, draw, color, 3, width=5)


def full_circle():
    b = ground((122, 58, 14), (24, 9, 4)); glow(b, 240, 240, 330, (255, 140, 40), 0.55)
    for i in range(3):
        a = art("fx-arc", 400, turn=120 * i + 20); g = Image.new("L", (S, S)); g.paste(a.getchannel("A"), (240 - a.width // 2 + round(62 * math.cos(math.radians(-120 * i - 110))), 240 - a.height // 2 + round(62 * math.sin(math.radians(-120 * i - 110)))))
        for blur, c in ((12, (255, 130, 30)), (0, (255, 214, 120))):
            m = g.filter(ImageFilter.GaussianBlur(blur)) if blur else g; add(b, Image.merge("RGB", [m.point(lambda v, q=q: v * q // 255) for q in c]))
    paste(b, art("hero-warrior-atk", 285), 240, 250); sparks(b, (255, 190, 80), 26, 3)
    return b


def circle_of_light():
    b = ground((150, 104, 30), (34, 18, 8), cy=0.72)
    m = Image.new("L", (S, S)); d = ImageDraw.Draw(m)
    for i in range(7): x = 90 + i * 50; d.polygon([(x - 9, 0), (x + 9, 0), (x + 26 + (x - 240) * 0.1, 372), (x - 26 + (x - 240) * 0.1, 372)], fill=70 + 40 * (i % 2))
    m = m.filter(ImageFilter.GaussianBlur(9)); add(b, Image.merge("RGB", (m, m.point(lambda v: v * 210 // 255), m.point(lambda v: v * 110 // 255))))
    glow(b, 240, 372, 300, (255, 190, 70), 0.8)
    ring = art("fx-soak", 430).resize((430, 176), Image.LANCZOS); paste(b, ring, 240, 366)
    paste(b, art("hero-paladin", 300), 240, 232); sparks(b, (255, 224, 130), 24, 5)
    return b


def loyal_wolf():
    b = ground((46, 92, 34), (8, 20, 10)); glow(b, 330, 110, 210, (200, 255, 170), 0.7); glow(b, 240, 300, 330, (110, 230, 70), 0.5)
    paste(b, art("m-meadow_wolf-atk", 470, tint=(150, 255, 110)).filter(ImageFilter.GaussianBlur(15)), 244, 262)
    paste(b, art("m-meadow_wolf-atk", 455), 244, 262)
    light(b, lambda d, w: [d.arc((292 + 22 * i, 96, 452 + 22 * i, 420), 285, 60, fill=255, width=w) for i in range(-1, 2)], (170, 255, 120), 5, width=4)
    return b


def never_still():
    b = ground((74, 46, 118), (13, 8, 26)); glow(b, 320, 240, 300, (170, 110, 255), 0.6)
    for i, a in ((3, 0.3), (2, 0.5), (1, 0.75)): paste(b, art("hero-rogue-atk", 340, tint=(150, 100, 250), alpha=a), 300 - i * 62, 250)
    light(b, lambda d, w: [d.line((20 + 30 * (i % 3), 92 + 52 * i, 190 + 24 * (i % 2), 92 + 52 * i), fill=255, width=w) for i in range(7)], (190, 140, 255), 4, width=3)
    paste(b, art("hero-rogue-atk", 350), 305, 250)
    return b


def overflowing_light():
    b = ground((168, 140, 72), (38, 28, 18)); glow(b, 240, 230, 400, (255, 232, 160), 0.75)
    paste(b, art("hero-priest", 300), 240, 250)
    m = Image.new("L", (S, S)); d = ImageDraw.Draw(m); d.ellipse((52, 44, 428, 440), fill=70); d.ellipse((92, 88, 388, 400), fill=0); m = m.filter(ImageFilter.GaussianBlur(16))
    add(b, Image.merge("RGB", (m, m, m.point(lambda v: v * 160 // 255))))
    light(b, lambda d, w: d.ellipse((52, 44, 428, 440), outline=255, width=w), (255, 214, 110), 8, width=7)
    light(b, lambda d, w: [d.line((240 + 196 * math.cos(a), 242 + 206 * math.sin(a), 240 + 250 * math.cos(a), 242 + 262 * math.sin(a)), fill=255, width=w) for a in [i * math.pi / 8 for i in range(16)]], (255, 220, 130), 5, width=4)
    return b


def totem_ring():
    b = ground((24, 62, 130), (5, 10, 32)); rnd = random.Random(7); glow(b, 240, 190, 360, (70, 140, 255), 0.6)
    lines = [bolt(rnd, 116, 170, 240, 92), bolt(rnd, 364, 170, 240, 92), bolt(rnd, 116, 170, 364, 170, wob=34), bolt(rnd, 116, 170, 10, 40), bolt(rnd, 364, 170, 470, 50), bolt(rnd, 240, 92, 240, 0)]
    light(b, lambda d, w: [d.line(p, fill=255, width=w, joint="curve") for p in lines], (90, 160, 255), 6, width=5)
    for x, y, s in ((116, 300, 300), (364, 300, 300), (240, 262, 390)): paste(b, art("fx-shot-storm_totem", s), x, y)
    for x, y in ((116, 172), (364, 172), (240, 92)): glow(b, x, y, 120, (120, 190, 255), 0.8)
    return b


def falling_star():
    b = ground((120, 34, 12), (16, 6, 22), cx=0.35, cy=0.75); glow(b, 170, 330, 380, (255, 110, 20), 0.7)
    paste(b, art("fx-shot-ember_bolt", 560, turn=-137), 262, 216); glow(b, 168, 322, 230, (255, 210, 120), 0.9)
    star = lambda d, w: d.polygon([(168 + (62 + w if i % 2 == 0 else 22) * math.cos(i * math.pi / 4 + 0.2), 322 + (62 + w if i % 2 == 0 else 22) * math.sin(i * math.pi / 4 + 0.2)) for i in range(8)], fill=255)
    light(b, star, (255, 200, 90), 8, width=9); sparks(b, (255, 170, 70), 34, 9)
    return b


def creeping_curse():
    b = ground((44, 78, 22), (14, 6, 24)); rnd = random.Random(4); glow(b, 240, 240, 340, (120, 230, 50), 0.4)
    spots = [(240, 226, 235), (96, 116, 110), (392, 110, 120), (92, 372, 122), (392, 372, 112)]
    lines = [bolt(rnd, spots[0][0], spots[0][1], x, y, 6, 20) for x, y, _ in spots[1:]]
    light(b, lambda d, w: [d.line(p, fill=255, width=w, joint="curve") for p in lines], (130, 255, 60), 6, (225, 255, 190), 6)
    for x, y, s in spots[1:]:
        glow(b, x, y, s * 1.7, (110, 240, 50), 0.7); paste(b, art("fx-hz-hex", s * 1.25, turn=math.degrees(math.atan2(y - 226, 240 - x)), flip=False), x, y)
    glow(b, 240, 226, 330, (150, 90, 255), 0.45)
    paste(b, art("hero-warlock-atk", 320), 240, 246); sparks(b, (150, 255, 80), 18, 2)
    return b


def great_bear():
    b = ground((40, 84, 34), (6, 16, 12)); d = ImageDraw.Draw(b); d.ellipse((286, 24, 446, 184), fill=(236, 240, 214, 255)); glow(b, 366, 104, 260, (210, 230, 170), 0.6)
    paste(b, art("m-thicket_bear-atk", 470, tint=(130, 240, 90)).filter(ImageFilter.GaussianBlur(14)), 236, 262)
    paste(b, art("m-thicket_bear-atk", 452), 236, 262)
    return b


def frame():
    """The gold frame every card icon has."""
    im = Image.new("RGBA", (S, S)); d = ImageDraw.Draw(im)
    for inset, width, color in ((4, 16, (58, 32, 8, 255)), (6, 11, (196, 134, 44, 255)), (8, 5, (255, 214, 122, 255))): d.rounded_rectangle((inset, inset, S - 1 - inset, S - 1 - inset), 52 - inset, outline=color, width=width)
    return im.resize((160, 160), Image.LANCZOS)


def corners():
    m = Image.new("L", (S, S)); ImageDraw.Draw(m).rounded_rectangle((3, 3, S - 4, S - 4), 50, fill=255); return m.resize((160, 160), Image.LANCZOS)


if __name__ == "__main__":
    edge, corner = frame(), corners()
    for make in (full_circle, circle_of_light, loyal_wolf, never_still, overflowing_light, totem_ring, falling_star, creeping_curse, great_bear):
        im = ImageEnhance.Contrast(make().resize((160, 160), Image.LANCZOS).convert("RGB")).enhance(1.08).convert("RGBA"); im.alpha_composite(edge); im.putalpha(corner)
        im.save(os.path.join(ROOT, "icons", make.__name__ + ".png"), optimize=True)
