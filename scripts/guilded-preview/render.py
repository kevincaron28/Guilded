"""Guilded preview stills, step 2: draws the JSON of dump.mjs (the real addon's frames, Guilded's own art, texts) with
Pillow. A layout preview for review, not a game capture: the font is a stand-in set to the game font's widths, and the
game's own icons are lettered tiles.
Usage: python3 scripts/guilded-preview/render.py <in-dir> <out-dir> [--crop-window] [name ...]
"""
import hashlib
import json
import random
import re
import sys
from multiprocessing import Pool
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont

S = 2  # drawn at twice the game's size
HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
FACE = REPO / "site" / "fonts" / "Carlito-Regular.ttf"
BOLD = REPO / "site" / "fonts" / "Carlito-Bold.ttf"
WIDTHS = json.loads((HERE / "font-widths.json").read_text(encoding="utf8"))
LAYERS = {"BACKGROUND": 0, "BORDER": 1, "ARTWORK": 2, "OVERLAY": 3, "HIGHLIGHT": 4}
fonts, images = {}, {}


def font(size, bold=False):
    key = (round(size * S * 1.14), bold)
    if key not in fonts:
        fonts[key] = ImageFont.truetype(str(BOLD if bold else FACE), key[0])
    return fonts[key]


def advance(ch, size):
    k = 1.06 if size <= 10 else 0.99 if size <= 12 else 0.96
    return WIDTHS.get(ch, 0.6) * k * size


def media(path):
    """Guilded's own art, by its in-game path; None for the game's."""
    m = re.search(r"AddOns[\\/]+Guilded[A-Za-z]*[\\/]+Media[\\/]+(.*)$", path, re.I)
    if not m:
        return None
    rel = m.group(1).replace("\\", "/")
    if rel not in images:
        base = REPO / "addon" / "Guilded" / "Media" / rel
        found = next((p for p in (base, Path(str(base) + ".tga"), Path(str(base) + ".blp")) if p.is_file()), None)
        images[rel] = Image.open(found).convert("RGBA") if found else None
    return images[rel]


def stand_in(path, size):
    """A tile for a texture of the game (icons, ready-check marks): not its art, a mark that shows where it is."""
    img = Image.new("RGBA", size, (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    w, h = size
    low = path.lower()
    if "readycheck-ready" in low or "checkbox-check" in low:
        d.line([(w * .15, h * .55), (w * .4, h * .8), (w * .85, h * .2)], fill=(70, 220, 90, 255), width=max(2, w // 7))
    elif "readycheck-notready" in low:
        d.line([(w * .2, h * .2), (w * .8, h * .8)], fill=(235, 60, 50, 255), width=max(2, w // 7))
        d.line([(w * .8, h * .2), (w * .2, h * .8)], fill=(235, 60, 50, 255), width=max(2, w // 7))
    elif "readycheck-waiting" in low:
        d.text((w / 2, h / 2), "?", font=ImageFont.truetype(str(BOLD), int(h * .95)), anchor="mm", fill=(255, 205, 60, 255))
    elif "highlight" in low:
        d.rectangle([0, 0, w, h], fill=(255, 220, 90, 40))
    elif "statusbar" in low or "white8x8" in low or "buttons\\white" in low:
        d.rectangle([0, 0, w, h], fill=(255, 255, 255, 255))
    elif "marble" in low:
        d.rectangle([0, 0, w, h], fill=(30, 28, 27, 255))
        rnd = random.Random(4)
        for _ in range(max(1, w * h // 5000)):
            x, y, k = rnd.randrange(w + 1), rnd.randrange(h + 1), rnd.randrange(6, 60)
            d.ellipse([x - k, y - k // 2, x + k, y + k // 2], fill=(34, 32, 30, 255))
    elif "tooltip-background" in low or "dialogbox-background" in low:
        d.rectangle([0, 0, w, h], fill=(14, 14, 20, 235))
    else:
        hue = int(hashlib.md5(path.encode()).hexdigest()[:6], 16)
        base = [(92, 70, 34), (46, 74, 92), (78, 48, 88), (54, 82, 50), (100, 56, 44), (70, 70, 78)][hue % 6]
        d.rectangle([0, 0, w - 1, h - 1], fill=base + (255,), outline=(150, 135, 95, 255))
        name = re.sub(r"^(inv|spell|ability|trade|achievement)_", "", re.split(r"[\\/]", path)[-1], flags=re.I)
        d.text((w / 2, h / 2), (name[:1] or "?").upper(), font=ImageFont.truetype(str(BOLD), max(8, int(h * .62))), anchor="mm", fill=(240, 232, 205, 235))
    return img


def tint(img, color):
    if not color:
        return img
    r, g, b, a = img.split()
    out = []
    for band, k in zip((r, g, b, a), color):
        out.append(band.point(lambda v, k=k: int(v * max(0, min(1, k)))))
    return Image.merge("RGBA", out)


def runs(line, base):
    out, color, pos = [], base, 0
    for m in re.finditer(r"\|c([0-9a-fA-F]{2})([0-9a-fA-F]{6})|\|r|\|T(.*?)\|t|\|H.*?\|h|\|h|\|A.*?\|a|\|\|", line):
        if m.start() > pos:
            out.append((line[pos:m.start()], color, None))
        tok = m.group(0)
        if tok == "|r":
            color = base
        elif tok.startswith("|c"):
            color = tuple(int(m.group(2)[i:i + 2], 16) / 255 for i in (0, 2, 4))
        elif tok.startswith("|T"):
            out.append(("", color, m.group(3)))
        elif tok == "||":
            out.append(("|", color, None))
        pos = m.end()
    if pos < len(line):
        out.append((line[pos:], color, None))
    return out


class Canvas:
    def __init__(self, w, h):
        self.h = h
        self.img = Image.new("RGBA", (w * S, h * S), (38, 34, 30, 255))
        d = ImageDraw.Draw(self.img)
        for y in range(0, h * S, 4):
            t = y / (h * S)
            d.rectangle([0, y, w * S, y + 4], fill=(int(58 + 30 * t), int(48 + 14 * t), int(40 + 4 * t), 255))

    def box(self, r):
        return [round(r[0] * S), round((self.h - r[3]) * S), round(r[2] * S), round((self.h - r[1]) * S)]

    def paste(self, tile, xy, clip, add=False):
        layer_box = [xy[0], xy[1], xy[0] + tile.width, xy[1] + tile.height]
        bound = [0, 0, self.img.width, self.img.height]
        if clip:
            c = self.box(clip)
            bound = [max(bound[0], c[0]), max(bound[1], c[1]), min(bound[2], c[2]), min(bound[3], c[3])]
        x0, y0, x1, y1 = max(layer_box[0], bound[0]), max(layer_box[1], bound[1]), min(layer_box[2], bound[2]), min(layer_box[3], bound[3])
        if x1 <= x0 or y1 <= y0:
            return
        tile = tile.crop((x0 - xy[0], y0 - xy[1], x1 - xy[0], y1 - xy[1]))
        if add:
            under = self.img.crop((x0, y0, x1, y1)).convert("RGB")
            black = Image.new("RGB", tile.size)
            black.paste(tile.convert("RGB"), mask=tile.getchannel("A"))
            self.img.paste(ImageChops.add(under, black), (x0, y0))
        else:
            self.img.alpha_composite(tile, (x0, y0))

    def fill(self, r, color, alpha, clip, outline=None):
        b = self.box(r)
        size = (max(1, b[2] - b[0]), max(1, b[3] - b[1]))
        a = int(255 * max(0, min(1, (color[3] if len(color) > 3 else 1) * alpha)))
        tile = Image.new("RGBA", size, tuple(int(255 * max(0, min(1, v))) for v in color[:3]) + (a,))
        if outline:
            ImageDraw.Draw(tile).rectangle([0, 0, size[0] - 1, size[1] - 1], outline=outline, width=S)
        self.paste(tile, (b[0], b[1]), clip)

    def texture(self, e, alpha, clip):
        r = e["rect"]
        if r[2] - r[0] <= 0 or r[3] - r[1] <= 0:
            return
        alpha *= e.get("alpha", 1)
        v = e.get("vertex")
        if e.get("gradient"):
            direction, a, b = e["gradient"]
            bx = self.box(r)
            w, h = max(1, bx[2] - bx[0]), max(1, bx[3] - bx[1])
            tile = Image.new("RGBA", (w, h))
            px = ImageDraw.Draw(tile)
            n = w if direction == "HORIZONTAL" else h
            for i in range(n):
                t = i / max(1, n - 1)
                c = [a[k] + (b[k] - a[k]) * t for k in range(4)]
                col = tuple(int(255 * max(0, min(1, x))) for x in (c[0], c[1], c[2], c[3] * alpha))
                px.line([(i, 0), (i, h)] if direction == "HORIZONTAL" else [(0, h - 1 - i), (w, h - 1 - i)], fill=col)
            self.paste(tile, (bx[0], bx[1]), clip)
            return
        if e.get("color"):
            c = list(e["color"])
            if v:
                c = [c[i] * v[i] for i in range(4)]
            self.fill(r, c, alpha, clip)
            return
        if not e.get("texture"):
            return
        b = self.box(r)
        size = (max(1, b[2] - b[0]), max(1, b[3] - b[1]))
        art = media(e["texture"])
        if art is not None:
            if e.get("coord"):
                l, rr, t, bb = e["coord"]
                x0, x1, y0, y1 = sorted((l, rr)) + sorted((t, bb))
                art = art.crop((round(x0 * art.width), round(y0 * art.height), max(round(x0 * art.width) + 1, round(x1 * art.width)), max(round(y0 * art.height) + 1, round(y1 * art.height))))
            art = art.resize(size, Image.LANCZOS)
        else:
            art = stand_in(e["texture"], size)
        if e.get("desat"):
            grey = art.convert("LA").convert("RGBA")
            art = grey
        color = list(v) if v else [1, 1, 1, 1]
        color[3] *= alpha
        if color != [1, 1, 1, 1]:
            art = tint(art, color)
        self.paste(art, (b[0], b[1]), clip, e.get("blend") == "ADD")

    def text_line(self, line, x, y, size, color, alpha, clip, big=False):
        """x, y in canvas pixels: the left edge and the middle of the line."""
        f = font(size, big)
        h = round(size * S * 1.6)
        total = 0
        parts = runs(line, tuple(color[:3]))
        for text, _, icon in parts:
            total += size * 1.2 if icon else sum(advance(c, size) for c in text)
        tile = Image.new("RGBA", (int(total * S) + 8, h), (0, 0, 0, 0))
        d = ImageDraw.Draw(tile)
        cx = 2.0
        for text, col, icon in parts:
            if icon:
                bits = icon.split(":")
                side = round(size * S * 1.1)
                art = media(bits[0])
                art = art.resize((side, side)) if art is not None else stand_in(bits[0], (side, side))
                tile.alpha_composite(art, (int(cx), (h - side) // 2))
                cx += size * 1.2 * S
                continue
            rgb = tuple(int(255 * max(0, min(1, c))) for c in col)
            for ch in text:
                adv = advance(ch, size) * S
                gx = cx + (adv - f.getlength(ch)) / 2
                d.text((gx + 1, h / 2 + 1), ch, font=f, anchor="lm", fill=(0, 0, 0, 200))
                d.text((gx, h / 2), ch, font=f, anchor="lm", fill=rgb + (255,))
                cx += adv
        if alpha < 1:
            tile = tint(tile, (1, 1, 1, alpha))
        self.paste(tile, (round(x) - 2, round(y - h / 2)), clip)

    def text(self, e, alpha, clip):
        lines, widths, size = e.get("lines") or [], e.get("widths") or [], e["size"]
        if not any(lines):
            return
        alpha *= e.get("alpha", 1)
        b = self.box(e["rect"])
        step = (size + (e.get("spacing") or 0)) * S
        limit = e.get("limit")
        fixed = e.get("fixedHeight") or 0
        shown = lines
        if fixed > 0 and len(lines) > 1:
            shown = lines[:max(1, int((fixed + 1) // size))]
        if e.get("maxLines"):
            shown = shown[:int(e["maxLines"])]
        cut = len(shown) < len(lines)
        height = len(shown) * step
        v = e.get("justifyV") or "MIDDLE"
        top = b[1] if v == "TOP" else b[3] - height if v == "BOTTOM" else (b[1] + b[3]) / 2 - height / 2
        for i, line in enumerate(shown):
            w = widths[i] if i < len(widths) else 0
            if (e.get("wrap") is False and limit and w > limit) or (cut and i == len(shown) - 1):
                line = clip_line(line, size, limit or w)
                w = min(w, limit or w)
            j = e.get("justifyH") or "CENTER"
            x = b[0] if j == "LEFT" else b[2] - w * S if j == "RIGHT" else (b[0] + b[2]) / 2 - w * S / 2
            self.text_line(line, x, top + step * i + size * S / 2, size, e["color"], alpha, clip, "MORPHEUS" in (e.get("face") or ""))


def clip_line(line, size, limit):
    room, out = limit - 3 * advance(".", size), ""
    total = 0
    i = 0
    while i < len(line):
        m = re.match(r"\|c[0-9a-fA-F]{8}|\|r|\|T.*?\|t|\|H.*?\|h|\|h", line[i:])
        if m:
            out += m.group(0)
            i += m.end()
            continue
        total += advance(line[i], size)
        if total > room:
            break
        out += line[i]
        i += 1
    return out.rstrip() + "..."


def draw(objects, w=1280, h=800):
    cv = Canvas(w, h)
    for f in objects:
        r, clip, alpha = f.get("rect"), f.get("clip"), f.get("alpha", 1)
        if r and r[2] > r[0] and r[3] > r[1] and f.get("name") != "UIParent":
            if f.get("bg"):
                cv.fill(r, f["bg"], alpha, clip)
            if f.get("edge"):
                e = f["edge"]
                cv.fill(r, (0, 0, 0, 0), alpha, clip, tuple(int(255 * v) for v in e[:3]) + (int(255 * e[3] * alpha),))
            if f.get("unskinned"):
                cv.fill(r, (0.45, 0.03, 0.02, 1) if "Button" in f["template"] else (0.03, 0.03, 0.03, 1), alpha, clip, (140, 120, 90, 255))
            if f.get("ftype") == "StatusBar" and f.get("barColor"):
                lo, hi = f.get("minV") or 0, f.get("maxV") or 1
                k = max(0, min(1, ((f.get("value") or 0) - lo) / ((hi - lo) or 1)))
                if k > 0:
                    cv.fill([r[0], r[1], r[0] + (r[2] - r[0]) * k, r[3]], f["barColor"], alpha, clip)
        regions = f.get("regions") or []
        regions.sort(key=lambda e: (LAYERS.get(e.get("layer"), 2), e["kind"] == "text", e.get("sub", 0), e["id"]))
        for e in regions:
            if e["kind"] == "text":
                cv.text(e, alpha, clip)
            else:
                cv.texture(e, alpha, clip)
        if f.get("ftype") == "EditBox" and r and f.get("text"):
            b = cv.box(r)
            size = f.get("size", 14)
            box_clip = r if not clip else [max(r[0], clip[0]), max(r[1], clip[1]), min(r[2], clip[2]), min(r[3], clip[3])]
            if f.get("multi"):
                for i, line in enumerate(f.get("lines") or []):
                    cv.text_line(line, b[0], b[1] + (i + .5) * size * S, size, f["color"], alpha, clip)
            else:
                cv.text_line(f["text"], b[0], (b[1] + b[3]) / 2, size, f["color"], alpha, box_clip)
    return cv


def bounds(objects, cv):
    # Only what is drawn: an invisible anchor or click catcher does not widen the picture.
    def seen(f):
        r, c = f["rect"], f.get("clip")
        return r if not c else [max(r[0], c[0]), max(r[1], c[1]), min(r[2], c[2]), min(r[3], c[3])]
    boxes = [cv.box(seen(f)) for f in objects if f.get("rect") and (f.get("regions") or f.get("backdrop")) and f.get("name") != "UIParent" and seen(f)[2] > seen(f)[0] and seen(f)[3] > seen(f)[1]]
    if not boxes:
        return None
    pad = 12
    return (max(0, min(b[0] for b in boxes) - pad), max(0, min(b[1] for b in boxes) - pad),
            min(cv.img.width, max(b[2] for b in boxes) + pad), min(cv.img.height, max(b[3] for b in boxes) + pad))


def picture(path, out):
    objects = json.loads(path.read_text(encoding="utf8"))
    cv = draw(objects)
    area = bounds(objects, cv)
    (cv.img.crop(area) if area else cv.img).convert("RGB").save(out)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    src, dst, only = Path(args[0]), Path(args[1]), args[2:]
    dst.mkdir(parents=True, exist_ok=True)
    jobs = [(path, dst / f"{path.stem}.png") for path in sorted(src.glob("*.json")) if not only or path.stem in only]
    with Pool() as pool:
        pool.starmap(picture, jobs)


if __name__ == "__main__":
    main()
