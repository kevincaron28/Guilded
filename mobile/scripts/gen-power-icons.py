# The mage's class power card, Falling Star (engine POWERS), put together from the game's own painted art in the gold frame every
# other card icon has. The eight other class powers are paintings of their own (assets/play/icons/<power>.webp). Usage: python3 -I mobile/scripts/gen-power-icons.py   (needs Pillow)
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


def sparks(base, color, n, seed, lo=0.12):
    rnd = random.Random(seed)
    def draw(d, w):
        for x, y, r in pts: d.ellipse((x - r * w / 5, y - r * w / 5, x + r * w / 5, y + r * w / 5), fill=255)
    pts = [(rnd.uniform(lo, 1 - lo) * S, rnd.uniform(lo, 1 - lo) * S, rnd.uniform(2, 5)) for _ in range(n)]
    light(base, draw, color, 3, width=5)


def falling_star():
    b = ground((120, 34, 12), (16, 6, 22), cx=0.35, cy=0.75); glow(b, 170, 330, 380, (255, 110, 20), 0.7)
    paste(b, art("fx-shot-ember_bolt", 560, turn=-137), 262, 216); glow(b, 168, 322, 230, (255, 210, 120), 0.9)
    star = lambda d, w: d.polygon([(168 + (62 + w if i % 2 == 0 else 22) * math.cos(i * math.pi / 4 + 0.2), 322 + (62 + w if i % 2 == 0 else 22) * math.sin(i * math.pi / 4 + 0.2)) for i in range(8)], fill=255)
    light(b, star, (255, 200, 90), 8, width=9); sparks(b, (255, 170, 70), 34, 9)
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
    for make in (falling_star,):
        im = ImageEnhance.Contrast(make().resize((160, 160), Image.LANCZOS).convert("RGB")).enhance(1.08).convert("RGBA"); im.alpha_composite(edge); im.putalpha(corner)
        im.save(os.path.join(ROOT, "icons", make.__name__ + ".png"), optimize=True)
