#!/usr/bin/env python3
"""The painted hero sets of Trash Pull (a look that replaces the hero's picture instead of colouring it): Dragonfire, the sign-up gift.

From two cut-outs a class, transparent and facing right with the feet on the bottom edge (mobile/assets/play/painted/skins/
<set>-<class>.png and <set>-<class>-atk.png, 512 px), it makes:
  assets/game/skins/<set>/<class>.webp      the hub's hero
  assets/game/skins/<set>/<class>-win.webp  the win screen's strike pose
  assets/play/skins/<set>-<class>.webp      the fight's small sheet, loaded only when the set is worn: 5 cells a row (four steps, then
                                            the strike), facing right on the first row and left on the second (src/play/skins.ts)
Run from the repo root: python3 mobile/scripts/gen-skin-art.py dragonfire   (needs Pillow)"""
import os, sys
from PIL import Image

A = "mobile/assets/"
HEROES = ["warrior", "paladin", "hunter", "rogue", "priest", "shaman", "mage", "warlock", "druid"]
CELL, GAP = 140, 2  # src/play/skins.ts has the same numbers
STEPS = [(1, 1, 0), (1.03, 0.96, -2), (1, 1.01, 0), (1.03, 0.96, 2)]  # gen-play-art.mjs paintedFrame: a squash and a tilt around the feet


def cell(im, sx, sy, rot):
    big = CELL * 4
    box = Image.new("RGBA", (big, big))
    w, h = round(big * 0.92 * sx), round(big * 0.92 * sy)
    box.alpha_composite(im.resize((w, h), Image.LANCZOS), ((big - w) // 2, round(big * 0.97) - h))
    box = box.rotate(-rot, Image.BICUBIC, center=(big / 2, big * 0.97))
    return box.resize((CELL, CELL), Image.LANCZOS)


def main(name):
    os.makedirs(f"{A}game/skins/{name}", exist_ok=True)
    os.makedirs(f"{A}play/skins", exist_ok=True)
    for hero in HEROES:
        still = Image.open(f"{A}play/painted/skins/{name}-{hero}.png").convert("RGBA")
        strike = Image.open(f"{A}play/painted/skins/{name}-{hero}-atk.png").convert("RGBA")
        still.save(f"{A}game/skins/{name}/{hero}.webp", quality=86, method=6, alpha_quality=92)
        strike.resize((400, 400), Image.LANCZOS).save(f"{A}game/skins/{name}/{hero}-win.webp", quality=84, method=6, alpha_quality=90)
        frames = [cell(still, *s) for s in STEPS] + [cell(strike, 1, 1, 0)]
        pitch = CELL + GAP
        sheet = Image.new("RGBA", (pitch * 5, pitch * 2))
        for i, f in enumerate(frames):
            sheet.paste(f, (i * pitch, 0))
            sheet.paste(f.transpose(Image.FLIP_LEFT_RIGHT), (i * pitch, pitch))
        sheet.save(f"{A}play/skins/{name}-{hero}.webp", quality=92, method=6, alpha_quality=96)
    print(name, len(HEROES), "heroes")


if __name__ == "__main__":
    main(*sys.argv[1:])
