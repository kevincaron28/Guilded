#!/usr/bin/env python3
"""Trash Pull's Google Play feature graphic (1024 x 500), from the game's own painted art: a zone banner, the logo and five heroes.
Usage (from mobile/): python3 scripts/gen-store-feature.py"""
from PIL import Image, ImageDraw, ImageFilter

W, H = 1024, 500
HUB = "assets/game/hub/hero-"


def shadowed(canvas, im, x, y, blur=9, dark=170):
    """The picture with a soft dark edge behind it, so it stands off the background."""
    pad = blur * 3
    edge = Image.new("RGBA", (im.width + 2 * pad, im.height + 2 * pad))
    edge.paste((6, 3, 10, dark), (pad, pad), im.getchannel("A").point(lambda v: dark if v > 90 else 0))
    canvas.alpha_composite(edge.filter(ImageFilter.GaussianBlur(blur)), (max(0, x - pad), max(0, y - pad)))
    canvas.alpha_composite(im, (x, y))


def hero(name, size):
    return Image.open(f"{HUB}{name}.webp").convert("RGBA").resize((size, size), Image.LANCZOS)


def feature(lang):
    bg = Image.open("assets/play/banners/cinderdeep.jpg").convert("RGBA")
    bg = bg.resize((W, round(bg.height * W / bg.width)), Image.LANCZOS)
    top = (bg.height - H) // 2
    bg = bg.crop((0, top, W, top + H))
    shade = Image.new("L", (W, H))
    d = ImageDraw.Draw(shade)
    for y in range(H):
        d.line([(0, y), (W, y)], fill=round(70 + 95 * (y / H) ** 2))
    bg.paste((10, 5, 16, 255), (0, 0), shade)
    logo = Image.open(f"assets/game/logo-{lang}.png").convert("RGBA")
    logo = logo.crop(logo.getbbox())
    lw = 420
    logo = logo.resize((lw, round(logo.height * lw / logo.width)), Image.LANCZOS)
    # back row first, the warrior in front
    for name, size, x, y in [("warlock", 225, 10, 262), ("priest", 225, 790, 262), ("mage", 250, 160, 244), ("shaman", 250, 612, 244), ("warrior", 262, 382, 234)]:
        shadowed(bg, hero(name, size), x, y)
    shadowed(bg, logo, (W - lw) // 2, 10, blur=14, dark=200)
    return bg.convert("RGB")


for lang in ("en", "fr"):
    im = feature(lang)
    im.save(f"store/trash-pull/feature-{lang}.png", optimize=True)
    im.save(f"store/trash-pull/feature-{lang}.jpg", quality=92)
