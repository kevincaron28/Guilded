#!/usr/bin/env python3
"""Trash Pull's shop pictures (27 December 2026): cuts the ChatGPT pictures painted on flat magenta into the shop's own files, then
packs what a fight draws into one small sheet that loads only when something of it is worn.

usage: python3 mobile/scripts/gen-shop-art.py [SOURCE DIR]   (from the repo root; without a source only the fight sheet is packed again)
  SOURCE DIR holds the nine outfits (SETS: standing left, striking right), the wings, companions and finishers four to a sheet
  (ITEMS) and shop-room.png. The colours (DYES) and the small things of the trails and PULL effects are made from them
  here (shop_dyes.py, shop_bits.py).
  -> mobile/assets/game/shop/*.webp (large pictures), mobile/assets/play/shop/<set>.webp (one small fight sheet an outfit),
     mobile/assets/play/atlas-shop.webp (wings, companions, finishers and bits), mobile/src/play/atlas-shop.ts,
     mobile/src/play/shop-sheets.ts and mobile/src/game/shopArt.ts"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image

OUT, SHEET, INDEX = "mobile/assets/game/shop/", "mobile/assets/play/atlas-shop.webp", "mobile/src/play/atlas-shop.ts"
BOX = 1.2          # a set's picture is this much larger than the plain hero's box: crowns and cloaks get room, the body keeps its size
SIDE = 640         # pixels of a set's picture
PX = 3             # fight sheets: pixels per engine unit
PITCH = 218        # an outfit's sheet: from one cell to the next
SETS_OUT, BITS = "mobile/assets/play/shop/", "mobile/scripts/shop-bits/"
# each set: its source, the item, and how much of the plain hero's box one source pixel is (the body matches the plain hero's)
SETS = {"gravekeeper-warrior": ("gravekeeper", 1.03 / 755), "bandit-king-rogue": ("bandit_king", 0.95 / 795), "snowy-owl-mage": ("snowy_owl", 0.74 / 593),
        "bell-ringer-paladin": ("bell_ringer", 1 / 765), "moth-hunter-hunter": ("moth_hunter", 1 / 715), "candle-keeper-priest": ("candle_keeper", 1 / 800),
        "toad-caller-shaman": ("toad_caller", 1 / 700), "crow-doctor-warlock": ("crow_doctor", 1 / 690), "autumn-stag-druid": ("autumn_stag", 1 / 690)}

# the sheets of four: what lies top left, top right, bottom left and bottom right (a companion has two poses: still, then <id>-run)
ITEMS = {"ghostbone-items": ("ghostbone", "grave_grab", "scraps", "scraps-run"), "wings-sheet": ("moth_wings", "crow_wings", "owl_wings", "leaf_wings"),
         "mixed-sheet": ("candle_wings", "bell_toll", "toad_gulp", "root_grasp"), "pets-1-sheet": ("little_toad", "little_toad-run", "errand_crow", "errand_crow-run"),
         "pets-2-sheet": ("owl_chick", "owl_chick-run", "lantern_moth", "lantern_moth-run"), "last-sheet": ("acorn_squirrel", "acorn_squirrel-run", "crow_murder", None)}
WINGS = ("ghostbone", "moth_wings", "crow_wings", "owl_wings", "leaf_wings", "candle_wings")
FINISH = ("grave_grab", "bell_toll", "toad_gulp", "root_grasp", "crow_murder")
# a companion's width in the fight, in engine units: standing, then on the move
PETS = {"scraps": (32, 35), "little_toad": (22, 30), "errand_crow": (27, 34), "owl_chick": (25, 37), "lantern_moth": (28, 35), "acorn_squirrel": (28, 35)}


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
    from shop_dyes import DYES, KEEP, dye
    import shop_bits
    os.makedirs(OUT, exist_ok=True)
    save = lambda im, name, quality=88: im.save(f"{OUT}{name}.webp", quality=quality, method=4)
    sheets = {}
    for file, (item, k) in SETS.items():
        sheets[file] = cut(Image.open(f"{src}/{file}.png"))
        for i, (pose, half) in enumerate(zip(("", "-atk"), halves(sheets[file]))):
            half = trim(half)
            save(standing(half, SIDE, k * SIDE / BOX), item + pose)
            for color, rules in DYES[item].items():
                save(standing(dye(half, rules, KEEP.get(item, ((), ()))[i]), SIDE, k * SIDE / BOX), color + pose, 82)
    for file, names in ITEMS.items():
        q = cut(Image.open(f"{src}/{file}.png")); m = q.width // 2
        for name, (x, y) in zip(names, ((0, 0), (m, 0), (0, m), (m, m))):
            if name: im = trim(q.crop((x, y, x + m, y + m))); save(sized(im, im.width, im.height), name)
    shop_bits.make(sheets, OUT, trim, sized)
    # the room fills a tall phone: painted to the pedestal, then night
    room = Image.open(f"{src}/shop-room.png").convert("RGB")
    room = room.resize((720, round(room.height * 720 / room.width)), Image.LANCZOS)
    tall = Image.new("RGB", (720, 1560), (12, 6, 20)); tall.paste(room, (0, 0))
    a = np.asarray(tall).astype(float); y = np.clip((np.arange(1560) - 960) / 260, 0, 1)[:, None, None]
    Image.fromarray((a * (1 - y) + np.array([12, 6, 20]) * y).astype(np.uint8)).save(f"{OUT}room.webp", quality=80, method=4)


STEPS = [(1, 1, 0), (1.03, 0.96, -2), (1, 1.01, 0), (1.03, 0.96, 2)]   # gen-play-art.mjs paintedFrame's walk


def step(im, sx, sy, turn):
    """One walking frame: squashed and turned about the feet."""
    w, h = im.size
    s = sized(im, w * sx, h * sy)
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0)); out.paste(s, ((w - s.width) // 2, h - s.height))
    return out.rotate(-turn, Image.BICUBIC, center=(w / 2, h * 0.97)) if turn else out


def pack():
    from shop_dyes import DYES
    cells = {}
    both = lambda key, tail, im: cells.update({f"{key}:r{tail}": im, f"{key}:l{tail}": im.transpose(Image.FLIP_LEFT_RIGHT)})
    art = lambda name: Image.open(f"{OUT}{name}.webp").convert("RGBA")
    side = round(60 * BOX * PX)
    # an outfit's own sheet, loaded only while someone in the fight wears it: four steps and the strike, facing right, then left
    os.makedirs(SETS_OUT, exist_ok=True)
    looks = [name for item, _ in SETS.values() for name in (item, *DYES[item])]
    for name in looks:
        still = sized(art(name), side, side)
        row = [step(still, *s) for s in STEPS] + [sized(art(name + "-atk"), side, side)]
        sheet = Image.new("RGBA", (5 * PITCH - 2, 2 * PITCH - 2), (0, 0, 0, 0))
        for i, im in enumerate(row): sheet.paste(im, (i * PITCH, 0)); sheet.paste(im.transpose(Image.FLIP_LEFT_RIGHT), (i * PITCH, PITCH))
        sheet.save(f"{SETS_OUT}{name}.webp", quality=85, method=4)
    for name in WINGS:
        wings = art(name); w = 84 * PX; h = w * wings.height / wings.width
        if name != "ghostbone": wings = Image.merge("RGBA", (*(c.point(lambda v: round(v * 0.78)) for c in wings.split()[:3]), wings.getchannel("A")))   # full wings are darker in the fight, so the hero stands out before them
        for f, narrow in enumerate((1, 0.9, 0.8)): cells[f"shop:{name}:{f}"] = sized(wings, w * narrow, h * (1 + (1 - narrow) * 0.25))
    for name, wide in PETS.items():
        for f, w in enumerate(wide): im = art(name + "-run" * f); both(f"shop:{name}", f, sized(im, w * PX, w * PX * im.height / im.width))
    for name in FINISH: im = art(name); cells[f"shop:{name}"] = sized(im, 90 * PX, 90 * PX * im.height / im.width)
    for name in sorted(f[5:-5] for f in os.listdir(OUT) if f.startswith("pull_")): cells[f"shop:sign:{name}"] = sized(art(f"pull_{name}"), 300, 300)
    for f in sorted(os.listdir(BITS)): im = Image.open(BITS + f).convert("RGBA"); k = 44 / max(im.size); cells[f"shop:bit:{f[:-5]}"] = sized(im, im.width * k, im.height * k)
    # shelves, the tallest first
    width, x, y, row, at = 1024, 0, 0, 0, {}
    for key, im in sorted(cells.items(), key=lambda kv: (-kv[1].height, kv[0])):
        if x + im.width > width: x, y, row = 0, y + row + 2, 0
        at[key] = (x, y); x += im.width + 2; row = max(row, im.height)
    sheet = Image.new("RGBA", (width, y + row), (0, 0, 0, 0))
    for key, (x, y) in at.items(): sheet.paste(cells[key], (x, y))
    sheet.save(SHEET, quality=88, method=4)
    rows = "\n".join(f'  "{k}": [{at[k][0]}, {at[k][1]}, {cells[k].width}, {cells[k].height}],' for k in sorted(cells)).rstrip(",")
    open(INDEX, "w", encoding="utf8").write(f"""// Generated by mobile/scripts/gen-shop-art.py. Do not edit by hand.
// The shop's looks in a fight (assets/play/atlas-shop.webp), loaded only while something of it is worn: [x, y, width, height] at
// SHOP_PX pixels per unit. Keys: shop:<wings>:<0-2 folding>, shop:<pet>:<side><0 still, 1 run>, shop:<finisher>, shop:sign:<PULL>, shop:bit:<small thing of a trail or a PULL>.
export const SHOP_PX = {PX};
/** Every outfit and colour, in the order of their sheets (shop-sheets.ts): five cells a row of SET_CELL pixels, SET_PITCH apart, four steps
 * and the strike, facing right, then left. */
export const SET_IDS: readonly string[] = [{", ".join(f'"{n}"' for n in looks)}];
export const SET_CELL = {side}, SET_PITCH = {PITCH};
export const SHOP_ATLAS: Readonly<Record<string, readonly [number, number, number, number]>> = {{
{rows}
}};
""")
    print(sheet.size, os.path.getsize(SHEET))
    req = "/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */"
    open("mobile/src/play/shop-sheets.ts", "w", encoding="utf8").write(f"""// Generated by mobile/scripts/gen-shop-art.py. Do not edit by hand.
// The outfits' fight sheets, one small file each: only the ones someone in the fight wears are read (atlas-shop.ts SET_IDS).
{req}
export const SET_SHEETS: Readonly<Record<string, number>> = {{
""" + ",\n".join(f'  {n}: require("../../assets/play/shop/{n}.webp") as number' for n in looks) + "\n};\n")
    files = sorted(f[:-5] for f in os.listdir(OUT) if f.endswith(".webp") and f != "room.webp" and not f.endswith("-run.webp"))
    key = lambda n: n if n.isidentifier() else f'"{n}"'
    open("mobile/src/game/shopArt.ts", "w", encoding="utf8").write(f"""// Generated by mobile/scripts/gen-shop-art.py. Do not edit by hand.
// The shop's large pictures, by the piece's id (an outfit's strike pose is <id>-atk; a frame's little sign is mark-<id>).
{req}
export const SHOP_ART: Readonly<Record<string, number>> = {{
""" + ",\n".join(f'  {key(n)}: require("../../assets/game/shop/{n}.webp") as number' for n in files) + "\n};\n")


if len(sys.argv) > 1: slice_sources(sys.argv[1])
pack()
print(sorted((f, os.path.getsize(OUT + f)) for f in os.listdir(OUT)))
