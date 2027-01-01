"""python3 promo.py check|supplies en|fr OUT.mp4 [--still t1,t2,...]
Guilded promo videos, round 2 (V2 raid night check, V3 raid supplies). Free tools only: Pillow, numpy, ffmpeg.
The addon screens are DRAWN here from the addon's own art (addon/Guilded/Media/UI), its own words in both languages and real
auction house prices of Jan 1, 2027 (GoldCandle, US PvP Horde); the player names are made up. They are not game captures.
To use a real capture, put it in shots/<video>-<lang>-<screen>.png (screens: check-before, check-after, check-done, supplies-before,
supplies-mine, supplies-done): it takes the drawn window's place, same width, and the yellow marks are left out."""
import sys, os, math, subprocess, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
REPO = os.environ.get("GUILDED", os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))) + "/"; UI = REPO + "addon/Guilded/Media/UI/"; HERE = os.path.dirname(os.path.abspath(__file__))
W, H, FPS = 1080, 1920, 30
what, lang, out = sys.argv[1:4]; still = [float(x) for x in sys.argv[5].split(",")] if len(sys.argv) > 4 else None
fr = lang == "fr"; T = lambda en, f: f if fr else en
_c = {}
def memo(k, make):
    if k not in _c: _c[k] = make()
    return _c[k]
def font(n, kind="b"):
    def make():
        if kind == "s":
            f = ImageFont.truetype(REPO + "site/fonts/source-serif-latin.ttf", n)
            try: f.set_variation_by_axes([900] if len(f.get_variation_axes()) == 1 else [n, 900][:len(f.get_variation_axes())])
            except OSError: pass
            return f
        return ImageFont.truetype(REPO + ("site/fonts/Carlito-Bold.ttf" if kind == "b" else "site/fonts/Carlito-Regular.ttf"), n)
    return memo(("f", n, kind), make)
GOLD, WHITE, GREY, GREEN = (255, 209, 0), (255, 255, 255), (158, 160, 168), (102, 217, 143)
clamp = lambda x: max(0.0, min(1.0, x)); ease = lambda x: 1 - (1 - clamp(x)) ** 3
def back(x): x = clamp(x) - 1; s = 1.5; return x * x * ((s + 1) * x + s) + 1
ui = lambda n: memo(("ui", n), lambda: Image.open(UI + n + ".tga").convert("RGBA"))
def nine(src, w, h, c, k):
    """A frame stretched from its corners (c source pixels), corners drawn k times as big."""
    def make():
        o = Image.new("RGBA", (w, h)); s = src; d = int(c * k); W0, H0 = s.size
        for (x0, x1, X0, X1) in ((0, c, 0, d), (c, W0 - c, d, w - d), (W0 - c, W0, w - d, w)):
            for (y0, y1, Y0, Y1) in ((0, c, 0, d), (c, H0 - c, d, h - d), (H0 - c, H0, h - d, h)):
                o.paste(s.crop((x0, y0, x1, y1)).resize((X1 - X0, Y1 - Y0), Image.LANCZOS), (X0, Y0))
        return o
    return make()
def put(im, layer, cx, cy, s=1.0, a=1.0):
    if a <= 0.01 or s <= 0.02: return
    if abs(s - 1) > 0.003: layer = layer.resize((max(1, int(layer.width * s)), max(1, int(layer.height * s))), Image.BILINEAR)
    if a < 1: layer = layer.copy(); layer.putalpha(layer.getchannel("A").point(lambda v: int(v * a)))
    x, y = int(cx - layer.width / 2), int(cy - layer.height / 2)
    if x < im.width and y < im.height: im.alpha_composite(layer.crop((max(0, -x), max(0, -y), layer.width, layer.height)), (max(0, x), max(0, y)))
def words(text, size, maxw=960, hot=GOLD):
    """Big words, the *starred* part in gold, on a soft shadow."""
    def make():
        lines = text.split("\n"); n = size; runs = lambda l: [(p, i % 2) for i, p in enumerate(l.split("*")) if p]
        while max(sum(font(n, "s").getlength(p) for p, _ in runs(l)) for l in lines) > maxw: n -= 2
        f = font(n, "s"); lh = int(n * 1.14); pad = 44; w = int(max(sum(f.getlength(p) for p, _ in runs(l)) for l in lines)) + 2 * pad; h = lh * len(lines) + 2 * pad
        sh = Image.new("RGBA", (w, h)); tx = Image.new("RGBA", (w, h))
        for d, shade in ((ImageDraw.Draw(sh), 1), (ImageDraw.Draw(tx), 0)):
            for i, l in enumerate(lines):
                x = (w - sum(f.getlength(p) for p, _ in runs(l))) / 2
                for p, on in runs(l):
                    if shade: d.text((x, pad + i * lh + 5), p, font=f, fill=(0, 0, 0, 255), stroke_width=7, stroke_fill=(0, 0, 0, 255))
                    else: d.text((x, pad + i * lh), p, font=f, fill=hot if on else WHITE, stroke_width=3, stroke_fill=(20, 12, 6))
                    x += f.getlength(p)
        sh = sh.filter(ImageFilter.GaussianBlur(9)); sh.alpha_composite(tx); return sh
    return memo(("w", text, size, hot, maxw), make)
def line(d, x, y, parts, size, maxw=None, kind="b"):
    """Text parts [(text, colour)] on one line, shrunk to fit; returns where it ends."""
    while maxw and sum(font(size, kind).getlength(t) for t, _ in parts) > maxw: size -= 1
    f = font(size, kind)
    for t, c in parts: d.text((x + 2, y + 2), t, font=f, fill=(0, 0, 0)); d.text((x, y), t, font=f, fill=c); x += f.getlength(t)
    return x
def button(im, box, text, size=34, state=0):
    x0, y0, x1, y1 = box; r = [(0, 0, 256, 31), (0, 34, 256, 65), (0, 66, 256, 97)][state]
    b = nine(ui("Button").crop(r), x1 - x0, y1 - y0, 10, 1.7); im.alpha_composite(b, (x0, y0))
    ImageDraw.Draw(im).text(((x0 + x1) / 2, (y0 + y1) / 2), text, font=font(size), fill=GOLD if state != 2 else GREY, anchor="mm", stroke_width=1, stroke_fill=(0, 0, 0))
def flask(col, food=False, S=84):
    """Our own little icons: a bottle, or a plate of dumplings."""
    def make():
        k = 4; n = S * k; i = Image.new("RGBA", (n, n), (16, 18, 30, 255)); d = ImageDraw.Draw(i)
        for r in range(n, 0, -8): d.ellipse((n / 2 - r, n / 2 - r, n / 2 + r, n / 2 + r), fill=tuple(int(c * 0.30 * (1 - r / n)) + b for c, b in zip(col, (10, 12, 22))))
        q = lambda *v: tuple(x * n for x in v); hi = tuple(min(255, c + 90) for c in col); lo = tuple(int(c * .5) for c in col)
        if food:
            d.ellipse(q(.08, .5, .92, .9), fill=(120, 116, 124)); d.ellipse(q(.13, .5, .87, .84), fill=(196, 192, 200))
            for x, y in ((.2, .42), (.46, .44), (.32, .26)): d.ellipse(q(x, y, x + .34, y + .3), fill=lo); d.ellipse(q(x + .01, y, x + .33, y + .26), fill=col); d.ellipse(q(x + .07, y + .03, x + .2, y + .11), fill=hi)
        else:
            d.rounded_rectangle(q(.41, .1, .59, .24), .02 * n, fill=(128, 84, 46)); d.rectangle(q(.43, .22, .57, .45), fill=(190, 206, 222)); d.rounded_rectangle(q(.37, .22, .63, .28), .02 * n, fill=(224, 234, 244))
            d.ellipse(q(.17, .34, .83, .94), fill=(190, 206, 222)); d.ellipse(q(.21, .38, .79, .9), fill=lo); d.chord(q(.21, .38, .79, .9), 8, 172, fill=col); d.chord(q(.23, .5, .77, .88), 20, 160, fill=col)
            d.ellipse(q(.3, .46, .42, .62), fill=(255, 255, 255, 255)); d.ellipse(q(.56, .7, .66, .8), fill=hi)
        i = i.resize((S, S), Image.LANCZOS); ImageDraw.Draw(i).rectangle((0, 0, S - 1, S - 1), outline=(196, 150, 60), width=3); return i
    return memo(("ic", col, food, S), make)
ICON = {"Flask of the Titans": ((214, 52, 44), 0), "Flask of Supreme Power": ((156, 74, 224), 0), "Flask of Distilled Wisdom": ((58, 120, 236), 0), "Smoked Desert Dumplings": ((206, 156, 84), 1)}
PRICE = {"Flask of the Titans": 150880, "Flask of Supreme Power": 148442, "Flask of Distilled Wisdom": 154198, "Smoked Desert Dumplings": 2896}   # real, Jan 1 2027
def coins(c): g, s = int(c) // 10000, int(c) // 100 % 100; return (f"{g}g " if g else "") + (f"{s}s" if s or not g else "")
coins_ = lambda c: coins(c).strip()
def window(w, h, title):
    im = Image.new("RGBA", (w, h)); bg = ui("Background").resize((1000, 1000), Image.BICUBIC)
    for y in range(0, h, 1000):
        for x in range(0, w, 1000): im.paste(bg, (x, y))
    im.alpha_composite(ui("Vignette").resize((w, h), Image.BICUBIC)); m = Image.new("L", (w, h)); ImageDraw.Draw(m).rectangle((14, 14, w - 15, h - 15), fill=255); im.putalpha(m)
    im.alpha_composite(nine(ui("FrameWindow"), w, h, 34, 1.5)); ImageDraw.Draw(im).text((w / 2, 52), title, font=font(38), fill=GOLD, anchor="mm", stroke_width=1, stroke_fill=(0, 0, 0))
    c = ui("Close").crop((0, 0, 32, 32)).resize((58, 58), Image.LANCZOS); im.alpha_composite(c, (w - 82, 24)); im.alpha_composite(ui("Divider").resize((w - 120, 32), Image.BICUBIC), (60, 74)); return im
def shot(name):
    p = f"{HERE}/shots/{what}-{lang}-{name}.png"
    if not os.path.exists(p): return None
    def make(): i = Image.open(p).convert("RGBA"); return i.resize((1000, int(i.height * 1000 / i.width)), Image.LANCZOS)
    return memo(("shot", name), make)
PW = 1000
# ---- V2, the raid night check (addon/Guilded/Modules/RaidCheck.lua)
MISS = [("Flask of the Titans", ["Borin Ashmantle", "Tessa Quickblade"], ["Moss Greenthumb", "Alda Brewer"]), ("Flask of Supreme Power", ["Ilya Frostwick"], ["Moss Greenthumb"]),
        ("Smoked Desert Dumplings", ["Mira Dawnpetal", "Rook Hollowbarrel"], ["Pip Copperkettle"])]
def check(state, rows=0.0, mark=None, press=False):
    """state: before, after, done. rows: how many of the list have come in. mark: raiders, price or crafters, lit up."""
    im = window(PW, 960 if state != "done" else 380, "Guilded").copy(); d = ImageDraw.Draw(im)
    line(d, 50, 118, [(T("Raid night check", "Vérification du soir de raid"), GOLD)], 50, 560); button(im, (640, 112, 946, 180), T("Scan group", "Analyser le groupe"), 34, 1 if press else 0)
    line(d, 50, 196, [("Hyjal Summit · " + T("today 20:00", "aujourd'hui 20:00"), WHITE)], 40)
    say = {"before": T("12 signed up, nobody scanned in the last 3 hours.", "12 inscrits, personne d'analysé ces 3 dernières heures."),
           "after": T("12 signed up, 12 scanned (today 19:50): 7 ready, 5 missing a flask or food.", "12 inscrits, 12 analysés : 7 prêts, il manque un flacon ou de la nourriture à 5."),
           "done": T("Everyone signed up has a flask and food.", "Tous les inscrits ont un flacon et de la nourriture.")}[state]
    line(d, 50, 252, [(say, GREEN if state == "done" else WHITE)], 34 if state != "done" else 48, 900, "r" if state != "done" else "b")
    if state == "after":
        for i, (item, who, craft) in enumerate(MISS):
            k = ease(rows - i)
            if k <= 0: continue
            r = Image.new("RGBA", (PW, 190)); e = ImageDraw.Draw(r); r.alpha_composite(flask(*ICON[item], 112), (50, 12)); pr = coins_(PRICE[item])
            if mark == "raiders": e.rounded_rectangle((176, 62, 950, 112), 10, fill=(255, 209, 0, 46), outline=GOLD, width=3)
            if mark == "price": e.rounded_rectangle((936 - font(44).getlength(pr), 2, 956, 60), 10, fill=(255, 209, 0, 46), outline=GOLD, width=3)
            if mark == "crafters": e.rounded_rectangle((176, 114, 950, 160), 10, fill=(255, 209, 0, 46), outline=GOLD, width=3)
            line(e, 186, 6, [(item, GOLD), (f"  x{len(who)}", WHITE)], 44, 560); e.text((946, 6), pr, font=font(44), fill=GOLD, anchor="ra")
            line(e, 186, 66, [(", ".join(who), WHITE)], 37, 750, "r"); line(e, 186, 118, [(T("Crafters: ", "Artisans : ") + ", ".join(craft), WHITE if mark == "crafters" else GREY)], 33, 750, "r")
            if k < 1: r.putalpha(r.getchannel("A").point(lambda v: int(v * k)))
            im.alpha_composite(r, (0, 322 + i * 186 + int((1 - k) * 50)))
        line(d, 50, 890, [(T("Lowest auction house prices from GoldCandle (US · PvP · Horde).", "Prix les plus bas de l'hôtel des ventes selon GoldCandle (US · PvP · Horde)."), GREY)], 27, 900, "r")
    return im
# ---- V3, raid supplies (addon/Guilded/Modules/RaidSupplies.lua)
NEED = {"Flask of Supreme Power": 6, "Flask of Distilled Wisdom": 4, "Flask of the Titans": 2, "Smoked Desert Dumplings": 60}; BANK = {"Flask of Distilled Wisdom": 1, "Smoked Desert Dumplings": 20}
CRAFT = {"Flask of Supreme Power": "Moss Greenthumb", "Flask of Distilled Wisdom": "Alda Brewer", "Flask of the Titans": "Moss Greenthumb", "Smoked Desert Dumplings": "Pip Copperkettle"}
START = {k: [] for k in NEED}; END = {"Flask of Supreme Power": [("Borin Ashmantle", 3)], "Flask of Distilled Wisdom": [("Ilya Frostwick", 2)], "Flask of the Titans": [("Tessa Quickblade", 1)], "Smoked Desert Dumplings": [("Mira Dawnpetal", 40)]}
def rest(mine, others): return sum(max(0, NEED[k] - sum(n for _, n in others[k]) - mine.get(k, 0) - BANK.get(k, 0)) * PRICE[k] for k in NEED)
def supplies(mine, others, mark=None, press=False):
    im = window(PW, 1110, T("Raid supplies", "Provisions du raid")).copy(); d = ImageDraw.Draw(im)
    line(d, 50, 108, [("Hyjal Summit · " + T("Wed 06 Jan", "Mer 06 janv."), GOLD)], 46); line(d, 50, 168, [(T("What 12 signed-up raiders need for the night.", "Ce dont les 12 inscrits ont besoin pour la soirée."), WHITE)], 33, 640, "r")
    d.text((946, 172), T("I'll bring", "J'apporte"), font=font(33, "r"), fill=WHITE, anchor="ra")
    for i, k in enumerate(NEED):
        y = 236 + i * 186; r = mine.get(k, 0); got = r + sum(n for _, n in others[k]); full = got >= NEED[k]; im.alpha_composite(flask(*ICON[k], 112), (50, y + 6))
        if mark == "count": d.rounded_rectangle((604, y - 2, 738, y + 54), 10, fill=(90, 74, 10), outline=GOLD, width=3)
        line(d, 186, y, [(k, GOLD)], 42, 410); d.text((728, y + 2), f"{got} / {NEED[k]}", font=font(42), fill=GREEN if full else (255, 204, 51), anchor="ra")
        button(im, (760, y, 820, y + 50), "-", 40, 0 if r else 2); d.text((853, y + 25), str(r), font=font(40), fill=WHITE, anchor="mm"); button(im, (886, y, 946, y + 50), "+", 40, 1 if press and i == 0 else 0)
        bank = T("guild bank: ", "banque de guilde : ") + str(BANK[k]) if k in BANK else None
        parts = [(coins_(PRICE[k]) + T(" each", " pièce"), GOLD)] + ([(" · " + bank, WHITE)] if bank else []) + [(T(" · Crafters: ", " · Artisans : ") + CRAFT[k], WHITE)]
        if mark == "bank": d.rounded_rectangle((178, y + 58, 952, y + 104), 10, fill=(90, 74, 10), outline=GOLD, width=3)
        line(d, 186, y + 60, parts, 33, 758, "r"); ppl = ([(T("you", "toi"), r)] if r else []) + others[k]
        line(d, 186, y + 108, [(T("Bringing it: ", "Apporté par : ") + ", ".join(f"{n} x{c}" for n, c in ppl) if ppl else T("Nobody brings any yet", "Personne n'en apporte pour l'instant"), (205, 208, 216) if ppl else GREY)], 31, 758, "r")
    line(d, 50, 984, [(T("Buying the rest: about ", "Acheter le reste : environ ") + coins_(rest(mine, others)) + ".", GOLD)], 44, 900)
    line(d, 50, 1046, [(T("A promise between guildmates: nothing is bought or traded for you.", "Une promesse entre membres de la guilde : rien n'est acheté ni échangé pour toi."), GREY)], 27, 900, "r"); return im
def discord():
    im = Image.new("RGBA", (PW, 860)); d = ImageDraw.Draw(im); d.rounded_rectangle((0, 0, PW - 1, 859), 30, fill=(49, 51, 56)); d.rounded_rectangle((40, 40, PW - 40, 660), 14, fill=(43, 45, 49)); d.rounded_rectangle((40, 40, 52, 660), 6, fill=(212, 175, 55))
    f = font(46); d.text((90, 72), T("Raid supplies", "Provisions du raid") + " · Hyjal Summit", font=f, fill=WHITE); y = 158
    for k in NEED:
        got = sum(n for _, n in END[k]) + (3 if k == "Flask of Supreme Power" else 0); full = got >= NEED[k]
        d.text((90, y), f"{k}", font=font(40), fill=WHITE); d.text((910, y), f"{got} / {NEED[k]}", font=font(40), fill=GREEN if full else (255, 204, 51), anchor="ra")
        ppl = ", ".join(f"{n} x{c}" for n, c in END[k] + ([("Sable Thornwood", 3)] if k == "Flask of Supreme Power" else [])); d.text((90, y + 48), T("Bringing it: ", "Apporté par : ") + ppl, font=font(32, "r"), fill=(181, 186, 193)); y += 116
    d.rounded_rectangle((40, 700, PW - 40, 800), 12, fill=(30, 31, 34), outline=(70, 72, 80), width=2); d.text((74, 750), T("I'll bring...", "J'apporte..."), font=font(40, "r"), fill=(181, 186, 193), anchor="lm"); d.line((890, 738, 908, 758, 926, 738), fill=(181, 186, 193), width=6, joint="curve"); return im
# ---- the frame
def hero(z, fx, fy, dark):
    i = memo("hero", lambda: Image.open(REPO + "site/images/hero/site-hero-1600.webp").convert("RGBA")); h = i.height / z; w = h * W / H; x, y = (i.width - w) * fx, (i.height - h) * fy
    o = i.resize((W, H), Image.BICUBIC, box=(x, y, x + w, y + h)); g = memo(("sh", dark), lambda: Image.fromarray(np.dstack([np.zeros((H, W, 3), "uint8"), (255 * np.clip(dark + .55 * np.abs(np.linspace(-1, 1, H)) ** 2, 0, .92))[:, None].repeat(W, 1).astype("uint8")]))); o.alpha_composite(g); return o
def room(t):
    """Behind a window: the same art, dark and out of focus, drifting."""
    b = memo("room", lambda: hero(1.0, .82, .5, .45).resize((270, 480)).filter(ImageFilter.GaussianBlur(5)).resize((W + 120, H + 200), Image.BICUBIC)); return b.crop((int(60 + 50 * math.sin(t * .25)), int(100 + 60 * math.cos(t * .2)), int(60 + 50 * math.sin(t * .25)) + W, int(100 + 60 * math.cos(t * .2)) + H)).copy()
def sparks(im, t, n=34):
    r = np.random.RandomState(4); g = Image.new("RGBA", im.size); d = ImageDraw.Draw(g)
    for i in range(n):
        v, x0, p, z = r.uniform(60, 220), r.uniform(0, W), r.uniform(0, 1), r.uniform(2, 5); y = H - ((p * H + v * t) % (H + 40)); x = x0 + 30 * math.sin(t + i); d.ellipse((x - z, y - z, x + z, y + z), fill=(255, 190, 80, int(190 * min(1, y / 600))))
    im.alpha_composite(g)
def cursor(im, x, y, press):
    def make():
        k = 3; i = Image.new("RGBA", (84 * k, 100 * k)); d = ImageDraw.Draw(i); p = [(8, 6), (8, 78), (26, 62), (38, 90), (52, 84), (40, 57), (64, 56)]; p = [(a * k, b * k) for a, b in p]; d.polygon(p, fill=(236, 226, 200)); d.line(p + p[:2], fill=(60, 36, 12), width=5 * k, joint="curve"); return i.resize((84, 100), Image.LANCZOS)
    c = memo("cur", make); s = .86 if press else 1; c = c.resize((int(84 * s), int(100 * s)), Image.BILINEAR)
    if press: d = Image.new("RGBA", im.size); ImageDraw.Draw(d).ellipse((x - 46, y - 46, x + 46, y + 46), outline=(255, 226, 120, 230), width=7); im.alpha_composite(d)
    im.alpha_composite(c, (int(x), int(y)))
def caption(im, t, t0, t1, text, y=270, size=86):
    if t0 <= t < t1: put(im, words(text, size), W / 2, y, .7 + .3 * back((t - t0) / .22), min(1, (t - t0) / .1, (t1 - t) / .08))
def logo(im, u):
    c = memo("crest", lambda: Image.open(HERE + "/crest.png").convert("RGBA").resize((560, 560), Image.LANCZOS)); put(im, c, W / 2, 560, (.6 + .4 * back(u / .4)), min(1, u / .15))
def end(im, u, foot):
    logo(im, u); put(im, words("Guilded", 170), W / 2, 905, 1, clamp((u - .2) / .2)); put(im, words(T("Free addon for *WoW*", "Addon gratuit pour *WoW*"), 70), W / 2, 1060, 1, clamp((u - .35) / .2))
    q = u - .5
    if q > 0:
        b = memo("btn", lambda: nine(ui("Button").crop((0, 0, 256, 31)), 820, 150, 10, 3.2)); b2 = b.copy(); ImageDraw.Draw(b2).text((410, 74), "guildedwow.com", font=font(78), fill=GOLD, anchor="mm", stroke_width=2, stroke_fill=(0, 0, 0)); put(im, b2, W / 2, 1235, back(q / .3) * (1 + .018 * math.sin(u * 6)))
    put(im, words(foot, 50, 900), W / 2, 1400, 1, clamp((u - .8) / .3)); d = ImageDraw.Draw(im)
    d.text((W / 2, 1560), T("Screens drawn from the addon, with made-up player names", "Écrans dessinés d'après l'addon, avec des noms de joueurs inventés"), font=font(28, "r"), fill=(214, 206, 196), anchor="mm"); d.text((W / 2, 1600), T("Music: ", "Musique : ") + '"RPG Orchestral Essentials", Jonathan Shaw, CC BY 3.0', font=font(28, "r"), fill=(214, 206, 196), anchor="mm")
def board(im, pic, t, t0, y=1060, z=1.0): u = ease((t - t0) / .3); put(im, pic, W / 2, y + (1 - u) * 260, z, min(1, (t - t0) / .15))
SFX = []
if what == "check":
    DUR, MUSIC = 15.6, ("boss", 40.0); SFX = [("k-click", .05, .7), ("k-click", 1.0, .7), ("horn", 1.25, .5), ("whoosh", 2.75, .6), ("k-click", 4.35, 1.2), ("k-flip", 4.75, .8), ("k-flip", 5.05, .8), ("k-flip", 5.35, .8), ("tap", 7.0, .6), ("tap", 8.7, .6), ("ready", 10.45, .8), ("whoosh", 12.1, .6), ("levelup", 12.4, .5)]
    def scene(t):
        if t < 2.8:
            im = hero(1.05 + .05 * t, .9, .42, .12); sparks(im, t); s = max(0, 600 - int(t)); put(im, words(f"{s // 60}:{s % 60:02d}", 300, hot=GOLD), W / 2, 420, 1 + .05 * (1 - ease((t % 1) / .25)), 1)
            put(im, words(T("Pull in ten\nminutes.", "Pull dans\ndix minutes."), 130), W / 2, 1230 if t < 1.2 else 1180, .7 + .3 * back(t / .2), 1)
            if t >= 1.2: put(im, words(T("*Who forgot a flask?*", "*Qui a oublié son flacon ?*"), 110), W / 2, 1440, .7 + .3 * back((t - 1.2) / .22), 1)
            return im
        if t < 12.2:
            im = room(t); sparks(im, t, 18)
            if t < 4.6: pic = shot("check-before") or check("before", press=4.35 <= t < 4.5); name = 0
            elif t < 10.4: pic = shot("check-after") or memo(("ck", min(3, round((t - 4.7) / .3, 1)), 0 if t < 5.3 else 1 if t < 7 else 2 if t < 8.7 else 3), lambda: check("after", (t - 4.7) / .3, None if t < 5.3 else "raiders" if t < 7 else "price" if t < 8.7 else "crafters"))
            else: pic = shot("check-done") or memo("ckd", lambda: check("done"))
            board(im, pic, t, 2.8)
            caption(im, t, 2.85, 4.6, T("One click scans\n*the whole raid*", "Un clic analyse\n*tout le raid*")); caption(im, t, 4.75, 7.0, T("*Who* is missing\na flask or food", "*À qui* il manque\nun flacon ou à manger")); caption(im, t, 7.0, 8.7, T("What it costs\n*right now*", "Ce que ça coûte\n*maintenant*"))
            caption(im, t, 8.7, 10.4, T("Who in the guild\n*can craft it*", "Qui dans la guilde\n*peut le fabriquer*")); caption(im, t, 10.4, 12.2, T("Fixed *before*\nthe pull", "Réglé *avant*\nle pull"))
            if 3.3 <= t < 4.75: k = ease((t - 3.3) / .9); cursor(im, 1000 + (830 - 1000) * k, 1500 + (742 - 1500) * k, 4.35 <= t < 4.5)
            return im
        im = hero(1.02 + .01 * (t - 12.2), .93, .5, .42); sparks(im, t, 44); end(im, t - 12.2, T("Raid night check: on the officers' *Raid* page", "Vérification du soir de raid : page *Raid* des officiers")); return im
else:
    DUR, MUSIC = 20.0, ("dungeon", 72.0); SFX = [("k-coins", .1, 1), ("k-coins", .7, 1), ("k-coins", 1.3, 1), ("hit", 1.75, .5), ("whoosh", 3.15, .6), ("tap", 5.3, .6), ("k-click", 8.1, 1.2), ("k-click", 8.5, 1.2), ("k-click", 8.9, 1.2), ("ready", 9.5, .7), ("whoosh", 11.0, .6), ("k-latch", 11.3, .8), ("whoosh", 13.8, .5), ("k-coins", 14.5, 1), ("whoosh", 16.5, .6), ("levelup", 16.8, .5)]
    BILL = sum(NEED[k] * PRICE[k] for k in NEED); P = "Flask of Supreme Power"
    def scene(t):
        if t < 3.2:
            im = hero(1.05 + .05 * t, .9, .42, .14); sparks(im, t); put(im, words(T("Raid night is\n*eating your gold*", "Le soir de raid\n*mange ton or*"), 124), W / 2, 420, .7 + .3 * back(t / .2), 1)
            n = int(BILL / 10000 * ease((t - .3) / 1.5)); put(im, words(f"*{n}g*", 300), W / 2, 1180, 1 + (.12 * (1 - ease((t - 1.8) / .3)) if t >= 1.8 else 0), 1)
            put(im, words(T("12 raiders, 1 flask\nand 5 food each", "12 joueurs, 1 flacon\net 5 nourritures chacun"), 66), W / 2, 1440, 1, clamp((t - .5) / .2)); return im
        if t < 16.6:
            im = room(t); sparks(im, t, 18); c = 0 if t < 8.1 else 1 if t < 8.5 else 2 if t < 8.9 else 3; press = any(x <= t < x + .14 for x in (8.1, 8.5, 8.9)); joined = t >= 9.5
            if 11.1 <= t < 13.9: board(im, memo("dc", discord), t, 11.1, 1020)
            elif t < 11.1:
                mk = "count" if 4.0 <= t < 5.3 else "bank" if 5.3 <= t < 7.2 else None; pic = (shot("supplies-before") if t < 8.1 else shot("supplies-mine")) or memo(("sp", c, press, joined, mk), lambda: supplies({P: c} if c else {}, dict(START, **{P: END[P]}) if joined else START, mk, press)); board(im, pic, t, 3.2, 1090)
            else:
                k = [x for i, x in enumerate(("Flask of Distilled Wisdom", "Flask of the Titans", "Smoked Desert Dumplings")) if t >= 14.3 + i * .25]; o = dict(START, **{P: END[P]}, **{x: END[x] for x in k}); pic = shot("supplies-done") or memo(("sd", len(k)), lambda: supplies({P: 3}, o)); board(im, pic, t, 13.9, 1090)
            caption(im, t, 3.25, 5.3, T("One list\n*for the whole raid*", "Une seule liste\n*pour tout le raid*")); caption(im, t, 5.3, 7.2, T("Today's price, guild bank,\n*who can craft it*", "Prix du jour, banque,\n*qui peut le fabriquer*")); caption(im, t, 7.2, 11.1, T("Say what\n*you'll bring*", "Dis ce que\n*tu apportes*"))
            caption(im, t, 11.15, 13.9, T("In game\n*or on Discord*", "En jeu\n*ou sur Discord*")); caption(im, t, 13.95, 16.6, T("Buy only\n*what's missing*", "Achète seulement\n*ce qui manque*"))
            if 7.3 <= t < 9.4: k = ease((t - 7.3) / .7); cursor(im, 1010 + (956 - 1010) * k, 1500 + (796 - 1500) * k, press)
            return im
        im = hero(1.02 + .01 * (t - 16.6), .93, .5, .42); sparks(im, t, 44); end(im, t - 16.6, T("Type */guilded supplies* in game", "Tape */guilded supplies* en jeu")); return im
def frame(n): return scene(n / FPS).convert("RGB")
if still:
    ims = [frame(int(x * FPS)).resize((432, 768), Image.LANCZOS) for x in still]; sh = Image.new("RGB", (432 * min(5, len(ims)), 768 * math.ceil(len(ims) / 5)))
    for i, m in enumerate(ims): sh.paste(m, (432 * (i % 5), 768 * (i // 5)))
    sh.save(out, quality=90); sys.exit()
SR = 44100; mix = np.zeros((int((DUR + .2) * SR), 2), np.float32); A = REPO + "mobile/assets/play/"
def load(p): return np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"], capture_output=True, check=True).stdout, np.float32).reshape(-1, 2)
m = load(A + f"music/{MUSIC[0]}.mp3")[int(MUSIC[1] * SR):][:len(mix)].copy(); n = int(.06 * SR); m[:n] *= np.linspace(0, 1, n)[:, None]; n = int(1.2 * SR); m[-n:] *= np.linspace(1, 0, n)[:, None]; mix[:len(m)] += m * .55
for s, t, v in SFX:
    p = next(A + "sfx/" + s + x for x in (".mp3", ".wav") if os.path.exists(A + "sfx/" + s + x)); a = load(p); i = int(t * SR); a = a[:len(mix) - i]; mix[i:i + len(a)] += a * v
mix = np.tanh(mix * 1.1); tmp = out + ".wav"; w = wave.open(tmp, "wb"); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32000).astype("<i2").tobytes()); w.close()
from multiprocessing import Pool
p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-i", tmp, "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-af", "loudnorm=I=-15:TP=-1.2:LRA=9", "-ar", "44100", "-t", str(DUR), "-movflags", "+faststart", out], stdin=subprocess.PIPE)
def work(n): return frame(n).tobytes()
with Pool(4) as pool:
    for b in pool.imap(work, range(int(DUR * FPS)), chunksize=8): p.stdin.write(b)
p.stdin.close(); p.wait(); os.remove(tmp); print("done", out, DUR, "s", os.path.getsize(out) // 1024, "KB")
