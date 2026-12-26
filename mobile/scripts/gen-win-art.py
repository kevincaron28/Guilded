#!/usr/bin/env python3
"""The hero on Trash Pull's win screen (mobile/assets/game/win), one picture for each class and gear tier, from its painted strike
pose (mobile/assets/play/painted/hero-<class>[-t<tier>]-atk.png): where the painting runs into the edge of its square, it fades
out instead of stopping dead. Run it again after a strike pose changes. A painted victory pose simply replaces its file (take that
class out of here then). Run from the repo root: python3 mobile/scripts/gen-win-art.py  (needs Pillow and numpy)"""
import glob, os
import numpy as np
from PIL import Image

SRC, OUT = "mobile/assets/play/painted/", "mobile/assets/game/win/"
CASTERS = {"priest", "shaman", "mage", "warlock"}  # the light leaving their hand is wider than the picture

def smooth(v):
    v = np.clip(v, 0, 1)
    return v * v * (3 - 2 * v)

os.makedirs(OUT, exist_ok=True)
files = sorted(glob.glob(f"{SRC}hero-*-atk.png"))
for f in files:
    name = os.path.basename(f)[len("hero-"):-len("-atk.png")]
    a = np.array(Image.open(f).convert("RGBA")).astype(float)
    h, w = a.shape[:2]
    x, y = np.arange(w), np.arange(h)
    alpha = a[:, :, 3] * smooth((w - x) / (26 if name.split("-")[0] in CASTERS else 6))[None, :] * smooth((x + 1) / 4)[None, :] * smooth((y + 1) / 4)[:, None]
    alpha[alpha < 16] = 0
    a[:, :, 3] = alpha
    Image.fromarray(a.astype(np.uint8)).save(f"{OUT}{name}.webp", quality=86, method=6, alpha_quality=92)
# the night that rises over the scene behind the words
night = np.zeros((200, 4, 4), np.uint8)
night[:, :, :3] = (12, 6, 20)
night[:, :, 3] = (237 * np.clip(np.linspace(0, 1, 200) / 0.62, 0, 1) ** 1.4)[:, None]
Image.fromarray(night).save(f"{OUT}night.png")
print(len(files), "heroes")
