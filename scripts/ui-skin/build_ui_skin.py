#!/usr/bin/env python3
"""Guilded window skin (9.6.10): draws every frame, button and divider texture of the addon's own look.

All art is drawn here from shapes (signed distance fields, a bevel and a light), so it is original and can be rebuilt
the same way at any time. Colours follow the Guilded crest: gold metal, deep navy, blue gems.

    python3 scripts/ui-skin/build_ui_skin.py [--preview DIR]

Writes 32-bit TGA files (power-of-two sizes, alpha kept) into addon/Guilded/Media/UI/.
"""
import os, sys
import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "addon", "Guilded", "Media", "UI")
SS = 4  # supersampling
LIGHT = np.array([-0.45, -0.65, 0.62]); LIGHT = LIGHT / np.linalg.norm(LIGHT)
rng = np.random.default_rng(1096)

# ---------------------------------------------------------------- helpers

def grid(w, h):
    y, x = np.mgrid[0:h * SS, 0:w * SS].astype(np.float32)
    return (x + 0.5) / SS, (y + 0.5) / SS

def sd_box(x, y, cx, cy, hw, hh, r=0.0):
    qx = np.abs(x - cx) - (hw - r); qy = np.abs(y - cy) - (hh - r)
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r

def sd_circle(x, y, cx, cy, r):
    return np.hypot(x - cx, y - cy) - r

def sd_diamond(x, y, cx, cy, rx, ry):
    return (np.abs(x - cx) / rx + np.abs(y - cy) / ry - 1.0) * min(rx, ry) / 1.4142

def band(d_outer, thickness):
    """A ring: inside the outer shape and not deeper than thickness."""
    return np.maximum(d_outer, -d_outer - thickness)

def smooth(e0, e1, v):
    t = np.clip((v - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)

def cover(d):
    return np.clip(0.5 - d * SS / 2.0, 0, 1)  # d in display px, ~1px AA at supersampled scale

def normals(height):
    gy, gx = np.gradient(height)
    n = np.dstack([-gx * SS, -gy * SS, np.ones_like(height)])
    return n / np.linalg.norm(n, axis=2, keepdims=True)

def lit(height, spec_power=28, spec=0.75):
    n = normals(height)
    lam = np.clip((n * LIGHT).sum(2), 0, 1)
    half = LIGHT + np.array([0, 0, 1.0]); half = half / np.linalg.norm(half)
    sp = np.clip((n * half).sum(2), 0, 1) ** spec_power * spec
    return lam, sp

def ramp(stops, t):
    t = np.clip(t, 0, 1); out = np.zeros(t.shape + (3,), np.float32)
    pos = [s[0] for s in stops]; cols = [np.array(s[1], np.float32) for s in stops]
    for c in range(3):
        out[..., c] = np.interp(t, pos, [col[c] for col in cols])
    return out

GOLD = [(0.0, (38, 20, 6)), (0.35, (122, 74, 22)), (0.6, (196, 142, 52)), (0.82, (240, 196, 98)), (1.0, (255, 244, 196))]
STEEL = [(0.0, (8, 10, 18)), (0.5, (34, 42, 66)), (1.0, (92, 108, 148))]
GEM = [(0.0, (4, 10, 40)), (0.45, (18, 52, 150)), (0.8, (60, 130, 240)), (1.0, (200, 230, 255))]

def fine_noise(shape, scale=1.0):
    return rng.standard_normal(shape).astype(np.float32) * scale

def metal(d, bevel, palette=GOLD, brushed=0.04, spec=0.8):
    """RGB and alpha of a bevelled metal shape given its signed distance (negative inside)."""
    h = smooth(0, bevel, -d) * bevel
    lam, sp = lit(h, spec=spec)
    t = 0.18 + 0.72 * lam + fine_noise(d.shape, brushed)
    rgb = ramp(palette, t) + sp[..., None] * 255
    return np.clip(rgb, 0, 255), cover(d)

def gem(x, y, cx, cy, r, palette=GEM):
    d = sd_circle(x, y, cx, cy, r)
    dome = np.sqrt(np.clip(1 - ((x - cx) ** 2 + (y - cy) ** 2) / (r * r), 0, 1)) * r
    lam, sp = lit(dome, spec_power=40, spec=1.0)
    facet = 0.5 + 0.5 * np.cos(np.arctan2(y - cy, x - cx) * 6) * 0.15
    rgb = ramp(palette, 0.15 + 0.75 * lam * facet + 0.1) + sp[..., None] * 255
    # a dark rim reads as the setting's shadow
    rim = smooth(-r * 0.35, 0, d)
    rgb = rgb * (1 - 0.55 * rim[..., None])
    return np.clip(rgb, 0, 255), cover(d)

def gem_diamond(x, y, cx, cy, rx, ry):
    d = sd_diamond(x, y, cx, cy, rx, ry)
    h = smooth(0, min(rx, ry) * 0.9, -d) * min(rx, ry)
    lam, sp = lit(h, spec_power=36, spec=1.0)
    rgb = ramp(GEM, 0.2 + 0.8 * lam) + sp[..., None] * 255
    return np.clip(rgb, 0, 255), cover(d)

class Canvas:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.rgb = np.zeros((h * SS, w * SS, 3), np.float32)
        self.a = np.zeros((h * SS, w * SS), np.float32)
        self.x, self.y = grid(w, h)

    def over(self, rgb, a, opacity=1.0):
        a = a * opacity
        out_a = a + self.a * (1 - a)
        safe = np.maximum(out_a, 1e-6)
        self.rgb = (rgb * a[..., None] + self.rgb * self.a[..., None] * (1 - a[..., None])) / safe[..., None]
        self.a = out_a

    def shadow(self, d, blur=3.0, opacity=0.7):
        a = np.clip(1 - smooth(-blur, blur, d), 0, 1) * opacity
        self.over(np.zeros_like(self.rgb), a)

    def fill(self, color, a):
        self.over(np.broadcast_to(np.array(color, np.float32), self.rgb.shape).copy(), a)

    def image(self):
        rgba = np.dstack([self.rgb, self.a * 255]).clip(0, 255).astype(np.uint8)
        im = Image.fromarray(rgba, "RGBA")
        # downsample premultiplied to keep edges clean
        pre = np.dstack([self.rgb * self.a[..., None], self.a * 255]).clip(0, 255).astype(np.uint8)
        small = Image.fromarray(pre, "RGBA").resize((self.w, self.h), Image.BOX)
        s = np.asarray(small).astype(np.float32)
        alpha = s[..., 3:4] / 255.0
        rgb = np.where(alpha > 0, s[..., :3] / np.maximum(alpha, 1e-6), 0)
        return Image.fromarray(np.dstack([rgb, s[..., 3:4]]).clip(0, 255).astype(np.uint8), "RGBA")

def periodic_noise(n, octaves=((4, 1.0), (8, 0.5), (16, 0.25), (32, 0.12), (64, 0.06))):
    """Tileable fractal noise from random spectra (FFT is periodic by nature)."""
    out = np.zeros((n, n), np.float32)
    for freq, amp in octaves:
        spec = np.zeros((n, n), np.complex64)
        k = freq
        coarse = rng.standard_normal((k * 2, k * 2)) + 1j * rng.standard_normal((k * 2, k * 2))
        spec[:k, :k] = coarse[:k, :k]; spec[-k:, :k] = coarse[k:, :k]
        spec[:k, -k:] = coarse[:k, k:]; spec[-k:, -k:] = coarse[k:, k:]
        layer = np.real(np.fft.ifft2(spec)); layer = (layer - layer.mean()) / (layer.std() + 1e-6)
        out += layer * amp
    return out / sum(a for _, a in octaves)

def save(im, name, preview=None):
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, name + ".tga")
    im.save(path)  # PIL writes uncompressed 32-bit TGA, origin bottom-left, which WoW reads
    if preview:
        im.save(os.path.join(preview, name + ".png"))
    print(f"{name}.tga {im.size[0]}x{im.size[1]}")

# ---------------------------------------------------------------- frames (9-slice: 256x256, corners and edges 64px)

def frame(kind):
    S = 256
    c = Canvas(S, S)
    x, y = c.x, c.y
    big = kind == "window"
    o = 6 if big else 5                     # outer inset
    t = 10 if big else 8                    # band thickness
    r = 8 if big else 6
    outer = sd_box(x, y, S / 2, S / 2, S / 2 - o, S / 2 - o, r)
    c.shadow(band(outer, t + 4), blur=3, opacity=0.8)
    c.fill((10, 6, 2), cover(band(outer + 1.2, t + 2.4)) * 0.95)
    # main band: two raised rails with a darker channel
    rail = band(outer, t)
    rgb, a = metal(rail, t * 0.5, brushed=0.05)
    c.over(rgb, a)
    if big:
        # a fine dark channel along the middle of the rail (Kevin, 12 Dec: the first, wide frame was too big)
        groove = band(outer + t * 0.42, t * 0.14)
        g_rgb, g_a = metal(groove, 0.8, palette=[(0, (20, 12, 4)), (1, (110, 70, 22))])
        c.over(g_rgb, g_a, 0.7)
    # corner ornaments (kept inside the 64px corner slice, so the edges stay plain and stretch cleanly)
    for sx, sy in ((1, 1), (-1, 1), (1, -1), (-1, -1)):
        bx = o + t / 2 if sx > 0 else S - o - t / 2
        by = o + t / 2 if sy > 0 else S - o - t / 2
        if big:
            # a small diamond plate with a blue gem on each corner, kept close to the band
            cx, cy = bx + sx * 3, by + sy * 3
            plate = np.minimum(sd_diamond(x, y, cx, cy, 17, 17), sd_circle(x, y, cx, cy, 12))
            c.shadow(plate, blur=3, opacity=0.85)
            rgb, a = metal(plate, 5, brushed=0.05)
            c.over(rgb, a)
            rgb, a = gem(x, y, cx, cy, 7.5)
            c.over(rgb, a)
        else:
            cx, cy = bx + sx * 2, by + sy * 2
            stud = sd_circle(x, y, cx, cy, 9)
            c.shadow(stud, blur=2, opacity=0.8)
            rgb, a = metal(stud, 4)
            c.over(rgb, a)
            rgb, a = gem(x, y, cx, cy, 5.2)
            c.over(rgb, a)
    return c.image()

# ---------------------------------------------------------------- backgrounds

def background():
    S = 512
    n = periodic_noise(S)
    fine = periodic_noise(S, ((48, 1.0), (96, 0.6), (192, 0.4)))
    base = np.array([13, 17, 29], np.float32)
    tint = np.array([22, 30, 52], np.float32)
    v = 0.5 + 0.5 * np.tanh(n * 1.2)
    rgb = base[None, None] * (1 - v[..., None]) + tint[None, None] * v[..., None]
    rgb += fine[..., None] * 3.0
    # faint diagonal weave, like worn cloth under the stone
    yy, xx = np.mgrid[0:S, 0:S]
    weave = (np.sin((xx + yy) * np.pi / 6) * np.sin((xx - yy) * np.pi / 6)) * 1.6
    rgb += weave[..., None]
    rgb = np.clip(rgb, 0, 255)
    return Image.fromarray(rgb.astype(np.uint8), "RGB")  # opaque: 24-bit keeps the file smaller

def vignette():
    S = 128
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    dx = (xx - S / 2 + 0.5) / (S / 2); dy = (yy - S / 2 + 0.5) / (S / 2)
    d = np.sqrt((dx * 0.9) ** 2 + (dy * 1.0) ** 2)
    a = smooth(0.55, 1.45, d) * 200
    top = smooth(0.25, 0.0, (yy / S)) * 70  # a little light from the top
    rgb = np.zeros((S, S, 3)); alpha = np.clip(a, 0, 255)
    return Image.fromarray(np.dstack([rgb, alpha]).astype(np.uint8), "RGBA")

def sidebar():
    W, H = 128, 256
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    n = periodic_noise(256)[:H, :W]
    base = np.array([7, 9, 16], np.float32)
    rgb = base + n[..., None] * 2.5 + (1 - yy / H)[..., None] * np.array([6, 8, 16])
    edge = smooth(W - 14, W, xx)  # inner shadow toward the page
    rgb = rgb * (1 - 0.45 * edge[..., None])
    alpha = np.full((H, W), 236, np.float32)
    return Image.fromarray(np.dstack([np.clip(rgb, 0, 255), alpha]).astype(np.uint8), "RGBA")

# ---------------------------------------------------------------- dividers

def divider_h():
    W, H = 512, 32
    c = Canvas(W, H); x, y = c.x, c.y
    fade = smooth(0, 150, x) * smooth(W, W - 150, x)
    line = sd_box(x, y, W / 2, H / 2, W / 2 - 4, 1.1, 1)
    rgb, a = metal(line, 1.0, spec=0.4)
    c.over(rgb, a * fade)
    for side in (-1, 1):
        d = sd_diamond(x, y, W / 2 + side * 20, H / 2, 6, 3)
        rgb, a = metal(d, 2.0); c.over(rgb, a)
    dia = sd_diamond(x, y, W / 2, H / 2, 13, 9)
    c.shadow(dia, blur=2.5, opacity=0.8)
    rgb, a = metal(dia, 4); c.over(rgb, a)
    rgb, a = gem_diamond(x, y, W / 2, H / 2, 7, 4.8); c.over(rgb, a)
    return c.image()

def divider_v():
    W, H = 16, 256
    c = Canvas(W, H); x, y = c.x, c.y
    fade = smooth(0, 60, y) * smooth(H, H - 60, y)
    line = sd_box(x, y, W / 2, H / 2, 1.0, H / 2 - 2, 1)
    rgb, a = metal(line, 0.8, spec=0.4)
    c.over(rgb, a * fade * 0.85)
    return c.image()

# ---------------------------------------------------------------- title plate (behind "Guilded" at the top of the sidebar)

def title_plate():
    """The window's name plate (12 Dec, Kevin: the pointed ribbon did not look polished): no ribbon, a soft navy glow behind
    the emblem and name, and a fine gold rule underneath that fades at both ends with a small gem in the middle."""
    W, H = 256, 64
    c = Canvas(W, H); x, y = c.x, c.y
    glow = np.exp(-(((x - 70) / 120) ** 2) - (((y - 30) / 22) ** 2))
    c.fill((22, 34, 70), glow * 0.75)
    fade = smooth(0, 70, x) * smooth(W, W - 70, x)
    line = sd_box(x, y, W / 2, H - 9, W / 2, 0.7)
    rgb, a = metal(line, 0.8, spec=0.5)
    c.over(rgb, a * fade)
    hl = sd_box(x, y, W / 2, H - 7.4, W / 2, 0.4)
    c.fill((0, 0, 0), cover(hl) * fade * 0.6)
    rgb, a = gem_diamond(x, y, W / 2, H - 9, 4, 5)
    c.over(rgb, a)
    return c.image()

# ---------------------------------------------------------------- buttons (256x128: normal, pushed, disabled, highlight rows of 32px)

def button_row(state):
    W, H = 256, 32
    c = Canvas(W, H); x, y = c.x, c.y
    off = 1 if state == "pushed" else 0
    body = sd_box(x, y, W / 2, H / 2 + off, W / 2 - 2, H / 2 - 3, 6)
    if state == "highlight":
        glow = np.clip(1 - smooth(-10, 2, body) , 0, 1)
        inner = smooth(-2, -9, body)
        a = np.clip((1 - inner) * glow, 0, 1) * cover(body) * 0.85
        c.over(ramp([(0, (120, 80, 20)), (1, (255, 210, 120))], 1 - inner), a)
        top = cover(sd_box(x, y, W / 2, 8, W / 2 - 10, 3, 3)) * 0.25
        c.over(np.full_like(c.rgb, 255), top)
        return c.image()
    c.shadow(body - 1, blur=2, opacity=0.8)
    t = (y - 3) / (H - 6)
    if state == "disabled":
        fill = ramp([(0, (52, 52, 56)), (1, (22, 22, 26))], t)
        rim = [(0, (30, 30, 30)), (0.6, (100, 96, 88)), (1, (160, 156, 148))]
    elif state == "pushed":
        fill = ramp([(0, (10, 14, 26)), (1, (30, 40, 66))], t)
        rim = [(0, (30, 18, 6)), (0.6, (150, 104, 36)), (1, (220, 176, 92))]
    else:
        fill = ramp([(0, (46, 60, 98)), (0.45, (26, 34, 60)), (1, (12, 16, 30))], t)
        rim = GOLD
    c.over(fill, cover(body))
    if state == "normal":
        sheen = cover(sd_box(x, y, W / 2, 9, W / 2 - 8, 4, 4)) * 0.10
        c.over(np.full_like(c.rgb, 255), sheen)
    rgb, a = metal(band(body, 2.4), 1.2, palette=rim, spec=0.6 if state != "disabled" else 0.2)
    c.over(rgb, a)
    return c.image()

def button_atlas():
    sheet = Image.new("RGBA", (256, 128))
    for i, s in enumerate(("normal", "pushed", "disabled", "highlight")):
        sheet.paste(button_row(s), (0, i * 32))
    return sheet

# ---------------------------------------------------------------- navigation (256x128: side active, side hover, tab active, tab hover)

def nav_atlas():
    sheet = Image.new("RGBA", (256, 128))
    W, H = 256, 32
    for row, (kind, strong) in enumerate((("side", 1.0), ("side", 0.45), ("tab", 1.0), ("tab", 0.45))):
        c = Canvas(W, H); x, y = c.x, c.y
        if kind == "side":
            wash = smooth(W * 0.95, 0, x) ** 1.4 * 0.55 * strong
            c.fill((210, 150, 40), wash * cover(sd_box(x, y, W / 2, H / 2, W / 2, H / 2 - 2)))
            for yy in (2.5, H - 2.5):
                line = sd_box(x, y, W / 2, yy, W / 2, 0.6)
                c.fill((240, 196, 98), cover(line) * smooth(W * 0.9, 0, x) * 0.7 * strong)
            if strong > 0.9:
                bar = sd_box(x, y, 2.5, H / 2, 2.5, H / 2 - 3, 1)
                rgb, a = metal(bar, 1.5); c.over(rgb, a)
                rgb, a = gem_diamond(x, y, 3.5, H / 2, 3.5, 6); c.over(rgb, a)
        else:
            glow = smooth(H, H - 14, y) * (smooth(0, 60, x) * smooth(W, W - 60, x))
            c.fill((210, 150, 40), glow * 0.5 * strong)
            if strong > 0.9:
                line = sd_box(x, y, W / 2, H - 2, W / 2 - 6, 1.2, 1)
                rgb, a = metal(line, 1.0)
                c.over(rgb, a * (smooth(0, 40, x) * smooth(W, W - 40, x)))
        sheet.paste(c.image(), (0, row * 32))
    return sheet

# ---------------------------------------------------------------- close button (128x32: normal, pushed, highlight, disabled)

def close_atlas():
    sheet = Image.new("RGBA", (128, 32))
    for i, state in enumerate(("normal", "pushed", "highlight", "disabled")):
        c = Canvas(32, 32); x, y = c.x, c.y
        cx = cy = 16 + (0.7 if state == "pushed" else 0)
        if state == "highlight":
            g = sd_circle(x, y, 16, 16, 12)
            c.fill((255, 200, 110), np.clip(1 - smooth(-6, 3, g), 0, 1) * 0.6 * cover(g - 2))
        else:
            disc = sd_circle(x, y, cx, cy, 12.5)
            c.shadow(disc, blur=2, opacity=0.8)
            inner = ramp([(0, (70, 18, 16)), (1, (26, 6, 8))], (y - 4) / 24) if state != "disabled" else ramp([(0, (60, 60, 60)), (1, (25, 25, 25))], (y - 4) / 24)
            c.over(inner, cover(disc))
            rgb, a = metal(band(disc, 3.0), 1.5, palette=GOLD if state != "disabled" else STEEL)
            c.over(rgb, a)
            # the X
            def seg(ax, ay, bx, by, w):
                px, py = x - ax, y - ay; vx, vy = bx - ax, by - ay
                h = np.clip((px * vx + py * vy) / (vx * vx + vy * vy), 0, 1)
                return np.hypot(px - vx * h, py - vy * h) - w
            xmark = np.minimum(seg(cx - 4.5, cy - 4.5, cx + 4.5, cy + 4.5, 1.7), seg(cx + 4.5, cy - 4.5, cx - 4.5, cy + 4.5, 1.7))
            rgb, a = metal(xmark, 1.2, palette=GOLD if state != "disabled" else STEEL)
            c.over(rgb, a)
        sheet.paste(c.image(), (i * 32, 0))
    return sheet

# ---------------------------------------------------------------- input box (256x32, 3-slice)

def input_box():
    W, H = 256, 32
    c = Canvas(W, H); x, y = c.x, c.y
    body = sd_box(x, y, W / 2, H / 2, W / 2 - 2, H / 2 - 5, 4)
    c.over(ramp([(0, (2, 3, 8)), (1, (14, 18, 30))], (y - 5) / (H - 10)), cover(body), 0.92)
    rgb, a = metal(band(body, 1.6), 0.8, palette=[(0, (40, 26, 10)), (0.7, (120, 86, 36)), (1, (190, 150, 80))], spec=0.3)
    c.over(rgb, a)
    return c.image()

# ---------------------------------------------------------------- check box (128x32: box, box hover, check, check disabled)

def check_atlas():
    sheet = Image.new("RGBA", (128, 32))
    for i, state in enumerate(("box", "hover", "check", "checkdis")):
        c = Canvas(32, 32); x, y = c.x, c.y
        if state in ("box", "hover"):
            box = sd_box(x, y, 16, 16, 9.5, 9.5, 2.5)
            c.shadow(box, blur=2, opacity=0.7)
            c.over(ramp([(0, (2, 3, 8)), (1, (18, 24, 40))], (y - 6) / 20), cover(box))
            rgb, a = metal(band(box, 2.0), 1.0)
            c.over(rgb, a)
            if state == "hover":
                c = Canvas(32, 32); x, y = c.x, c.y
                g = sd_box(x, y, 16, 16, 9.5, 9.5, 2.5)
                c.fill((255, 210, 120), np.clip(1 - smooth(-5, 2, g), 0, 1) * 0.55 * cover(g - 2))
        else:
            def seg(ax, ay, bx, by, w):
                px, py = x - ax, y - ay; vx, vy = bx - ax, by - ay
                h = np.clip((px * vx + py * vy) / (vx * vx + vy * vy), 0, 1)
                return np.hypot(px - vx * h, py - vy * h) - w
            mark = np.minimum(seg(10, 16.5, 14.5, 21, 2.2), seg(14.5, 21, 23, 9.5, 2.2))
            c.shadow(mark, blur=1.5, opacity=0.8)
            rgb, a = metal(mark, 1.6, palette=GOLD if state == "check" else STEEL)
            c.over(rgb, a)
        sheet.paste(c.image(), (i * 32, 0))
    return sheet

# ---------------------------------------------------------------- scroll bar (128x128)
# Row 0 (32 px cells): up normal, up pushed, up disabled, round highlight. Row 1: down normal, down pushed, down disabled.
# Bottom half: x 0-31 the thumb (32x64, gold-edged navy bar with a gem), x 32-63 the track (a dark groove, 3-slice
# vertically with 12 px caps).

def scroll_atlas():
    sheet = Image.new("RGBA", (128, 128))
    def arrow_cell(direction, state):
        c = Canvas(32, 32); x, y = c.x, c.y
        if state == "highlight":
            g = sd_circle(x, y, 16, 16, 10)
            c.fill((255, 200, 110), np.clip(1 - smooth(-6, 3, g), 0, 1) * 0.55 * cover(g - 2))
            return c.image()
        off = 0.7 if state == "pushed" else 0
        disc = sd_circle(x, y, 16 + off, 16 + off, 10.5)
        c.shadow(disc, blur=2, opacity=0.8)
        dull = state == "disabled"
        inner = ramp([(0, (46, 60, 98)), (1, (10, 14, 28))], (y - 6) / 20) if not dull else ramp([(0, (56, 56, 60)), (1, (22, 22, 26))], (y - 6) / 20)
        c.over(inner, cover(disc))
        rgb, a = metal(band(disc, 2.4), 1.2, palette=GOLD if not dull else STEEL, spec=0.6)
        c.over(rgb, a)
        # a solid triangle pointing up or down
        cy = 16 + off + (-1 if direction == "up" else 1)
        sgn = -1 if direction == "up" else 1
        tri = np.maximum(sgn * (y - cy) - 3.2, np.abs(x - 16 - off) * 1.15 - sgn * (y - cy) * -1 - 3.4)
        tri = np.maximum(tri, -(sgn * (y - cy)) - 3.6)
        rgb, a = metal(tri, 1.0, palette=GOLD if not dull else STEEL, spec=0.5)
        c.over(rgb, a)
        return c.image()
    for i, st in enumerate(("normal", "pushed", "disabled", "highlight")):
        sheet.paste(arrow_cell("up", st), (i * 32, 0))
    for i, st in enumerate(("normal", "pushed", "disabled")):
        sheet.paste(arrow_cell("down", st), (i * 32, 32))
    # thumb
    c = Canvas(32, 64); x, y = c.x, c.y
    bar = sd_box(x, y, 16, 32, 6.5, 29, 5)
    c.shadow(bar, blur=2, opacity=0.8)
    c.over(ramp([(0, (52, 68, 110)), (0.5, (26, 34, 60)), (1, (12, 16, 30))], (x - 9) / 14), cover(bar))
    rgb, a = metal(band(bar, 2.0), 1.1, spec=0.6); c.over(rgb, a)
    rgb, a = gem_diamond(x, y, 16, 32, 3.6, 6.5); c.over(rgb, a)
    sheet.paste(c.image(), (0, 64))
    # track
    c = Canvas(32, 64); x, y = c.x, c.y
    groove = sd_box(x, y, 16, 32, 5, 30, 4)
    c.over(ramp([(0, (0, 0, 0)), (1, (14, 18, 30))], (x - 11) / 10), cover(groove), 0.85)
    rgb, a = metal(band(groove, 1.2), 0.6, palette=[(0, (30, 20, 8)), (0.7, (100, 72, 30)), (1, (160, 126, 70))], spec=0.2)
    c.over(rgb, a, 0.8)
    sheet.paste(c.image(), (32, 64))
    return sheet

def crest():
    """The Guilded crest cut out of Media/GuildedLogo.tga for the window header: the round emblem plus its gold rim."""
    from PIL import ImageFilter
    src = np.asarray(Image.open(os.path.join(ROOT, "addon", "Guilded", "Media", "GuildedLogo.tga")).convert("RGBA")).astype(np.float32)
    h, w = src.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    inner = np.clip((84 - np.hypot(xx - 128, yy - 136)) / 1.5 + 0.5, 0, 1)
    r, b = src[..., 0], src[..., 2]
    gold = np.clip(((r - b) - 40) / 40, 0, 1) * np.clip((r - 90) / 40, 0, 1)
    out = src.copy(); out[..., 3] = np.maximum(inner, gold) * src[..., 3]
    im = Image.fromarray(out.astype(np.uint8), "RGBA")
    im.putalpha(im.getchannel("A").filter(ImageFilter.GaussianBlur(0.8)))
    return im.resize((128, 128), Image.LANCZOS)

def main():
    preview = None
    if "--preview" in sys.argv:
        preview = sys.argv[sys.argv.index("--preview") + 1]; os.makedirs(preview, exist_ok=True)
    save(frame("window"), "FrameWindow", preview)
    save(frame("panel"), "FramePanel", preview)
    save(background(), "Background", preview)
    save(vignette(), "Vignette", preview)
    save(sidebar(), "Sidebar", preview)
    save(divider_h(), "Divider", preview)
    save(divider_v(), "DividerV", preview)
    save(title_plate(), "TitlePlate", preview)
    save(button_atlas(), "Button", preview)
    save(nav_atlas(), "Nav", preview)
    save(close_atlas(), "Close", preview)
    save(input_box(), "Input", preview)
    save(check_atlas(), "Check", preview)
    save(scroll_atlas(), "Scroll", preview)
    save(crest(), "Crest", preview)

if __name__ == "__main__":
    main()
