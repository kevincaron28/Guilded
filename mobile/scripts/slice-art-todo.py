#!/usr/bin/env python3
"""Cuts the pictures of docs/plans/TRASH_PULL_ART_TODO.md (24 December 2026) into Trash Pull's files.

Two kinds of sheet: objects on flat green (no object has pure green), and light painted on black, where how bright a pixel is
says how solid it is. A sheet that is not in the incoming folder is skipped, so it can run again after each new sheet.

usage: python3 -I slice-art-todo.py <incoming dir> <mobile dir> [only these sheets...]
"""
import os, sys

import numpy as np
from PIL import Image, ImageFilter

src, mobile = sys.argv[1], sys.argv[2]
painted = os.path.join(mobile, "assets/play/painted")
ui = os.path.join(mobile, "assets/play/ui")


def grow(mask, n=1):
    for _ in range(n):
        out = mask.copy()
        out[1:] |= mask[:-1]; out[:-1] |= mask[1:]; out[:, 1:] |= mask[:, :-1]; out[:, :-1] |= mask[:, 1:]
        mask = out
    return mask


def green(im):
    """Green to transparency: how far a pixel leans to green says how much of it is background."""
    a = np.asarray(im.convert("RGB")).astype(float)
    lean = a[..., 1] - np.maximum(a[..., 0], a[..., 2])
    back = np.clip((lean - 40) / 150, 0, 1)
    alpha = 1 - back
    bg = np.median(a[:6].reshape(-1, 3), axis=0)
    own = np.clip((a - back[..., None] * bg) / np.maximum(alpha, 0.05)[..., None], 0, 255)
    near = grow(alpha < 0.6, 4)
    own[..., 1] = np.where(near, np.minimum(own[..., 1], np.maximum(own[..., 0], own[..., 2])), own[..., 1])
    alpha[alpha < 0.08] = 0
    return Image.fromarray(np.dstack([own, alpha * 255]).clip(0, 255).astype(np.uint8), "RGBA")


def magenta(im):
    """The same for flat magenta, for figures with green on them."""
    a = np.asarray(im.convert("RGB")).astype(float)
    lean = np.minimum(a[..., 0], a[..., 2]) - a[..., 1]
    back = np.clip((lean - 70) / 130, 0, 1)
    alpha = 1 - back
    bg = np.median(a[:6].reshape(-1, 3), axis=0)
    own = np.clip((a - back[..., None] * bg) / np.maximum(alpha, 0.05)[..., None], 0, 255)
    rim = grow(alpha < 0.6, 3)
    over = np.clip(np.minimum(own[..., 0], own[..., 2]) - own[..., 1], 0, None)
    own[..., 0] = np.where(rim, own[..., 0] - over, own[..., 0]); own[..., 2] = np.where(rim, own[..., 2] - over, own[..., 2])
    alpha[alpha < 0.08] = 0
    return Image.fromarray(np.dstack([own, alpha * 255]).clip(0, 255).astype(np.uint8), "RGBA")


def seamless(im, size):
    """A tile whose edges meet: the outer eighth melts into the picture's other side."""
    a = np.asarray(im.convert("RGB").resize((size + size // 8,) * 2, Image.LANCZOS)).astype(float)
    n = size // 8
    k = np.linspace(0, 1, n)
    a[:, :n] = a[:, :n] * k[None, :, None] + a[:, size:] * (1 - k)[None, :, None]; a = a[:, :size]
    a[:n] = a[:n] * k[:, None, None] + a[size:] * (1 - k)[:, None, None]; a = a[:size]
    return Image.fromarray(a.clip(0, 255).astype(np.uint8))


def light(im, white=False):
    """Light on black: the brightest channel is how solid it is, and the colour is brought back to full. `white`: no colour at all."""
    a = np.asarray(im.convert("RGB")).astype(float)
    alpha = np.clip((a.max(axis=2) - 10) / 235, 0, 1)
    own = a / np.maximum(a.max(axis=2), 1)[..., None] * 255
    if white:
        own = np.repeat(np.clip(205 + a.mean(axis=2) * 0.2, 0, 255)[..., None], 3, axis=2)
    return Image.fromarray(np.dstack([own, alpha * 255]).clip(0, 255).astype(np.uint8), "RGBA")


def parts(im, cols, rows, step=3, join=1):
    """One picture per cell. A piece belongs to the cell its middle is in, so nothing that reaches over a line is cut."""
    a = np.asarray(im)
    m = grow(a[::step, ::step, 3] > 40, join)
    label = np.zeros(m.shape, int)
    cell = [-1]
    for y0, x0 in zip(*np.nonzero(m)):
        if label[y0, x0]:
            continue
        n = len(cell); label[y0, x0] = n; todo, ys, xs = [(y0, x0)], [], []
        while todo:
            y, x = todo.pop(); ys.append(y); xs.append(x)
            for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= ny < m.shape[0] and 0 <= nx < m.shape[1] and m[ny, nx] and not label[ny, nx]:
                    label[ny, nx] = n; todo.append((ny, nx))
        cy, cx = (min(ys) + max(ys)) / 2 * step, (min(xs) + max(xs)) / 2 * step
        cell.append(min(rows - 1, int(cy * rows / a.shape[0])) * cols + min(cols - 1, int(cx * cols / a.shape[1])) if len(ys) > 6 else -1)
    big = np.kron(label, np.ones((step, step), int))[:a.shape[0], :a.shape[1]]
    out = []
    for c in range(cols * rows):
        p = a.copy(); p[np.array(cell)[big] != c] = 0
        out.append(Image.fromarray(p, "RGBA"))
    return out


def grid(im, cols, rows):
    """Plain cells, for soft light that has no edge to follow."""
    w, h = im.width // cols, im.height // rows
    return [im.crop((x * w, y * h, x * w + w, y * h + h)) for y in range(rows) for x in range(cols)]


def bbox(im, level=24):
    return im.getchannel("A").point(lambda v: 255 if v > level else 0).getbbox()


def fit(im, w, h, pad=6, foot=False, box=None, k=None):
    im = im.crop(box or bbox(im))
    k = k or min((w - 2 * pad) / im.width, (h - 2 * pad) / im.height)
    im = im.convert("RGBa").resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS).convert("RGBA")
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    out.paste(im, ((w - im.width) // 2, h - pad - im.height if foot else (h - im.height) // 2))
    return out


def sheet(name):
    f = os.path.join(src, f"tp3-{name}.png")
    return Image.open(f) if os.path.exists(f) and (len(sys.argv) < 4 or name in sys.argv[3:]) else None


def save(im, name):
    im.save(os.path.join(painted, name + ".png"), optimize=True); print(name, im.size)


def icon(im, name, size=96, pad=3):
    fit(im, size, size, pad).save(os.path.join(ui, name + ".webp"), quality=92, method=6); print(name)


if s := sheet("shrines"):
    for k, p in zip(("fury", "storm", "greed", "blood", "chance", "spent"), parts(green(s), 3, 2)):
        save(fit(p, 320, 384, foot=True), f"obj-shrine-{k}")
if s := sheet("chest"):
    three = parts(green(s), 3, 1)
    boxes = [bbox(p) for p in three]
    k = min(308 / max(b[2] - b[0] for b in boxes), 308 / max(b[3] - b[1] for b in boxes))  # one scale, so the chest does not jump
    for name, p in zip(("obj-chest", "obj-chest-opening", "obj-chest-open"), three):
        save(fit(p, 320, 320, foot=True, k=k), name)
    icon(three[2], "chest", 192, 4)
if s := sheet("torch"):
    p = parts(green(s), 3, 2)
    b = bbox(p[0]); mid = b[0] + (b[2] - b[0]) * 0.72                       # the torch, not the bracket, sits in the middle
    half = max(mid - b[0], b[2] - mid)
    save(fit(p[0], 128, 128, 4, box=(int(mid - half), b[1], int(mid + half), b[3])), "env-sconce")
    save(fit(p[1], 256, 256), "decal-crack")
    boxes = [bbox(x) for x in p[2:]]
    k = min(116 / max(b[2] - b[0] for b in boxes), 116 / max(b[3] - b[1] for b in boxes))
    for i, x in enumerate(p[2:]):
        save(fit(x, 128, 128, foot=True, k=k), f"env-flame{i}")
if s := sheet("rings"):
    for (name, size), p in zip((("fx-warn", 512), ("fx-safe", 512), ("fx-soak", 512), ("fx-frost", 512), ("fx-levelup", 384), ("fx-bubble", 384)), grid(light(s), 3, 2)):
        solid = p.copy(); solid.putalpha(p.getchannel("A").filter(ImageFilter.MinFilter(5)))   # a stray spark does not count
        b = bbox(solid, 60)
        cx, cy, r = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2, max(b[2] - b[0], b[3] - b[1]) / 2 + 2
        yy, xx = np.ogrid[:p.height, :p.width]
        q = np.asarray(p).copy(); q[np.hypot(xx - cx, yy - cy) > r + 1] = 0; p = Image.fromarray(q, "RGBA")
        save(fit(p, size, size, round(size * 0.01), box=tuple(round(v) for v in (cx - r, cy - r, cx + r, cy + r))), name)
if s := sheet("white"):
    for (name, size), p in zip((("fx-arc", 384), ("fx-hit", 256), ("fx-puff", 256), ("fx-ring", 384), ("fx-arrow", 128)), parts(light(s, True), 3, 2)):
        save(fit(p.transpose(Image.ROTATE_90) if name == "fx-arc" else p, size, size), name)   # the swing bulges up, like the drawn one
if s := sheet("raidfx"):
    p = parts(green(s), 2, 2)
    save(fit(p[0], 512, 512), "fx-hz-breath"); save(fit(p[1], 512, 512), "fx-hz-soak")
    save(fit(p[2], 256, 256, foot=True), "m-ward_pearl"); icon(p[3], "ic-settings", 192, 6)
if s := sheet("icons"):
    names = ("star", "star-empty", "lock", "unlock", "skull", "crown", "streak", "gift", "title", "codex",
             "coin-gold", "coin-silver", "coin-copper", "tank", "healer", "damage", "heart", "key", "forge", "season-frost")
    for name, p in zip(names, parts(green(s), 5, 4, 2, 0)):
        icon(p, "ic-" + name, 192 if name.startswith("season") else 96)
if s := sheet("props"):
    for (kind, arena), p in zip([(k, a) for k in ("pillar", "grave") for a in ("sunken_court", "roost", "hollow_crown")], parts(green(s), 3, 2)):
        save(fit(p, 256, 358, foot=True), f"env-{kind}-{arena}")
# painted again, whole this time, at the size of the file they replace: the figure keeps the place and height it had
AGAIN = {"r1": (green, ["hero-priest-t3", "hero-rogue-t2", "hero-rogue-t3", "hero-mage-t2"]),
         "r2": (green, ["hero-shaman-t2", "m-candle_tosser-atk", "boss-countess_vael-atk", "boss-ilsabet-wind"]),
         "r3": (magenta, ["hero-druid-t3", "boss-stitched_colossus-atk", "boss-deacon_vile-atk", "boss-queen_sekhra-wind"]),
         "r4": (magenta, ["boss-the_sand_king-atk", "boss-the_sand_king-wind", "boss-foreman_grisk-atk", "m-bat-walk"])}
for name, (cut, files) in AGAIN.items():
    if s := sheet(name):
        for file, p in zip(files, parts(cut(s), 2, 2)):
            old = Image.open(os.path.join(painted, ("m-bat" if file == "m-bat-walk" else file) + ".png"))
            save(fit(p, old.width, old.height, 6, foot=file != "m-bat-walk"), file)
for a in ("sunken_court", "roost", "hollow_crown"):
    if s := sheet(f"floor-{a}"):
        save(seamless(s, 512), f"floor-{a}")
    if s := sheet(f"wall-{a}"):
        save(seamless(s, 256), f"wall-{a}")
if s := sheet("sandking"):                                                 # again with a short blast, so he does not shrink as he strikes
    save(fit(parts(magenta(s), 1, 1)[0], 256, 256, 6, foot=True), "boss-the_sand_king-atk")
for n in ("endless", "world", "friends", "gifts"):
    if s := sheet(f"page-{n}"):
        h = round(s.width * 604 / 1080); y = max(0, (s.height - h) // 2)
        s.convert("RGB").crop((0, y, s.width, y + h)).resize((1080, 604), Image.LANCZOS).save(os.path.join(mobile, f"assets/play/banners/page-{n}.jpg"), quality=84, optimize=True, progressive=True)
if s := sheet("embers"):
    icon(green(s), "ic-season-embers", 192, 6)
if s := sheet("splash"):
    p = magenta(s); p = p.crop(bbox(p))
    ys, xs = np.nonzero(np.asarray(p)[..., 3] > 20)                        # all of it inside the circle newer phones cut the splash to
    r = np.hypot(xs - p.width / 2, ys - p.height / 2).max()
    fit(p, 1024, 1024, k=1024 * 0.4 / r).save(os.path.join(mobile, "assets/game/source/splash-painted.png"), optimize=True)
