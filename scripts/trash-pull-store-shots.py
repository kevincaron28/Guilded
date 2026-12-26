#!/usr/bin/env python3
"""Store pictures of the installed release build, in one language, on the launch day. The screen is 62 pixels taller than the
picture, so the phone's own status bar is cut off and 1080 x 1920 is left. Usage: PACKAGE OUT_DIR SAVES_JSON LANG"""
import importlib.util, io, json, os, subprocess, sys, time
here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("walk", os.path.join(here, "trash-pull-calendar-walk.py"))
walk = importlib.util.module_from_spec(spec); spec.loader.exec_module(walk)
from PIL import Image
shell, adb = walk.shell, walk.adb
PKG, OUT, SAVES, LANG = sys.argv[1:5]
os.makedirs(OUT, exist_ok=True)
saves = json.load(open(SAVES))
BAR, W, H = 62, 1080, 1982


def shot(name):
    raw = subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True, timeout=60).stdout
    try:
        img = Image.open(io.BytesIO(raw)).convert("RGB")
    except Exception as e:
        print("  no picture", name, e); return
    if img.size == (W, H):
        img = img.crop((0, BAR, W, H))
    img.save(os.path.join(OUT, f"{LANG}-{name}.png")); print("shot", name, img.size, flush=True)


def start(day, who, density=420, prefs=None):
    shell(f"am force-stop {PKG}"); shell(f"wm size {W}x{H}; wm density {density}"); time.sleep(2)
    shell(f"date {day[5:7]}{day[8:10]}1200{day[:4]}.00", check=False)
    s = {k: (json.loads(v) if isinstance(v, str) else json.loads(json.dumps(v))) for k, v in saves[who].items()}
    a = s["trashpull.account.v1"]
    a["calendar"] = {"claimed": 1, "last": day}; a["signIn"] = {"last": day, "streak": 1, "best": 1, "paid": []}
    a["festivals"] = {"great-pull-2027": {"stamps": [], "n": {}, "claimed": [], "gifts": {"n": 1, "last": day}}}
    s.update({"trashpull.whatsnew.v1": "99.0.0", "trashpull.opened.v1": ["raid_roost", "arsenal", "codex", "raid_crown", "raid_court", "keys"],
              "guilded.play.prefs": {"crowd": "full", "calm": False, "cardTime": False, "slow": False, **(prefs or {})}})
    walk.put_save(PKG, s)
    db = f"/data/data/{PKG}/databases/RKStorage"
    shell(f"sqlite3 {db} \"INSERT OR REPLACE INTO catalystLocalStorage VALUES ('guilded.mobile.lang', '{LANG}');\"")
    owner = shell(f"stat -c %U /data/data/{PKG}").strip(); shell(f"chown {owner}:{owner} {db}*; restorecon -R /data/data/{PKG}/databases")
    shell(f"monkey -p {PKG} -c android.intent.category.LAUNCHER 1"); time.sleep(14)


def link(path, name, wait=6):
    shell(f"am start -a android.intent.action.VIEW -d trashpull://{path} {PKG}"); time.sleep(wait); shot(name)


def fight(name, turns=26, reach=260):
    for t in range(turns):
        dx, dy = [(reach, 0), (0, reach), (-reach, 0), (0, -reach)][t % 4]
        shell(f"input swipe 540 1130 {540 + dx} {1130 + dy} 1200"); shot(f"{name}-{t:02}")
        if t % 2:
            shell("input tap 960 1640")   # the PULL button
        if t % 3 == 2:
            shell("input tap 540 1290")   # the middle card, when cards are out
        if not walk.smoke.alive(PKG):
            print("::error::the game stopped"); return


def main():
    for _ in range(12):
        adb("root", check=False); time.sleep(5); adb("wait-for-device", check=False)
        if "uid=0" in shell("id"): break
    shell("svc wifi disable; svc data disable; settings put global airplane_mode_on 1; settings put global auto_time 0; setprop persist.sys.timezone America/Toronto")
    # the first start makes the game's own storage
    shell(f"pm grant {PKG} android.permission.POST_NOTIFICATIONS", check=False)
    shell(f"monkey -p {PKG} -c android.intent.category.LAUNCHER 1"); time.sleep(25)
    def part(fn):
        try: fn()
        except Exception as e: print("::warning::", fn.__name__, repr(e), flush=True)
    def pages():
        start("2027-01-07", "young"); shot("home")
        shell("input tap 108 1890"); time.sleep(4); shot("classes-420")
        link("event", "event")
        for p in ("coop", "endless", "daily", "campaign"): link(f"open/{p}", f"page-{p}", 5)
        start("2027-01-07", "young", 350); shot("home-350")
        shell("input tap 108 1900"); time.sleep(4); shot("classes-350"); link("event", "event-350")
    def pull():
        start("2027-01-07", "young"); shell("input tap 540 1560"); time.sleep(3); fight("pull")
    def cards():
        start("2027-01-07", "young", prefs={"cardTime": True}); shell("input tap 540 1560"); time.sleep(5)
        for t in range(16):
            dx, dy = [(260, 0), (0, 260), (-260, 0), (0, -260)][t % 4]
            shell(f"input swipe 540 1130 {540 + dx} {1130 + dy} 1200"); shot(f"cards-{t:02}")
    def event():
        for day, who, n in (("2027-01-13", "young", "elite"), ("2027-01-20", "veteran", "horde")):
            start(day, who); link("event", f"{n}-page"); shell("input tap 540 1700"); time.sleep(9); fight(n, 24)
    def raid():
        start("2027-01-07", "veteran"); link("open/coop", "coop-veteran", 6)
        if walk.tap_text("Go", W, H): time.sleep(9); fight("allies", 12)
    for fn in (pages, pull, cards, event, raid): part(fn)
    n = len(os.listdir(OUT)); print("pictures:", n); sys.exit(0 if n > 40 else 1)


main()
