#!/usr/bin/env python3
"""Takes the leftover white paper out of the painted heroes' cut-outs (the hub's and the fights').

The heroes were painted on white and cut out along their dark outline, which left two kinds of white behind:
- pockets the cut never reached (between a staff and a boot, under an arm): pure white, taken out whole;
- glows (a staff's flame, a lit hand, a halo) whose light fades into the paper: the white in them becomes transparency and
  the light's own colour stays, so the glow lies softly over whatever is behind the hero.
A glow is found from outside: light pixels reached from the transparent background without crossing the dark outline, so
white robes, beards and steel inside the outline are never touched.

Usage: python3 clean-hero-cutouts.py FILE...   (files are changed in place: run it once, on a cut-out as it was first made)
"""
import sys
from collections import deque

import numpy as np
from PIL import Image

PAPER = 246        # a pocket is at least this white in every channel...
POCKET = 0.00035   # ...and this large a share of the picture
LIGHT = 172        # a glow's pixels are lighter than this in every channel
KEEP = 2.1         # how much stronger a glow's light is kept than the paper alone would tell
# a lit palm as light as the glow around it, with no outline between them: left as painted (left, top, right, bottom of 256)
PAINT = {"hero-priest": (214, 74, 230, 99)}
# small pockets of paper that the size rule leaves (a point in each, of 256)
HOLES = {"hero-paladin": [(70, 135)], "hero-warrior": [(175, 154), (78, 124)], "hero-hunter": [(141, 214)]}


def flood(start, through):
    """Every `through` pixel joined to `start` (four neighbours)."""
    h, w = through.shape
    seen = np.zeros_like(through)
    todo = deque(zip(*np.nonzero(start)))
    while todo:
        y, x = todo.popleft()
        for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= ny < h and 0 <= nx < w and through[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True
                todo.append((ny, nx))
    return seen


def grow(mask):
    out = mask.copy()
    out[1:] |= mask[:-1]; out[:-1] |= mask[1:]; out[:, 1:] |= mask[:, :-1]; out[:, :-1] |= mask[:, 1:]
    return out


def clean(im, paint=None, holes=()):
    a = np.asarray(im.convert("RGBA")).astype(float)
    rgb, alpha = a[..., :3], a[..., 3]
    low = rgb.min(axis=2)
    solid = alpha > 8
    paper = solid & (low >= PAPER)
    pockets, left = np.zeros_like(paper), paper.copy()
    while left.any():
        y, x = np.argwhere(left)[0]
        seed = np.zeros_like(paper); seed[y, x] = True
        part = flood(seed, left) | seed
        left &= ~part
        # paper is evenly white; a shine on steel is white only at its heart
        if part.sum() >= POCKET * paper.size and (low[part] >= 253).mean() > 0.5:
            pockets |= part
    for x, y in holes:
        k, near = paper.shape[0] / 256, np.zeros_like(paper)
        near[round((y - 5) * k):round((y + 6) * k), round((x - 5) * k):round((x + 6) * k)] = True
        start = near & solid & (low >= 240)
        pockets |= flood(start, solid & (low >= 215)) | start
    free = np.ones_like(paper)
    if paint:
        k = paper.shape[0] / 256
        x0, y0, x1, y1 = (round(v * k) for v in paint)
        free[y0:y1, x0:x1] = False
    glow = flood(~solid | pockets, solid & (low >= LIGHT) & free) & solid
    edge = grow(glow | pockets) & solid & ~glow & ~pockets & (low >= 60) & free
    touched = glow | pockets | edge
    share = (255 - low) / 255
    keep = np.clip(share * KEEP, 0, 1)
    # the pale rim of a glow ends softly instead of at the old cut
    ring, rim = ~solid, 0.3
    while rim < 1:
        ring = grow(ring)
        keep[glow & ring & (share < 0.3)] = np.minimum(keep, share * KEEP * rim)[glow & ring & (share < 0.3)]
        rim += 0.25
    around = sum(np.roll(np.roll(keep, dy, 0), dx, 1) for dy in (-1, 0, 1) for dx in (-1, 0, 1)) / 9
    keep = np.where(glow & (share < 0.45), around, keep)
    keep[edge] = np.clip(share[edge] * 1.25, 0, 1)
    keep[pockets] = 0
    safe = np.maximum(keep, 1e-3)[..., None]
    light = np.clip((rgb - 255 * (1 - safe)) / safe, 0, 255)
    out = a.copy()
    out[touched, :3] = light[touched]
    out[touched, 3] = (alpha * keep)[touched]
    return Image.fromarray(out.round().astype("uint8"), "RGBA"), int(pockets.sum()), int(glow.sum())


if __name__ == "__main__":
    for path in sys.argv[1:]:
        im = Image.open(path)
        name = path.rsplit('/', 1)[-1].rsplit('.', 1)[0]
        done, p, g = clean(im, PAINT.get(name), HOLES.get(name, ()))
        if p + g:
            done.save(path, **({"quality": 92, "method": 6, "exact": True} if path.endswith(".webp") else {"optimize": True}))
        print(f"{path}: {p} paper, {g} glow")
