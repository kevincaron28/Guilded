#!/usr/bin/env python3
"""Trash Pull's shop pictures (27 December 2026): cuts the ChatGPT pictures painted on flat magenta into the shop's own files, then
packs what a fight draws into one small sheet that loads only when something of it is worn.

usage: python3 mobile/scripts/gen-shop-art.py [SOURCE DIR]   (from the repo root; without a source only the fight sheet is packed again)
  SOURCE DIR holds ashen-sovereign-warrior.png, bandit-king-rogue.png, snowy-owl-mage.png (standing left, striking right),
  ghostbone-items.png (wings, hand, raccoon standing, raccoon running) and shop-room.png.
  -> mobile/assets/game/shop/*.webp, mobile/assets/play/atlas-shop.webp, mobile/src/play/atlas-shop.ts"""
import os, sys
import numpy as np
from PIL import Image

OUT, SHEET, INDEX = "mobile/assets/game/shop/", "mobile/assets/play/atlas-shop.webp", "mobile/src/play/atlas-shop.ts"
BOX = 1.2          # a set's picture is this much larger than the plain hero's box: crowns and cloaks get room, the body keeps its size
SIDE = 640         # pixels of a set's picture
PX = 3             # fight sheet: pixels per engine unit
# each set: its source, the item, and how much of the plain hero's box one source pixel is (the body matches the plain hero's)
SETS = {"ashen-sovereign-warrior": ("ashen_sovereign", 0.97 / 668), "bandit-king-rogue": ("bandit_king", 0.95 / 795), "snowy-owl-mage": ("snowy_owl", 0.74 / 593)}


def grow(mask, n=1):
    for _ in range(n):
        out = mask.copy()
        out[1:] |= mask[:-1]; out[:-1] |= mask[1:]; out[:, 1:] |= mask[:, :-1]; out[:, :-1] |= mask[:, 1:]
        mask = out
    return mask


def cut(im):
    """Magenta to transparency, as slice-magenta-sheets.py does it: how far a pixel leans to magenta says how much of it is background."""
    a = np.asarray(im.convert("RGB")).astype(float)
    lean = np.minimum(a[..., 0], a[..., 2]) - a[..., 1]
    back = np.clip((lean - 70) / 150, 0, 1)
    alpha = 1 - back
    bg = np.median(a[:6].reshape(-1, 3), axis=0)
    own = np.clip((a - back[..., None] * bg) / np.maximum(alpha, 0.05)[..., None], 0, 255)
    rim = grow(alpha < 0.6, 3) & (alpha > 0)
    spill = np.minimum(own[..., 0], own[..., 2]) - own[..., 1]
    fix = np.where(rim & (spill > 12), spill - 12, 0)
    own[..., 0] -= fix; own[..., 2] -= fix
    alpha[alpha < 0.08] = 0
    alpha[:4] = alpha[-4:] = 0; alpha[:, :4] = alpha[:, -4:] = 0   # the picture's own edge is never paint
    return Image.fromarray(np.dstack([own.clip(0, 255), alpha * 255]).astype(np.uint8), "RGBA")


def trim(im):
    return im.crop(im.getchannel("A").point(lambda v: 255 if v > 24 else 0).getbbox())


def sized(im, w, h):
    return im.convert("RGBa").resize((max(1, round(w)), max(1, round(h))), Image.LANCZOS).convert("RGBA")


def halves(im):
    """The two figures: the emptiest column near the middle is where they part."""
    a = np.asarray(im.getchannel("A")).astype(int).sum(0)
    m = im.width // 2
    x = min(range(m - im.width // 8, m + im.width // 8), key=lambda i: (a[max(0, i - 3):i + 4].sum(), abs(i - m)))
    return im.crop((0, 0, x, im.height)), im.crop((x, 0, im.width, im.height))


def standing(im, side, scale):
    """In a square, centred, feet on the bottom edge."""
    im = trim(im); im = sized(im, im.width * scale, im.height * scale)
    assert im.width <= side and im.height <= side, (im.size, side)
    out = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    out.paste(im, ((side - im.width) // 2, side - im.height))
    return out


def slice_sources(src):
    os.makedirs(OUT, exist_ok=True)
    save = lambda im, name: im.save(f"{OUT}{name}.webp", quality=88, method=6)
    for file, (item, k) in SETS.items():
        for pose, half in zip(("", "-atk"), halves(cut(Image.open(f"{src}/{file}.png")))):
            save(standing(half, SIDE, k * SIDE / BOX), item + pose)
    q = cut(Image.open(f"{src}/ghostbone-items.png")); m = q.width // 2
    for name, box in {"ghostbone": (0, 0), "grave_grab": (m, 0), "scraps": (0, m), "scraps-run": (m, m)}.items():
        im = trim(q.crop((*box, box[0] + m, box[1] + m)))
        save(sized(im, im.width, im.height), name)
    # the room fills a tall phone: painted to the pedestal, then night
    room = Image.open(f"{src}/shop-room.png").convert("RGB")
    room = room.resize((720, round(room.height * 720 / room.width)), Image.LANCZOS)
    tall = Image.new("RGB", (720, 1560), (12, 6, 20)); tall.paste(room, (0, 0))
    a = np.asarray(tall).astype(float); y = np.clip((np.arange(1560) - 960) / 260, 0, 1)[:, None, None]
    Image.fromarray((a * (1 - y) + np.array([12, 6, 20]) * y).astype(np.uint8)).save(f"{OUT}room.webp", quality=80, method=6)


STEPS = [(1, 1, 0), (1.03, 0.96, -2), (1, 1.01, 0), (1.03, 0.96, 2)]   # gen-play-art.mjs paintedFrame's walk


def step(im, sx, sy, turn):
    """One walking frame: squashed and turned about the feet."""
    w, h = im.size
    s = sized(im, w * sx, h * sy)
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0)); out.paste(s, ((w - s.width) // 2, h - s.height))
    return out.rotate(-turn, Image.BICUBIC, center=(w / 2, h * 0.97)) if turn else out


def pack():
    cells = {}
    both = lambda key, tail, im: cells.update({f"{key}:r{tail}": im, f"{key}:l{tail}": im.transpose(Image.FLIP_LEFT_RIGHT)})
    art = lambda name: Image.open(f"{OUT}{name}.webp").convert("RGBA")
    side = round(60 * BOX * PX)
    for item, _ in SETS.values():
        still = sized(art(item), side, side)
        for f, s in enumerate(STEPS): both(f"shop:{item}", f, step(still, *s))
        both(f"shop:{item}", "a", sized(art(item + "-atk"), side, side))
    wings = art("ghostbone"); w = 84 * PX; h = w * wings.height / wings.width
    for f, narrow in enumerate((1, 0.9, 0.8)): cells[f"shop:ghostbone:{f}"] = sized(wings, w * narrow, h * (1 + (1 - narrow) * 0.25))
    for f, name in enumerate(("scraps", "scraps-run")):
        im = art(name); both("shop:scraps", f, sized(im, 32 * PX, 32 * PX * im.height / im.width))
    hand = art("grave_grab"); cells["shop:grave_grab"] = sized(hand, 90 * PX, 90 * PX * hand.height / hand.width)
    # shelves, the tallest first
    width, x, y, row, at = 6 * (side + 2), 0, 0, 0, {}
    for key, im in sorted(cells.items(), key=lambda kv: (-kv[1].height, kv[0])):
        if x + im.width > width: x, y, row = 0, y + row + 2, 0
        at[key] = (x, y); x += im.width + 2; row = max(row, im.height)
    sheet = Image.new("RGBA", (width, y + row), (0, 0, 0, 0))
    for key, (x, y) in at.items(): sheet.paste(cells[key], (x, y))
    sheet.save(SHEET, quality=88, method=6)
    rows = "\n".join(f'  "{k}": [{at[k][0]}, {at[k][1]}, {cells[k].width}, {cells[k].height}],' for k in sorted(cells)).rstrip(",")
    open(INDEX, "w", encoding="utf8").write(f"""// Generated by mobile/scripts/gen-shop-art.py. Do not edit by hand.
// The shop's looks in a fight (assets/play/atlas-shop.webp), loaded only while something of it is worn: [x, y, width, height] at
// SHOP_PX pixels per unit. Keys: shop:<set>:<side><0-3 walk, a strike>, shop:<wings>:<0-2 folding>, shop:<pet>:<side><0 still, 1 run>, shop:<finisher>.
export const SHOP_PX = {PX};
export const SHOP_ATLAS: Readonly<Record<string, readonly [number, number, number, number]>> = {{
{rows}
}};
""")
    print(sheet.size, os.path.getsize(SHEET))


if len(sys.argv) > 1: slice_sources(sys.argv[1])
pack()
print(sorted((f, os.path.getsize(OUT + f)) for f in os.listdir(OUT)))
