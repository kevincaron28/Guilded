"""GoldCandle preview stills, step 2: draws the JSON that dump.mjs wrote (the real addon's frames, anchors, colours and
texts) to a PNG with Pillow. A layout preview, not a game capture: fonts are stand-ins and item icons are lettered tiles.
Usage: python3 scripts/goldcandle-preview/render.py <in.json> <out.png> [--crop x0,y0,x1,y1] [--backdrop screenshot.png]
--backdrop draws over a real screenshot, stretched to the scene's screen, to see how something sits in a game window.
"""
import json
import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

SCALE = 2
HERE = Path(__file__).resolve().parent
LOGO = HERE.parent.parent / "addon" / "GoldCandle" / "Media" / "Logo.tga"
FONT_FILE = "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"
FONT_BOLD = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
FONTS = {  # WoW font object -> (size, colour, bold)
    "GameFontNormalLarge": (16, (1, 0.82, 0), True),
    "GameFontNormal": (12, (1, 0.82, 0), False),
    "GameFontNormalSmall": (10, (1, 0.82, 0), False),
    "GameFontHighlight": (12, (1, 1, 1), False),
    "GameFontHighlightSmall": (10, (1, 1, 1), False),
    "GameFontDisable": (12, (0.5, 0.5, 0.5), False),
    "GameFontDisableSmall": (10, (0.5, 0.5, 0.5), False),
}
LAYERS = {"BACKGROUND": 0, "BORDER": 1, "ARTWORK": 2, "OVERLAY": 3}
_font_cache = {}


def font(name):
    size, _, bold = FONTS.get(name or "GameFontNormal", FONTS["GameFontNormal"])
    key = (size, bold)
    if key not in _font_cache:
        _font_cache[key] = ImageFont.truetype(FONT_BOLD if bold else FONT_FILE, size * SCALE)
    return _font_cache[key]


def segments(text, base):
    """Splits WoW text into (string, rgb) runs on |cffRRGGBB ... |r."""
    out, colour, pos = [], base, 0
    for m in re.finditer(r"\|c([0-9a-fA-F]{2})([0-9a-fA-F]{6})|\|r", text):
        if m.start() > pos:
            out.append((text[pos:m.start()], colour))
        if m.group(0) == "|r":
            colour = base
        else:
            h = m.group(2)
            colour = tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
        pos = m.end()
    if pos < len(text):
        out.append((text[pos:], colour))
    return [(s.replace("||", "|"), c) for s, c in out]


def text_width(text, name):
    f = font(name)
    return sum(f.getlength(s) for s, _ in segments(text, (1, 1, 1))) / SCALE


def item_names():
    names = {}
    world = (HERE / "scenes" / "world.lua").read_text()
    tests = (HERE.parent.parent / "tests" / "lua" / "goldcandle.test.ts").read_text()
    for src in (tests, world):
        for m in re.finditer(r'\[(\d+)\]\s*=\s*\{\s*"([^"]+)"', src):
            names[134000 + int(m.group(1))] = m.group(2)
    return names


class Layout:
    def __init__(self, objects):
        self.by_id = {o["id"]: o for o in objects}
        self.cache = {}
        self.children = {}
        for o in objects:
            self.children.setdefault(o.get("parent"), []).append(o)

    def anchor_pos(self, rect, point):
        l, t, r, b = rect
        x = l if "LEFT" in point else r if "RIGHT" in point else (l + r) / 2
        y = t if "TOP" in point else b if "BOTTOM" in point else (t + b) / 2
        return x, y

    def rect(self, o):
        oid = o["id"]
        if oid in self.cache:
            return self.cache[oid]
        self.cache[oid] = None  # cycles resolve to nothing
        if o.get("parent") is None:
            r = (0, 0, o.get("width") or 1700, o.get("height") or 900)
            self.cache[oid] = r
            return r
        left = right = cx = top = bottom = cy = None
        for p in o.get("points") or []:
            rel = self.by_id.get(p.get("rel")) or self.by_id.get(o.get("parent"))
            rr = self.rect(rel) if rel else None
            if rr is None:
                continue
            px, py = self.anchor_pos(rr, p.get("relPoint") or p["point"])
            px, py = px + (p.get("x") or 0), py - (p.get("y") or 0)
            pt = p["point"]
            if "LEFT" in pt:
                left = px
            elif "RIGHT" in pt:
                right = px
            else:
                cx = px
            if "TOP" in pt:
                top = py
            elif "BOTTOM" in pt:
                bottom = py
            else:
                cy = py
        w = o.get("width")
        h = o.get("height")
        if o["kind"] == "text":
            fsize = FONTS.get(o.get("font") or "GameFontNormal", FONTS["GameFontNormal"])[0]
            if not w and not (left is not None and right is not None):
                w = text_width(o.get("text") or "", o.get("font")) + 2
            if not h and not (top is not None and bottom is not None):
                h = fsize + 2
        w = w or 0
        h = h or 0
        if left is not None and right is not None:
            pass
        elif left is not None:
            right = left + w
        elif right is not None:
            left = right - w
        elif cx is not None:
            left, right = cx - w / 2, cx + w / 2
        else:
            return None
        if top is not None and bottom is not None:
            pass
        elif top is not None:
            bottom = top + h
        elif bottom is not None:
            top = bottom - h
        elif cy is not None:
            top, bottom = cy - h / 2, cy + h / 2
        else:
            return None
        r = (left, top, right, bottom)
        self.cache[oid] = r
        return r


def rgba(c, alpha=1.0):
    a = (c[3] if len(c) > 3 else 1) * alpha
    return tuple(int(max(0, min(1, v)) * 255) for v in c[:3]) + (int(max(0, min(1, a)) * 255),)


def main():
    src, dst = sys.argv[1], sys.argv[2]
    crop = None
    if "--crop" in sys.argv:
        crop = [int(v) for v in sys.argv[sys.argv.index("--crop") + 1].split(",")]
    objects = json.loads(Path(src).read_text())
    lay = Layout(objects)
    root = next(o for o in objects if o.get("parent") is None)
    W, H = root.get("width") or 1700, root.get("height") or 900
    img = Image.new("RGBA", (W * SCALE, H * SCALE), (24, 22, 30, 255))
    # A dim game-world backdrop.
    bgd = ImageDraw.Draw(img)
    for i in range(0, H * SCALE, 4):
        shade = int(30 + 18 * (i / (H * SCALE)))
        bgd.rectangle([0, i, W * SCALE, i + 4], fill=(shade, shade - 6, shade + 4, 255))
    if "--backdrop" in sys.argv:
        shot = Image.open(sys.argv[sys.argv.index("--backdrop") + 1]).convert("RGBA")
        img.paste(shot.resize(img.size, Image.LANCZOS), (0, 0))
    names = item_names()
    logo = Image.open(LOGO).convert("RGBA") if LOGO.exists() else None

    def S(r):
        return [int(round(v * SCALE)) for v in r]

    def draw_region(o, alpha_chain):
        r = lay.rect(o)
        if not r or r[2] - r[0] <= 0 or r[3] - r[1] <= 0:
            return
        alpha = alpha_chain * (o.get("alpha") if o.get("alpha") is not None else 1)
        layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        if o["kind"] == "texture":
            if o.get("color"):
                d.rectangle(S(r), fill=rgba(o["color"], alpha))
            elif o.get("texture"):
                tex = o["texture"]
                box = S(r)
                size = (max(1, box[2] - box[0]), max(1, box[3] - box[1]))
                if "Logo" in tex and logo:
                    layer.paste(logo.resize(size), box[:2])
                elif "WHITE8x8" in tex:
                    d.rectangle(box, fill=rgba((0.83, 0.69, 0.22), alpha))
                else:
                    try:
                        num = int(float(tex))
                    except ValueError:
                        num = None
                    label = (names.get(num) or "?")[0]
                    hue = (num or 7) % 6
                    palette = [(0.35, 0.28, 0.12), (0.18, 0.30, 0.38), (0.30, 0.18, 0.35), (0.22, 0.34, 0.20), (0.40, 0.22, 0.18), (0.28, 0.28, 0.30)]
                    d.rectangle(box, fill=rgba(palette[hue], alpha), outline=rgba((0.6, 0.55, 0.4), alpha))
                    f = ImageFont.truetype(FONT_BOLD, int(size[1] * 0.6))
                    d.text(((box[0] + box[2]) / 2, (box[1] + box[3]) / 2), label, font=f, anchor="mm", fill=rgba((1, 1, 1), alpha))
        elif o["kind"] == "text" and o.get("text"):
            base = FONTS.get(o.get("font") or "GameFontNormal", FONTS["GameFontNormal"])[1]
            if o.get("textColor"):
                base = tuple(o["textColor"])
            f = font(o.get("font"))
            if "\n" in o["text"]:  # one line under the other, from the top; a colour left open carries over
                y, open_colour = r[1] * SCALE, None
                for line in o["text"].split("\n"):
                    x = r[0] * SCALE
                    right = r[2] * SCALE + 1
                    for s, c in segments((open_colour or "") + line, base):
                        for word in re.findall(r"\S+\s*|\s+", s) if o.get("wrap") is not False else [s]:  # the game wraps unless told not to
                            if o.get("wrap") is not False and x > r[0] * SCALE and x + f.getlength(word.rstrip()) > right:
                                x, y = r[0] * SCALE, y + f.size * 1.25
                            d.text((x, y), word, font=f, fill=rgba(c, alpha))
                            x += f.getlength(word)
                    codes = [line[i:i + 10] for i in range(len(line)) if line.startswith("|c", i)]
                    open_colour = None if line.rfind("|r") > line.rfind("|c") else (codes[-1] if codes else open_colour)
                    y += f.size * 1.25
                img.alpha_composite(layer)
                return
            segs = segments(o["text"], base)
            width = (r[2] - r[0]) * SCALE
            full = sum(f.getlength(s) for s, _ in segs)
            if o.get("wrap") and full > width + 1:
                # Simple word wrap over plain text, in the first colour.
                words, lines, cur = "".join(s for s, _ in segs).split(" "), [], ""
                for wd in words:
                    t = (cur + " " + wd).strip()
                    if f.getlength(t) > width and cur:
                        lines.append(cur)
                        cur = wd
                    else:
                        cur = t
                lines.append(cur)
                y = r[1] * SCALE
                for ln in lines:
                    d.text((r[0] * SCALE, y), ln, font=f, fill=rgba(segs[0][1] if segs else base, alpha))
                    y += f.size * 1.15
            else:
                if full > width + 1:  # truncated with "..."
                    keep, total = [], 0
                    ell = f.getlength("...")
                    for s, c in segs:
                        room = width - ell - total
                        if f.getlength(s) <= room:
                            keep.append((s, c))
                            total += f.getlength(s)
                        else:
                            while s and f.getlength(s) > room:
                                s = s[:-1]
                            keep.append((s + "...", c))
                            break
                    segs = keep
                    full = sum(f.getlength(s) for s, _ in segs)
                j = o.get("justifyH") or "CENTER"
                x = r[0] * SCALE if j == "LEFT" else (r[2] * SCALE - full if j == "RIGHT" else (r[0] + r[2]) / 2 * SCALE - full / 2)
                y = (r[1] + r[3]) / 2 * SCALE
                for s, c in segs:
                    d.text((x, y), s, font=f, anchor="lm", fill=rgba(c, alpha))
                    x += f.getlength(s)
        img.alpha_composite(layer)

    def draw_frame(o, alpha_chain):
        if not o.get("shown", True):
            return
        alpha = alpha_chain * (o.get("alpha") if o.get("alpha") is not None else 1)
        r = lay.rect(o)
        if r and o.get("parent") is not None:
            d = ImageDraw.Draw(img)
            box = S(r)
            if box[2] > box[0] and box[3] > box[1]:
                if o.get("backdrop") and o.get("bg"):
                    d.rectangle(box, fill=rgba(o["bg"], alpha))
                if o.get("backdrop") and o.get("edge"):
                    d.rectangle(box, outline=rgba(o["edge"], alpha), width=SCALE)
                if o.get("template") == "UIPanelCloseButton":
                    c = (box[0] + 6, box[1] + 6, box[0] + 6 + 18 * SCALE // 2 * 2 - 12, box[1] + 6 + 18 * SCALE // 2 * 2 - 12)
                    d.rectangle([box[0] + 8, box[1] + 8, box[0] + 40, box[1] + 40], fill=(120, 20, 15, 255), outline=(200, 160, 60, 255), width=2)
                    d.line([box[0] + 16, box[1] + 16, box[0] + 32, box[1] + 32], fill=(255, 220, 120, 255), width=4)
                    d.line([box[0] + 32, box[1] + 16, box[0] + 16, box[1] + 32], fill=(255, 220, 120, 255), width=4)
                    _ = c
                if o.get("template") == "InputBoxTemplate":
                    d.rectangle(box, fill=(10, 10, 12, 255), outline=(110, 100, 80, 255), width=SCALE)
                    if o.get("text"):
                        f = font("GameFontHighlightSmall")
                        d.text((box[0] + 6 * SCALE, (box[1] + box[3]) / 2), o["text"], font=f, anchor="lm", fill=(255, 255, 255, 255))
                if o.get("ftype") == "StatusBar" and o.get("barColor") is not None and o.get("value") is not None:
                    frac = max(0, min(1, o["value"] / (o.get("maxV") or 1)))
                    d.rectangle([box[0], box[1], box[0] + (box[2] - box[0]) * frac, box[3]], fill=rgba(o["barColor"], alpha))
        kids = lay.children.get(o["id"], [])
        regions = [k for k in kids if k["kind"] != "frame" and k.get("shown", True) and k.get("layer") != "HIGHLIGHT"]
        regions.sort(key=lambda k: (LAYERS.get(k.get("layer"), 2), k["id"]))
        for k in regions:
            draw_region(k, alpha)
        for k in kids:
            if k["kind"] == "frame":
                draw_frame(k, alpha)

    draw_frame(root, 1)
    out = img.convert("RGB")
    if crop:
        out = out.crop([v * SCALE for v in crop])
    out.save(dst)
    print(f"Wrote {dst}")


if __name__ == "__main__":
    main()
