#!/usr/bin/env python3
"""Trash Pull's one-colour pictures: the goblin of the app icon as one flat shape, drawn here. Android shows them where a painting
can't go: the themed launcher icon (assets/game/adaptive-monochrome.png) and the small picture of a reminder
(assets/game/notification-icon.png, white on clear). Run from the repo root: python3 mobile/scripts/gen-one-color-icons.py  (Pillow)"""
import os
from PIL import Image, ImageDraw

OUT = os.path.join("mobile", "assets", "game")
BIG = 2048


def goblin(size, share, fine=True):
    """The head, `share` of the square wide. `fine`: with the small cuts a 24 point icon can't show."""
    m = Image.new("L", (BIG, BIG)); d = ImageDraw.Draw(m); k = BIG * share / 200
    at = lambda pts: [(BIG / 2 + x * k, BIG / 2 + (y + 2) * k) for x, y in pts]
    both = lambda pts: pts + [(-x, y) for x, y in reversed(pts)]
    def shape(pts, on=255): d.polygon(at(pts), fill=on)
    def pair(pts, on=255): shape(pts, on); shape([(-x, y) for x, y in pts], on)
    # ears, face and jaw
    pair([(44, -18), (70, -34), (100, -40), (86, -16), (66, 8), (44, 16)])
    shape(both([(0, -30), (50, -26), (52, 6), (46, 34), (30, 54), (14, 62), (0, 64)]))
    # the helmet and its three spikes
    shape(both([(0, -72), (20, -69), (38, -60), (50, -44), (55, -24), (30, -24), (0, -14)]))
    shape([(-12, -64), (0, -98), (12, -64)]); pair([(28, -60), (52, -80), (46, -44)])
    # the brim's shadow, the eyes, the nose
    w = 5 if fine else 7
    pair([(0, -14 + w), (30, -24 + w), (56, -24 + w), (56, -24), (30, -24), (0, -14)], 0)
    pair([(9, 2), (40, -12), (36, 6), (20, 11)], 0)
    if fine:
        pair([(3, 14), (9, 20), (3, 21)], 0)
        pair([(70, -26), (88, -33), (76, -16), (60, 0), (58, -14)], 0)
        shape(both([(0, -54), (4, -50), (4, -30), (0, -26)]), 0)
    # the roar, its tusks and teeth
    shape(both([(0, 26), (22, 24), (36, 18), (31, 38), (18, 50), (0, 54)]), 0)
    pair([(14, 52), (22, 26), (30, 44)]); pair([(3, 25), (8, 36), (13, 24)])
    if fine: pair([(2, 56), (6, 45), (11, 55)])
    return m.resize((size, size), Image.LANCZOS)


def save(name, mask):
    im = Image.new("RGBA", mask.size, (255, 255, 255, 0)); im.putalpha(mask); im.save(os.path.join(OUT, name), optimize=True); print(name, mask.size)


save("adaptive-monochrome.png", goblin(1024, 0.50))
save("notification-icon.png", goblin(96, 0.94, fine=False))
