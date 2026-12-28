"""The outfits' second colours (gen-shop-art.py): the painting's own cloth, turned to another hue, and its glow or bone too where
the cloth alone changes too little. Skin, wood and brass keep theirs.
A rule: hue from, hue to, soft edge (degrees), least and most saturation it touches, the new hue, saturation times and plus, light times
and gamma, then (least, most light) and "lum" to take the light from the paint's brightness, for reds and yellows that are bright all over.
KEEP: ovals left alone (faces, hands, beards) as shares of the trimmed picture, standing then striking."""
import numpy as np
from PIL import Image

DYES = {
    "gravekeeper": {"royal_tomb": [(150, 190, 8, 0.3, 1.1, 292, 0.95, 0, 1.1, 1, (0.4, 2)), (52, 125, 6, 0.2, 1.1, 276, 1.05, 0.08, 1.45, 1), (24, 46, 4, 0.1, 0.62, 43, 1.0, 0.27, 1.12, 1, (0.38, 2))],
        "frozen_tomb": [(150, 190, 8, 0.3, 1.1, 192, 0.7, 0, 1.3, 1, (0.4, 2)), (52, 125, 6, 0.2, 1.1, 214, 1.15, 0.12, 1.5, 1), (24, 46, 4, 0.1, 0.62, 206, 0.55, 0.02, 1.18, 0.95, (0.38, 2))]},
    "bell_ringer": {"midnight_bell": [(48, 170, 14, 0.12, 0.75, 228, 1.35, 0.22, 1.12, 1)],
        "rose_bell": [(48, 170, 14, 0.12, 0.75, 340, 1.35, 0.16, 1.3, 1)]},
    "moth_hunter": {"luna_moth": [(235, 346, 10, 0.08, 1.1, 128, 1.05, 0.05, 1.02, 1)],
        "sunset_moth": [(235, 346, 10, 0.08, 1.1, 14, 1.75, 0.12, 1.06, 1)]},
    "bandit_king": {"red_panda": [(200, 362, 20, -1, 0.36, 14, 0.7, 0.74, 1.5, 0.92, (0.17, 0.62)), (265, 362, 10, 0.3, 1.1, 350, 1, 0, 0.95, 1)],
        "midnight_bandit": [(265, 362, 10, 0.2, 1.1, 222, 1.15, 0.1, 1.5, 0.9), (200, 362, 20, -1, 0.2, 225, 1, 0.22, 0.95, 1, (0.17, 0.62))]},
    "candle_keeper": {"moonwax": [(18, 66, 8, 0.03, 0.5, 216, 1.05, 0.03, 1.0, 1)],
        "rose_wax": [(18, 66, 8, 0.03, 0.5, 345, 0.95, 0.03, 1.02, 1)]},
    "toad_caller": {"blue_dart": [(42, 125, 10, 0.22, 1.1, 212, 1.15, 0.05, 1.12, 0.95)],
        "golden_toad": [(46, 125, 6, 0.22, 1.1, 42, 1.35, 0.16, 1.5, 0.88)]},
    "snowy_owl": {"tawny_owl": [(190, 300, 14, 0.3, 1.1, 22, 0.85, 0, 0.95, 1), (190, 300, 20, -1, 0.3, 30, 0.9, 0.28, 0.92, 1.1, (0.3, 2))],
        "night_owl": [(190, 300, 14, 0.3, 1.1, 288, 1.0, 0, 0.95, 1), (190, 300, 20, -1, 0.3, 268, 1.0, 0.22, 0.72, 1.1, (0.3, 2))]},
    "crow_doctor": {"white_raven": [(195, 290, 14, 0.1, 1.1, 220, 0.28, 0, 1.9, 0.72, (0.14, 2))],
        "plum_raven": [(68, 125, 8, 0.4, 1.1, 322, 0.85, 0, 1.1, 1, (0.4, 2)), (195, 290, 14, 0.06, 1.1, 304, 1.3, 0.12, 1.42, 0.95)]},
    "autumn_stag": {"spring_stag": [(-16, 15, 5, 0.68, 1.1, 112, 0.8, 0, 1.75, 0.95, (0.25, 2), 'lum'), (15, 52, 4, 0.72, 1.1, 92, 0.85, 0, 1.3, 1.1, (0.74, 2), 'lum')],
        "winter_stag": [(-16, 15, 5, 0.68, 1.1, 214, 0.62, 0, 2.1, 0.9, (0.25, 2), 'lum'), (15, 52, 4, 0.72, 1.1, 200, 0.38, 0, 1.5, 1.1, (0.74, 2), 'lum')]},
}
KEEP = {
    "candle_keeper": ([(0.53, 0.19, 0.68, 0.35), (0.02, 0.4, 0.21, 0.56), (0.85, 0.25, 1.0, 0.44)], [(0.54, 0.2, 0.665, 0.355), (0.14, 0.38, 0.27, 0.52), (0.82, 0.25, 0.99, 0.43)]),
    "autumn_stag": ([(0.46, 0.21, 0.66, 0.34), (0.24, 0.6, 0.38, 0.72), (0.79, 0.46, 0.92, 0.56), (0.22, 0.5, 0.34, 0.58)], [(0.47, 0.21, 0.62, 0.42), (0.12, 0.44, 0.25, 0.56), (0.7, 0.28, 0.86, 0.44)]),
    "snowy_owl": ([(0.52, 0.18, 0.74, 0.42), (0.12, 0.4, 0.3, 0.56), (0.8, 0.26, 1.0, 0.46)], [(0.46, 0.18, 0.64, 0.4)]),
}


def hsv(a):
    r, g, b = (a[..., i] / 255 for i in range(3)); mx = np.max(a[..., :3], -1) / 255; mn = np.min(a[..., :3], -1) / 255; d = mx - mn
    with np.errstate(all="ignore"):
        h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return np.where(d == 0, 0, h), np.where(mx == 0, 0, d / np.maximum(mx, 1e-6)), mx


def rgb(h, s, v):
    h = (h % 360) / 60; i = np.floor(h).astype(int) % 6; f = h - np.floor(h); p = v * (1 - s); q = v * (1 - s * f); t = v * (1 - s * (1 - f))
    out = np.zeros(h.shape + (3,))
    for k, c in enumerate([(v, t, p), (q, v, p), (p, v, t), (p, q, v), (t, p, v), (v, p, q)]):
        m = i == k; out[m] = np.stack(c, -1)[m]
    return out * 255


def dye(im, rules, keep=()):
    a = np.asarray(im.convert("RGBA")).astype(float); h, s, v = hsv(a); out = a[..., :3].copy(); left = np.ones(h.shape); H, W = h.shape
    soft = lambda x: np.clip(x / 0.08 + 0.5, 0, 1)
    for x0, y0, x1, y1 in keep:
        yy, xx = np.mgrid[0:H, 0:W]; cx, cy = (x0 + x1) / 2 * W, (y0 + y1) / 2 * H; rx, ry = (x1 - x0) / 2 * W, (y1 - y0) / 2 * H
        left *= np.clip((np.hypot((xx - cx) / rx, (yy - cy) / ry) - 0.9) / 0.12, 0, 1)
    for r in rules:
        h0, h1, edge, s0, s1, to, sx, sp, vx, gamma = r[:10]; v0, v1 = r[10] if len(r) > 10 else (-1, 2)
        x = np.mod(h - h0 + 180, 360) - 180
        w = np.clip(np.minimum((x + edge) / edge, (h1 - h0 + edge - x) / edge), 0, 1) * soft(s - s0) * soft(s1 - s) * soft(v - v0) * soft(v1 - v)
        if s0 < 0: w = np.where(s < 0.06, soft(s1 - s) * soft(v - v0), w)   # greys have no hue of their own
        w = w * left
        own = np.clip(np.mod(h - (h0 + h1) / 2 + 180, 360) - 180, -30, 30) * 0.35   # a little of the paint's own play of hues stays
        light = (0.35 * a[..., 0] + 0.52 * a[..., 1] + 0.13 * a[..., 2]) / 255 if len(r) > 11 and r[11] == "lum" else v
        c = rgb(to + own, np.clip(s * sx + sp, 0, 1), np.clip(np.power(light, gamma) * vx, 0, 1))
        out = out * (1 - w[..., None]) + c * w[..., None]; left = left * (1 - w)
    return Image.fromarray(np.dstack([out.clip(0, 255), a[..., 3]]).astype(np.uint8), "RGBA")
