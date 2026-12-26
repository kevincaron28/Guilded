#!/usr/bin/env python3
"""The tall backdrops of the events and of the game's pages, and the headliners that stand on them, put together from the game's own
art: one 720 x 1560 picture per event or page (its painted banner, cropped to the part worth a phone's width, over the dark where
the words go), one dungeon hall per daily crypt arena (its walls, floor and pillars), and every headliner cut out of its fight sprite. Run from the repo root: python3 mobile/scripts/gen-event-art.py  (needs Pillow)"""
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

DARK = [(0, 170), (260, 80), (480, 10), (880, 20), (1100, 130), (1300, 225), (H, 255)]

def scene(name, focus, soft, height=980, dim=DARK, stand=None):
    """`focus`: where the middle of the crop lies in the banner (0 to 1); `soft`: the blur that sets the picture behind a figure;
    `stand`: whether someone stands there, in a pool of warm light (as soon as the picture is soft, unless told otherwise)."""
    sky = Image.open(f"{A}banners/{name}.jpg").convert("RGB")
    # some banners end on a dark strip of a few pixels
    sky = sky.crop((0, 0, sky.width, round(sky.height * 0.985)))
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
    im.paste(ground.resize((W, max(1, H - height - top))), (0, height + top))
    if stand if stand is not None else soft:
        glow = Image.new("L", (W, H), 0)
        ImageDraw.Draw(glow).ellipse((60, 860, W - 60, 1080), fill=120)
        im = ImageEnhance.Brightness(im).enhance(0.82)
        im.paste((214, 122, 58), (0, 0), glow.filter(ImageFilter.GaussianBlur(70)))
    im.paste((12, 6, 20), (0, 0), ramp(dim))
    im.save(f"{OUT}{name}.webp", quality=76, method=6)

def tiled(path, size, w, h):
    t = Image.open(path).convert("RGB").resize((size, size), Image.LANCZOS)
    im = Image.new("RGB", (w, h))
    for y in range(0, h, size):
        for x in range(0, w, size):
            im.paste(t, (x, y))
    return im

def crypt(arena, light):
    """The hall of a daily crypt: its own wall and floor stones, two rows of pillars, torches, and light where the boss stands."""
    P = f"{A}painted/"
    line = 720
    im = Image.new("RGB", (W, H))
    im.paste(ImageEnhance.Brightness(tiled(f"{P}wall-{arena}.png", 230, W, line)).enhance(0.62), (0, 0))
    # the floor runs away from the viewer: its far edge is a third as wide as its near one
    flat = tiled(f"{P}floor-{arena}.png", 420, 2160, 1260)
    deep = H - line
    far, near = 2160, 760
    x0, x1 = (2160 - far) / 2, (2160 - near) / 2
    im.paste(flat.transform((W, deep), Image.PERSPECTIVE, solve([(0, 0), (W, 0), (W, deep), (0, deep)], [(x0, 0), (x0 + far, 0), (x1 + near, 1260), (x1, 1260)]), Image.BICUBIC), (0, line))
    fog = Image.new("L", (W, H), 0)
    ImageDraw.Draw(fog).rectangle((0, line - 70, W, line + 60), fill=200)
    im.paste((10, 8, 16), (0, 0), fog.filter(ImageFilter.GaussianBlur(46)))
    pillar = Image.open(f"{P}env-pillar-{arena}.png").convert("RGBA")
    glow = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(glow)
    for cx, base, tall, bright in [(188, 800, 330, 0.5), (W - 188, 800, 330, 0.5), (34, 960, 620, 0.85), (W - 34, 960, 620, 0.85)]:
        p = pillar.resize((round(pillar.width * tall / pillar.height), tall), Image.LANCZOS)
        a = p.getchannel("A")
        im.paste(ImageEnhance.Brightness(p.convert("RGB")).enhance(bright), (cx - p.width // 2, base - tall), a)
    for i, cx in enumerate((262, W - 262)):
        s = Image.open(f"{P}env-sconce.png").convert("RGBA").resize((110, 110), Image.LANCZOS)
        f = Image.open(f"{P}env-flame{i}.png").convert("RGBA").resize((96, 96), Image.LANCZOS)
        if i:
            s = s.transpose(Image.FLIP_LEFT_RIGHT)
        im.paste(s, (cx - 55, 330), s)
        im.paste(f, (cx - 48 + (22 if not i else -22), 262), f)
        d.ellipse((cx - 150, 190, cx + 150, 490), fill=150)
    d.ellipse((60, 860, W - 60, 1080), fill=120)
    im = Image.composite(Image.blend(im, Image.new("RGB", (W, H), light), 0.42), im, glow.filter(ImageFilter.GaussianBlur(60)))
    im.paste((12, 6, 20), (0, 0), ramp([(0, 190), (200, 90), (420, 10), (880, 10), (1100, 120), (1300, 220), (H, 255)]))
    im.save(f"{OUT}crypt-{arena}.webp", quality=76, method=6)

def solve(dst, src):
    """The eight numbers of a perspective that takes the picture's corners `dst` from `src` (a small Gauss elimination)."""
    m = []
    for (x, y), (u, v) in zip(dst, src):
        m.append([x, y, 1, 0, 0, 0, -u * x, -u * y, u])
        m.append([0, 0, 0, x, y, 1, -v * x, -v * y, v])
    for i in range(8):
        p = max(range(i, 8), key=lambda r: abs(m[r][i]))
        m[i], m[p] = m[p], m[i]
        m[i] = [v / m[i][i] for v in m[i]]
        for r in range(8):
            if r != i:
                m[r] = [a - m[r][i] * b for a, b in zip(m[r], m[i])]
    return [row[8] for row in m]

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

scene("event-great-pull-2027", 0.73, 2)
scene("event-horde-weeks-2027", 0.44, 0)
scene("event-ember-night-2027", 0.5, 2)
# the pages: a list lies over most of these, so the picture keeps to the top and the dark comes sooner
LIST = [(0, 150), (200, 60), (380, 10), (620, 60), (860, 190), (1040, 238), (H, 255)]
scene("event-frostfall-2027", 0.62, 0, 940)
scene("event-frostcrypt-2027", 0.5, 0, 940)
scene("season-frost", 0.5, 0, 900, LIST)
scene("season-embers", 0.53, 0, 900, LIST)
scene("page-world", 0.5, 0, 900, LIST)
scene("page-settings", 0.5, 0, 760, LIST)
scene("page-hall", 0.36, 0, 900, LIST)
scene("page-friends", 0.52, 0, 900, LIST)
scene("page-coop", 0.42, 0, 900, LIST)
scene("page-armory", 0.52, 2)
scene("page-endless", 0.54, 0, 1100, [(0, 160), (240, 60), (460, 0), (980, 10), (1180, 120), (1340, 225), (H, 250)])
crypt("crypt", (255, 150, 70))
crypt("ossuary", (255, 170, 80))
crypt("flooded", (120, 230, 160))
ids = headliners()
print(len(ids), "headliners;", sorted((f, os.path.getsize(d + f)) for d in (OUT, BOSS) for f in os.listdir(d) if not f.startswith(("home-", "pull-"))))
