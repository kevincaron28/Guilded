#!/usr/bin/env python3
"""Takes the bits of white paper left inside the painted monsters' and bosses' cut-outs (between a limb and a body, in the holes of
a torn cloak, along a dark outline) and makes them clear.

The pictures were painted on white and cut out from the outside, so white the cut never reached stayed in the picture. A bit of
paper is found by what it is (nearly pure, even white) and by what is around it (the dark outline). What only looks like it (teeth,
a shine on steel, smoke, lightning, a cobweb's threads) is either not white enough, not ringed by dark, or listed in KEEP.
The pixels between paper and paint give their white back and keep their own colour, so thin threads over a hole stay.

Usage: python3 clean-paper-pockets.py FILE...   (changed in place; a second run finds nothing left)
Then: node mobile/scripts/gen-play-art.mjs
"""
import os
import sys
from multiprocessing import Pool

import numpy as np
from PIL import Image

WHITE, EVEN = 246, 9   # paper's heart: every channel at least WHITE, no two further apart than EVEN
PALE, FLAT = 205, 26   # the pixels that belong to the same bit of paper
SMALLEST = 4           # pixels, of a 256 x 256 picture
DARK = 70              # the middle brightness of the paint around it is below this
SURE = 0.3             # the share of the bit that is paper's heart
# snow, ice, crystal, ghosts and bone are white on purpose: never touched
SKIP = ("rime", "frost", "hrimgar", "ilsabet", "hoarfrost", "icehowl", "avalanche", "shiver", "whitefang", "wraith", "chromara", "obsidra", "ossified", "archlich")
# paint that passes for paper: any point inside it (x, y of 256), by picture
KEEP = {"m-bat": [(159, 150), (169, 168)], "m-bat-atk": [(171, 164)], "m-bristle_boar-atk": [(219, 209)], "boss-old_grimjaw": [(233, 103)], "m-grave_hound-walk": [(228, 143)],
        "m-roost_whelp": [(204, 53)], "m-roost_whelp-atk": [(177, 124)], "m-roost_whelp-walk": [(215, 121)]}
# paper the rule leaves, because a web is drawn over it, a light glows beside it or its rim is pale: every nearly white pixel in
# these boxes goes (left, top, right, bottom of 256)
HOLES = {
    "boss-brother_soot": [(158, 108, 170, 126), (210, 116, 220, 128)], "boss-hexmother_ula": [(200, 84, 210, 110)], "boss-mossback": [(198, 196, 216, 218)],
    "boss-mother_ysolde": [(118, 8, 160, 36), (18, 174, 50, 212), (210, 130, 232, 152)],
    "m-ash_cultist": [(48, 165, 56, 178)], "m-ash_cultist-walk": [(200, 110, 218, 126), (160, 104, 168, 118)],
    "m-barrow_knight": [(20, 128, 50, 172), (25, 183, 50, 215)], "m-barrow_knight-atk": [(12, 128, 50, 165), (10, 172, 50, 205)], "m-barrow_knight-walk": [(25, 132, 60, 170), (35, 165, 75, 205)],
    "m-blight_gargoyle-walk": [(33, 48, 50, 68)],
    "m-bone_archer": [(58, 90, 72, 118), (48, 160, 64, 182)], "m-bone_archer-atk": [(28, 164, 58, 188)], "m-bone_archer-hurt": [(70, 174, 84, 194)], "m-bone_archer-walk": [(68, 90, 84, 118), (48, 164, 64, 182)],
    "m-digger_overseer-hurt": [(20, 180, 36, 208)],
    "m-fen_hexer": [(218, 104, 228, 124), (199, 160, 208, 182)], "m-fen_hexer-atk": [(152, 132, 164, 148), (68, 92, 82, 108)], "m-fen_hexer-walk": [(198, 52, 212, 78), (78, 92, 98, 106), (216, 110, 226, 128), (196, 160, 206, 178)],
    "m-mire_hag-atk": [(52, 128, 72, 146)], "m-molten_giant": [(60, 160, 84, 178)],
    "m-plaguebearer": [(226, 108, 250, 132), (174, 118, 190, 146)], "m-plaguebearer-hurt": [(40, 160, 56, 180), (224, 56, 248, 78), (190, 86, 202, 110)], "m-plaguebearer-walk": [(232, 132, 254, 152), (176, 144, 196, 172), (30, 152, 50, 180)],
    "m-reaper_construct": [(74, 26, 88, 42), (91, 14, 100, 25)], "m-reaper_construct-walk": [(76, 30, 90, 46), (92, 16, 102, 27)], "m-roost_whelp": [(182, 198, 206, 222)],
    "m-spiderling": [(166, 94, 178, 108)], "m-spiderling-walk": [(176, 110, 190, 130), (155, 160, 186, 198)],
    "m-stitched_brute": [(36, 38, 54, 62)], "m-stitched_brute-atk": [(48, 64, 70, 88)], "m-stitched_brute-walk": [(46, 46, 66, 68)],
    "m-storm_harpy": [(74, 4, 94, 16)], "m-storm_harpy-atk": [(184, 172, 206, 190)],
}


def near(mask, times=1):
    for _ in range(times):
        out = mask.copy()
        out[1:] |= mask[:-1]; out[:-1] |= mask[1:]; out[:, 1:] |= mask[:, :-1]; out[:, :-1] |= mask[:, 1:]
        mask = out
    return mask


def parts(mask):
    """Every connected piece of a mask, as (ys, xs)."""
    todo = set(map(tuple, np.argwhere(mask)))
    while todo:
        first = todo.pop()
        piece, edge = [first], [first]
        while edge:
            y, x = edge.pop()
            for spot in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                if spot in todo:
                    todo.remove(spot); piece.append(spot); edge.append(spot)
        ys, xs = zip(*piece)
        yield np.array(ys), np.array(xs)


def clean(im, keep=(), holes=()):
    """The picture without its paper, and the pieces taken: (size, x, y) of 256."""
    a = np.asarray(im.convert("RGBA")).astype(float)
    rgb, alpha = a[..., :3], a[..., 3]
    low, spread, k = rgb.min(axis=2), rgb.max(axis=2) - rgb.min(axis=2), a.shape[0] / 256
    pale = (alpha > 40) & (low >= PALE) & (spread <= FLAT)
    heart = (low >= WHITE) & (spread <= EVEN)
    paper, taken = np.zeros_like(pale), []
    for ys, xs in parts(pale):
        if len(ys) < SMALLEST * k * k or heart[ys, xs].mean() < SURE:
            continue
        if any(xs.min() <= x * k <= xs.max() + 1 and ys.min() <= y * k <= ys.max() + 1 for x, y in keep):
            continue
        piece = np.zeros_like(pale); piece[ys, xs] = True
        ring = near(piece, 3) & ~near(piece) & (alpha > 120)
        if ring.any() and np.median(rgb.mean(axis=2)[ring]) < DARK:
            paper |= piece
            taken.append((len(ys), round(float(xs.mean() / k)), round(float(ys.mean() / k))))
    for x0, y0, x1, y1 in holes:
        box = np.zeros_like(pale)
        box[round(y0 * k):round(y1 * k), round(x0 * k):round(x1 * k)] = True
        piece = box & (alpha > 40) & (low >= 200) & (spread <= 30) & ~paper
        if piece.sum() >= SMALLEST * k * k:
            paper |= piece
            taken.append((int(piece.sum()), (x0 + x1) // 2, (y0 + y1) // 2))
    if not taken:
        return im, taken
    # around a bit of paper every pixel is paint mixed with white: as clear as it was white
    edge = near(paper, 2) & ~paper & (alpha > 0) & (low >= 70) & (spread <= 60)
    share = np.clip((255 - low) / 255 * 1.25, 0, 1)
    out = a.copy()
    safe = np.maximum(share, 1e-3)[..., None]
    out[edge, :3] = np.clip((rgb - 255 * (1 - safe)) / safe, 0, 255)[edge]
    out[edge, 3] = (alpha * share)[edge]
    out[paper] = 0
    return Image.fromarray(out.round().astype("uint8"), "RGBA"), taken


def one(path):
    name = os.path.basename(path).rsplit(".", 1)[0]
    if any(s in name for s in SKIP):
        return name, []
    done, taken = clean(Image.open(path), KEEP.get(name, ()), HOLES.get(name, ()))
    if taken:
        # a bit behind another bit's rim shows only once that one is gone
        done, more = clean(done, KEEP.get(name, ()), HOLES.get(name, ()))
        taken += more
        done.save(path, optimize=True)
    return name, taken


if __name__ == "__main__":
    with Pool() as pool:
        for name, taken in pool.imap(one, sys.argv[1:]):
            if taken:
                print(f"{name}: " + ", ".join(f"{n} px at {x},{y}" for n, x, y in taken))
