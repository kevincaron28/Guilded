#!/usr/bin/env python3
"""The dated events' tall backdrops and the headliners that stand on them (game/EventPage.tsx), put together from the game's own art:
one 720 x 1560 picture per event (its painted banner, cropped to the part worth a phone's width, over the dark where the words go)
and every headliner cut out of its fight sprite. Run from the repo root: python3 mobile/scripts/gen-event-art.py  (needs Pillow)"""
import os, re
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

A, OUT, BOSS = "mobile/assets/play/", "mobile/assets/game/home/", "mobile/assets/game/bosses/"
W, H = 720, 1560

def ramp(stops):
    """A column of alpha, straight lines between (y, alpha) points."""
    col = Image.new("L", (1, H))
    for y in range(H):
        for (y0, a0), (y1, a1) in zip(stops, stops[1:]):
            if y0 <= y <= y1:
                col.putpixel((0, y), int(a0 + (a1 - a0) * (y - y0) / max(1, y1 - y0)))
                break
    return col.resize((W, H))

def scene(event, focus, soft, height=980):
    """`focus`: where the middle of the crop lies in the banner (0 to 1); `soft`: the blur that sets the picture behind a headliner."""
    sky = Image.open(f"{A}banners/event-{event}.jpg").convert("RGB")
    sky = sky.resize((round(sky.width * height / sky.height), height), Image.LANCZOS)
    x = min(max(0, round(sky.width * focus - W / 2)), sky.width - W)
    sky = sky.crop((x, 0, x + W, height))
    if soft:
        sky = sky.filter(ImageFilter.GaussianBlur(soft))
    im = Image.new("RGB", (W, H), (12, 6, 20))
    top = 90
    im.paste(sky.crop((0, 0, W, top)).transpose(Image.FLIP_TOP_BOTTOM).filter(ImageFilter.GaussianBlur(4)), (0, 0))
    im.paste(sky, (0, top))
    ground = sky.crop((0, height - 300, W, height)).transpose(Image.FLIP_TOP_BOTTOM).filter(ImageFilter.GaussianBlur(8))
    im.paste(ground.resize((W, H - height - top)), (0, height + top))
    if soft:
        # a pool of warm light where the headliner stands
        glow = Image.new("L", (W, H), 0)
        ImageDraw.Draw(glow).ellipse((60, 860, W - 60, 1080), fill=120)
        im = ImageEnhance.Brightness(im).enhance(0.82)
        im.paste((214, 122, 58), (0, 0), glow.filter(ImageFilter.GaussianBlur(70)))
    im.paste((12, 6, 20), (0, 0), ramp([(0, 170), (260, 80), (480, 10), (880, 20), (1100, 130), (1300, 225), (H, 255)]))
    im.save(f"{OUT}event-{event}.webp", quality=76, method=6)

def headliners():
    """The last two bosses of every zone on the road: its great foe and its dungeon's, read from content.ts so the two never drift."""
    text = open("mobile/src/campaign/content.ts", encoding="utf8").read()
    os.makedirs(BOSS, exist_ok=True)
    ids = re.findall(r'\["(?:zone|dungeon)", "(\w+)"', text)
    for name in ids:
        p = f"{A}painted/boss-{name}.png"
        if not os.path.exists(p):
            continue
        im = Image.open(p).convert("RGBA")
        im = im.crop(im.getbbox())
        # a square with the feet on its bottom edge, so every headliner stands on the same line
        side = max(im.size)
        box = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        box.paste(im, ((side - im.width) // 2, side - im.height))
        im = box
        im.save(f"{BOSS}{name}.webp", quality=88, method=6)
    return ids

scene("great-pull-2027", 0.73, 2)
scene("horde-weeks-2027", 0.44, 0)
scene("ember-night-2027", 0.5, 2)
ids = headliners()
print(len(ids), "headliners;", sorted((f, os.path.getsize(d + f)) for d in (OUT, BOSS) for f in os.listdir(d) if f.startswith("event-") or d == BOSS))
