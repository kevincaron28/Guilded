"""Slice the ChatGPT 2x2 sheets and the 6x6 item icon grid into Trash Pull's painted files.

usage: python3 -I slice_art.py <incoming dir> <mobile dir>
"""
import sys, os, glob
from collections import deque
from PIL import Image, ImageFilter

src, mobile = sys.argv[1], sys.argv[2]
painted = os.path.join(mobile, "assets/play/painted")
ui = os.path.join(mobile, "assets/play/ui")

BOSS_PAIRS = {
    "1": ("archlich_morvane", "captain_saltbeard"), "2": ("countess_vael", "drowned_warden"),
    "3": ("ember_abbot", "foreman_grisk"), "4": ("forgemaster_kragg", "harvest_reaper"),
    "5": ("hrimgar", "ilsabet"), "6": ("mother_ysolde", "old_bristleback"),
    "7": ("old_grimjaw", "queen_sekhra"), "8": ("stitched_colossus", "the_sand_king"),
}
HEROES = ["warrior", "paladin", "hunter", "rogue", "priest", "shaman", "mage", "warlock", "druid"]
ITEMS = [("weapon", b) for b in ["blade", "warhammer", "longbow", "staff", "axe", "dagger", "scepter", "spear"]] + [
    (s, b) for s, bs in [("head", ["helm", "hood", "circlet", "cap"]), ("shoulders", ["pauldrons", "mantle", "shoulderguards", "epaulets"]),
                         ("chest", ["breastplate", "robe", "jerkin", "hauberk"]), ("hands", ["gauntlets", "gloves", "grips", "handwraps"]),
                         ("legs", ["legplates", "leggings", "trousers", "kilt"]), ("feet", ["sabatons", "boots", "treads", "sandals"]),
                         ("trinket", ["charm", "idol", "talisman", "totem"])] for b in bs]


def quads(im):
    w, h = im.size
    return [im.crop((x, y, x + w // 2, y + h // 2)) for y in (0, h // 2) for x in (0, w // 2)]


def cut_out(im, tol=42):
    """Remove the flat background by flood fill from the border (colour close to the border's median)."""
    im = im.convert("RGBA")
    if im.getchannel("A").getextrema()[0] < 128:
        return im  # already transparent
    w, h = im.size
    px = im.load()
    border = [px[x, y][:3] for x in range(w) for y in (0, h - 1)] + [px[x, y][:3] for y in range(h) for x in (0, w - 1)]
    bg = tuple(sorted(c[i] for c in border)[len(border) // 2] for i in range(3))
    def near(c):
        return sum(abs(c[i] - bg[i]) for i in range(3)) <= tol
    mask = Image.new("L", (w, h), 255)
    m = mask.load()
    q = deque((x, y) for x in range(w) for y in (0, h - 1))
    q.extend((x, y) for y in range(h) for x in (0, w - 1))
    seen = bytearray(w * h)
    while q:
        x, y = q.popleft()
        i = y * w + x
        if seen[i]:
            continue
        seen[i] = 1
        if not near(px[x, y][:3]):
            continue
        m[x, y] = 0
        if x > 0: q.append((x - 1, y))
        if x < w - 1: q.append((x + 1, y))
        if y > 0: q.append((x, y - 1))
        if y < h - 1: q.append((x, y + 1))
    mask = mask.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    im.putalpha(mask)
    return im


def clear_holes(im, tol=22, min_px=600):
    """Clear enclosed background pockets (inside a bowstring or a swoosh) that the border flood fill cannot reach:
    regions close to the background colour and bigger than min_px pixels."""
    w, h = im.size
    px = im.load()
    border = [px[x, y][:3] for x in range(w) for y in (0, h - 1)]
    bg = tuple(sorted(c[i] for c in border)[len(border) // 2] for i in range(3))
    seen = bytearray(w * h)
    alpha = im.getchannel("A")
    a = alpha.load()
    for y0 in range(h):
        for x0 in range(w):
            i0 = y0 * w + x0
            if seen[i0] or a[x0, y0] == 0 or sum(abs(px[x0, y0][i] - bg[i]) for i in range(3)) > tol:
                continue
            comp, st = [], [(x0, y0)]
            seen[i0] = 1
            while st:
                x, y = st.pop(); comp.append((x, y))
                for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if 0 <= nx < w and 0 <= ny < h and not seen[ny * w + nx] and a[nx, ny] and sum(abs(px[nx, ny][i] - bg[i]) for i in range(3)) <= tol:
                        seen[ny * w + nx] = 1; st.append((nx, ny))
            if len(comp) >= min_px:
                for x, y in comp:
                    a[x, y] = 0
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.6))
    im.putalpha(alpha)
    return im


def drop_specks(im, keep=0.03):
    """Clear small islands (bits of the next picture in the grid) smaller than keep x the largest one."""
    a = im.getchannel("A").point(lambda v: 255 if v > 24 else 0)
    small = a.resize((a.width // 4, a.height // 4), Image.NEAREST)
    w, h = small.size
    s = small.load()
    label = [0] * (w * h)
    sizes = [0]
    for y in range(h):
        for x in range(w):
            if s[x, y] and not label[y * w + x]:
                n = len(sizes); sizes.append(0)
                st = [(x, y)]; label[y * w + x] = n
                while st:
                    cx, cy = st.pop(); sizes[n] += 1
                    for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                        if 0 <= nx < w and 0 <= ny < h and s[nx, ny] and not label[ny * w + nx]:
                            label[ny * w + nx] = n; st.append((nx, ny))
    if len(sizes) <= 2:
        return im
    big = max(sizes)
    kill = Image.new("L", (w, h), 0)
    k = kill.load()
    for y in range(h):
        for x in range(w):
            if label[y * w + x] and sizes[label[y * w + x]] < big * keep:
                k[x, y] = 255
    kill = kill.resize(im.size, Image.NEAREST).filter(ImageFilter.MaxFilter(9))
    alpha = im.getchannel("A")
    alpha.paste(0, mask=kill)
    im.putalpha(alpha)
    return im


def fit(im, size):
    """Crop to content, fit in size x size, centred, feet on the bottom edge."""
    box = im.getchannel("A").point(lambda a: 255 if a > 24 else 0).getbbox()
    if box:
        im = im.crop(box)
    k = min(size / im.width, size / im.height)
    im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(im, ((size - im.width) // 2, size - im.height), im)
    return out


def newest(pattern):
    files = sorted(glob.glob(os.path.join(src, pattern)), key=os.path.getmtime)
    return files[-1] if files else None


report = []
for hero in HEROES:
    f = newest(f"tp-hero-{hero}-sheet*.png")
    if not f:
        report.append(f"MISSING hero {hero}"); continue
    q = quads(Image.open(f))
    for name, part in zip(["atk", "t1", "t2", "t3"], q):
        fit(drop_specks(cut_out(part)), 256).save(os.path.join(painted, f"hero-{hero}-{name}.png"), optimize=True)
    report.append(f"hero {hero} <- {os.path.basename(f)}")

# gear looks' attack poses (Gemini, 11 Dec 2026): a 2x2 sheet, TL the base attack (kept as reference), TR/BL/BR = t1/t2/t3 attacking
for hero in HEROES:
    f = newest(f"tp-gearatk-{hero}*.png")
    if not f:
        report.append(f"MISSING gear attack {hero}"); continue
    q = quads(Image.open(f))
    for n, part in zip((1, 2, 3), q[1:]):
        part = part.convert("RGB")
        fit(drop_specks(clear_holes(cut_out(part))), 256).save(os.path.join(painted, f"hero-{hero}-t{n}-atk.png"), optimize=True)
    report.append(f"gear attack {hero} <- {os.path.basename(f)}")

# named campaign foes (Gemini, 12 Dec 2026): a 2x2 sheet per foe, TL idle, TR wind-up, BL the blow, BR fallen
for f in sorted(glob.glob(os.path.join(src, "tp-foe-*.png"))):
    foe = os.path.basename(f)[len("tp-foe-"):-4].split("-v")[0]
    if f != newest(f"tp-foe-{foe}*.png"):
        continue
    q = quads(Image.open(f))
    for suffix, part in zip(("", "-wind", "-atk", "-dead"), q):
        fit(drop_specks(clear_holes(cut_out(part.convert("RGB")))), 256).save(os.path.join(painted, f"boss-{foe}{suffix}.png"), optimize=True)
    report.append(f"foe {foe} <- {os.path.basename(f)}")

# regular monsters (Gemini, 12 Dec 2026): a 2x2 sheet per monster, TL idle, TR mid-step, BL attacking, BR hurt
for f in sorted(glob.glob(os.path.join(src, "tp-mon-*.png"))):
    mon = os.path.basename(f)[len("tp-mon-"):-4].split("-v")[0]
    if f != newest(f"tp-mon-{mon}*.png"):
        continue
    q = quads(Image.open(f))
    for suffix, part in zip(("", "-walk", "-atk", "-hurt"), q):
        fit(drop_specks(clear_holes(cut_out(part.convert("RGB")))), 256).save(os.path.join(painted, f"m-{mon}{suffix}.png"), optimize=True)
    report.append(f"monster {mon} <- {os.path.basename(f)}")
# campaign bosses' fallen frame (Gemini, 12 Dec 2026): one picture each, the boss lying defeated
for f in sorted(glob.glob(os.path.join(src, "tp-dead-*.png"))):
    boss = os.path.basename(f)[len("tp-dead-"):-4].split("-v")[0]
    if f != newest(f"tp-dead-{boss}*.png"):
        continue
    fit(drop_specks(clear_holes(cut_out(Image.open(f).convert("RGB")))), 256).save(os.path.join(painted, f"boss-{boss}-dead.png"), optimize=True)
    report.append(f"dead {boss} <- {os.path.basename(f)}")
for n, (a, b) in BOSS_PAIRS.items():
    f = newest(f"tp-boss-pair{n}b*.png") or newest(f"tp-boss-pair{n}*.png")
    if not f:
        report.append(f"MISSING pair {n}"); continue
    q = quads(Image.open(f))
    for boss, (wind, atk) in ((a, (q[0], q[1])), (b, (q[2], q[3]))):
        fit(drop_specks(cut_out(wind)), 256).save(os.path.join(painted, f"boss-{boss}-wind.png"), optimize=True)
        fit(drop_specks(cut_out(atk)), 256).save(os.path.join(painted, f"boss-{boss}-atk.png"), optimize=True)
    report.append(f"bosses {a}, {b} <- {os.path.basename(f)}")

# chromara and obsidra are raid bosses too: reuse their raid wind-up and blow
for boss in ("chromara", "obsidra"):
    for pose in ("wind", "atk"):
        r = Image.open(os.path.join(painted, f"raid-{boss}-{pose}.png")).convert("RGBA")
        fit(r, 256).save(os.path.join(painted, f"boss-{boss}-{pose}.png"), optimize=True)

f = newest("tp-item-icons-6x6*.png")
if f:
    im = Image.open(f).convert("RGB")
    cw, ch = im.width / 6, im.height / 6
    inset = 0.04
    for i, (slot, base) in enumerate(ITEMS):
        x, y = (i % 6) * cw, (i // 6) * ch
        cell = im.crop((round(x + cw * inset), round(y + ch * inset), round(x + cw * (1 - inset)), round(y + ch * (1 - inset))))
        cell.resize((192, 192), Image.LANCZOS).save(os.path.join(ui, f"item-{slot}-{base}.webp"), quality=82, method=6)
    report.append(f"36 item icons <- {os.path.basename(f)}")
else:
    report.append("MISSING item icons")
print("\n".join(report))
