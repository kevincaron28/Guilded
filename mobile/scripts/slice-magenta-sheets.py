#!/usr/bin/env python3
"""Cuts the ChatGPT pictures painted on flat magenta (24 December 2026) into Trash Pull's painted files.

Magenta is a colour no figure has, so every bit of background goes, pockets between arms and weapons included, and the
soft edge keeps the figure's own colour: no white patches and no pink rim.

usage: python3 -I slice-magenta-sheets.py <incoming dir> <mobile dir>
  tp-raid-<id>.png  2x2 sheet: idle, wind-up, blow, fallen -> painted/raid-<id>[-wind|-atk|-dead].png, 320 x 320
  tp-foe-<id>.png   the same for a named foe               -> painted/boss-<id>[...].png, 256 x 256
  tp-shots-arsenal.png  glaive, totem, wolf, wolf's next step -> painted/fx-shot-*.png, 256 x 256
  tp-props-<arena>.png  pillar left, grave right           -> painted/env-pillar-<arena>.png, env-grave-<arena>.png, 256 x 358
"""
import glob, os, sys

import numpy as np
from PIL import Image

src, mobile = sys.argv[1], sys.argv[2]
painted = os.path.join(mobile, "assets/play/painted")
POSES = ("", "-wind", "-atk", "-dead")
NO_PURPLE = {"the_twice_drowned", "hoarfrost_warden", "gorrlo_tidecaller"}


def cut(im, strict=False):
    """`strict`: the figure itself has no purple, so none is left near its edge (thin drops and rags pick it up).
    Magenta to transparency: how far a pixel leans to magenta (red and blue above green) says how much of it is background."""
    a = np.asarray(im.convert("RGB")).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    lean = np.minimum(r, b) - g
    back = np.clip((lean - 70) / 150, 0, 1)          # 0 the figure, 1 the background
    alpha = 1 - back
    bg = np.median(a[:6].reshape(-1, 3), axis=0)
    safe = np.maximum(alpha, 0.05)[..., None]
    own = np.clip((a - back[..., None] * bg) / safe, 0, 255)   # the figure's own colour under the blend
    # what is left of the pink at the rim: red and blue no higher than the colour beside it allows
    rim = grow(alpha < 0.6, 3) & (alpha > 0)
    spill = np.minimum(own[..., 0], own[..., 2]) - own[..., 1]
    fix = np.where(rim & (spill > 12), spill - 12, 0)
    own[..., 0] -= fix
    own[..., 2] -= fix
    if strict:
        near = grow(alpha < 0.6, 9)
        fix = np.where(near, np.clip(np.minimum(own[..., 0], own[..., 2]) - own[..., 1] + 4, 0, 255), 0)
        own[..., 0] -= fix
        own[..., 2] -= fix * (own[..., 2] <= own[..., 0] + 40)
    alpha[alpha < 0.08] = 0
    return Image.fromarray(np.dstack([own.clip(0, 255), alpha * 255]).astype(np.uint8), "RGBA")


def grow(mask, n=1):
    for _ in range(n):
        out = mask.copy()
        out[1:] |= mask[:-1]; out[:-1] |= mask[1:]; out[:, 1:] |= mask[:, :-1]; out[:, :-1] |= mask[:, 1:]
        mask = out
    return mask


def islands(alpha, step=3):
    """Every separate piece as (size, centre x, centre y, mask), on a picture `step` times smaller."""
    m = grow(alpha[::step, ::step] > 40, 1)
    h, w = m.shape
    label = np.zeros((h, w), int)
    out = []
    for y0, x0 in zip(*np.nonzero(m)):
        if label[y0, x0]:
            continue
        n = len(out) + 1
        todo, ys, xs = [(y0, x0)], [], []
        label[y0, x0] = n
        while todo:
            y, x = todo.pop(); ys.append(y); xs.append(x)
            for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= ny < h and 0 <= nx < w and m[ny, nx] and not label[ny, nx]:
                    label[ny, nx] = n; todo.append((ny, nx))
        out.append((len(ys), np.mean(xs) * step, np.mean(ys) * step))
    return out, label


def parts(im, cols, rows):
    """One picture per cell. A piece belongs to the cell its middle is in, so a weapon that reaches over a line is never cut."""
    a = np.asarray(im).copy()
    step = 3
    found, label = islands(a[..., 3], step)
    h, w = a.shape[:2]
    big = np.kron(label, np.ones((step, step), int))[:h, :w]
    if big.shape != (h, w):
        big = np.pad(big, ((0, h - big.shape[0]), (0, w - big.shape[1])), mode="edge")
    cell = np.full(len(found) + 1, -1)
    for i, (size, x, y) in enumerate(found, 1):
        if size > 6:
            cell[i] = min(rows - 1, int(y * rows / h)) * cols + min(cols - 1, int(x * cols / w))
    out = []
    for c in range(cols * rows):
        p = a.copy(); p[cell[big] != c] = 0
        out.append(Image.fromarray(p, "RGBA"))
    return out


def fit(im, w, h, scale=None):
    """Cropped to the figure, centred, feet on the bottom edge."""
    box = im.getchannel("A").point(lambda v: 255 if v > 24 else 0).getbbox()
    im = im.crop(box)
    k = min(w / im.width, h / im.height, scale or 99)
    im = im.convert("RGBa").resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS).convert("RGBA")
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    out.paste(im, ((w - im.width) // 2, h - im.height))
    return out


for kind, name, size in (("tp-raid-", "raid", 320), ("tp-foe-", "boss", 256)):
    for f in sorted(glob.glob(os.path.join(src, kind + "*.png"))):
        who = os.path.basename(f)[len(kind):-4]
        for pose, p in zip(POSES, parts(cut(Image.open(f), who in NO_PURPLE), 2, 2)):
            fit(p, size, size).save(os.path.join(painted, f"{name}-{who}{pose}.png"), optimize=True)
        print(name, who)
for f in sorted(glob.glob(os.path.join(src, "tp-props-*.png"))):
    arena = os.path.basename(f)[len("tp-props-"):-4]
    for prop, p in zip(("pillar", "grave"), parts(cut(Image.open(f)), 2, 1)):
        fit(p, 256, 358).save(os.path.join(painted, f"env-{prop}-{arena}.png"), optimize=True)
    print("props", arena)
for f in glob.glob(os.path.join(src, "tp-shots-arsenal.png")):
    for shot, p in zip(("rime_glaive", "storm_totem", "hunting_spirits", "hunting_spirits2"), parts(cut(Image.open(f), True), 2, 2)):
        fit(p, 256, 256).save(os.path.join(painted, f"fx-shot-{shot}.png"), optimize=True)
    print("shots")

# ---- pictures without a cut-out ----
banners = os.path.join(os.path.dirname(painted), "banners")


def cover(im, w, h):
    """Fill w x h, cropping what sticks out evenly on both sides."""
    k = max(w / im.width, h / im.height)
    im = im.convert("RGB").resize((max(w, round(im.width * k)), max(h, round(im.height * k))), Image.LANCZOS)
    x, y = (im.width - w) // 2, (im.height - h) // 2
    return im.crop((x, y, x + w, y + h))


def seamless(im, band=0.06):
    """Close what is left of a tile's seams: near each edge, blend towards the same place counted from the other side."""
    a = np.asarray(im.convert("RGB")).astype(float)
    for axis in (0, 1):
        a = np.moveaxis(a, axis, 0)
        n, b = a.shape[0], int(a.shape[0] * band)
        core = a[: n - b].copy()
        w = (np.arange(b) / b)[:, None, None]
        core[:b] = core[:b] * w + a[n - b:] * (1 - w)
        a = np.moveaxis(core, 0, axis)
    return Image.fromarray(a.clip(0, 255).astype(np.uint8))


for f in sorted(glob.glob(os.path.join(src, "tp-banner-*.png"))):
    cover(Image.open(f), 1080, 604).save(os.path.join(banners, os.path.basename(f)[10:-4] + ".jpg"), quality=82, optimize=True, progressive=True)
for f in sorted(glob.glob(os.path.join(src, "tp-event-*.png"))):
    cover(Image.open(f), 750, 333).save(os.path.join(banners, os.path.basename(f)[3:-4] + ".jpg"), quality=84, optimize=True, progressive=True)
for f in sorted(glob.glob(os.path.join(src, "tp-tile-*.png"))):
    name = os.path.basename(f)[8:-4]
    size = 512 if name.startswith("floor") else 256
    seamless(Image.open(f)).resize((size, size), Image.LANCZOS).save(os.path.join(painted, name + ".png"), optimize=True)
for f in glob.glob(os.path.join(src, "tp-icons-arsenal.png")):
    im = Image.open(f).convert("RGB")
    w, h = im.width // 3, im.height // 2
    for i, icon in enumerate(("rime_glaive", "frost_nova", "storm_totem", "hunting_spirits", "frost_sigil", "spirit_bell")):
        x, y = (i % 3) * w, (i // 3) * h
        im.crop((x + 6, y + 6, x + w - 6, y + h - 6)).resize((256, 256), Image.LANCZOS).save(os.path.join(painted, f"icon-{icon}.png"), optimize=True)
