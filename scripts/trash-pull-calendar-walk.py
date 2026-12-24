#!/usr/bin/env python3
"""Trash Pull's calendar on an emulator: the installed release build, opened on the days things happen.

For each day it stops the game, sets the emulator's clock (network off, so the website's time does not correct it back,
which is also how an offline phone behaves), puts a prepared save on it (trash-pull-walk-save.json), opens the hub and the
live event (trashpull://event), and on the launch event's days starts a headliner fight and plays it for a while. It fails on
a crash or an event that does not show. Screenshots go to OUT_DIR; the ones worth reading are printed in the log as well.

Usage: trash-pull-calendar-walk.py PACKAGE OUT_DIR SAVES_JSON
Needs a google_apis emulator image (adb root).
"""
import base64
import io
import json
import os
import re
import subprocess
import sys
import time
import importlib.util

here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("android_smoke", os.path.join(here, "android-smoke.py"))
smoke = importlib.util.module_from_spec(spec)
spec.loader.exec_module(smoke)
adb = smoke.adb

# day, save, what the live event's page must say (None: no event page of its own), start a fight there
DAYS = [
    ("2027-01-03", "young", "The Great Pull", False),   # a few days before the launch event: its banner says when
    ("2027-01-07", "young", "The Great Pull", True),    # launch day, a new player's level 5 mage
    ("2027-01-12", "young", "The Great Pull", True),    # the same on a common phone size
    ("2027-01-20", "veteran", "The Great Pull", True),  # two weeks in: fourteen headliners open
    ("2027-01-30", "veteran", "Horde Weeks", False),
    ("2027-02-12", "veteran", "Frostfall", False),
    ("2027-02-26", "veteran", "The Frost Crypt", True),
    ("2027-03-12", "veteran", None, False),             # Tidebreak: its banner opens co-op
    ("2027-03-25", "veteran", None, False),             # the Key Cup: its banner opens the campaign
    ("2027-04-22", "veteran", "Ember Night", True),     # the Season of Embers' event
]


def shot(out, name, width=0):
    """A screenshot; with a width, also printed in the log as a JPEG that wide (see android-smoke.py print_thumbnail)."""
    smoke.shot(out, name)
    if not width:
        return
    try:
        from PIL import Image
    except ImportError:
        return
    img = Image.open(os.path.join(out, f"{name}.png")).convert("RGB")
    img.thumbnail((width, width * 3))
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=82 if width > 420 else 72)
    data = base64.b64encode(buf.getvalue()).decode()
    print(f"THUMB-BEGIN {name}.png")
    for i in range(0, len(data), 4000):
        print("THUMB " + data[i:i + 4000])
    print("THUMB-END")


def shell(cmd, check=False):
    return adb("shell", cmd, check=check)


def put_save(pkg, saves):
    db = f"/data/data/{pkg}/databases/RKStorage"
    lines = ["CREATE TABLE IF NOT EXISTS catalystLocalStorage (key TEXT PRIMARY KEY, value TEXT NOT NULL);", "DELETE FROM catalystLocalStorage WHERE key LIKE 'trashpull.%';"]
    for key, value in saves.items():
        text = (value if isinstance(value, str) else json.dumps(value, separators=(",", ":"))).replace("'", "''")
        lines.append(f"INSERT OR REPLACE INTO catalystLocalStorage VALUES ('{key}', '{text}');")
    path = "/tmp/trash-pull-save.sql"
    with open(path, "w") as f:
        f.write("\n".join(lines))
    adb("push", path, "/data/local/tmp/save.sql")
    shell(f"sqlite3 {db} < /data/local/tmp/save.sql", check=True)
    owner = shell(f"stat -c %U /data/data/{pkg}").strip()
    shell(f"chown {owner}:{owner} {db}*; restorecon -R /data/data/{pkg}/databases")
    print("  save: " + shell(f"sqlite3 {db} \"select key, length(value) from catalystLocalStorage where key like 'trashpull.%'\"").strip().replace("\n", " "))


def texts():
    adb("shell", "rm", "-f", "/sdcard/ui.xml", check=False)
    msg = adb("shell", "uiautomator", "dump", "/sdcard/ui.xml", check=False)
    xml = adb("shell", "cat", "/sdcard/ui.xml", check=False)
    found = []
    for m in re.finditer(r"<node [^>]*>", xml):
        n = m.group(0)
        get = lambda k: (re.search(rf'{k}="([^"]*)"', n) or [None, ""])[1].replace("&amp;", "&").replace("&apos;", "'").replace("&#39;", "'")
        label = get("text") or get("content-desc")
        b = re.match(r"\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]", get("bounds"))
        if label and b:
            x1, y1, x2, y2 = map(int, b.groups())
            found.append((label, (x1 + x2) // 2, (y1 + y2) // 2))
    if not found:
        print("  (no readable screen: " + msg.strip()[:120] + ")")
    return found


def brightness():
    """How light the middle of the screen is (0 to 255); the level-up cards lie on a much darker screen than the fight."""
    try:
        from PIL import Image
        raw = subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True, timeout=60).stdout
        img = Image.open(io.BytesIO(raw)).convert("L")
        w, h = img.size
        band = img.crop((0, int(h * 0.1), int(w * 0.08), int(h * 0.75))).resize((8, 64))
        return sum(band.getdata()) / (8 * 64)
    except Exception:  # no Pillow, or a broken frame: no card picture, nothing else
        return None


def tap_text(want, w, h, tries=4):
    """Taps the first button with this label that is clear of the bottom edge, scrolling down a little until there is one."""
    for _ in range(tries):
        for label, x, y in texts():
            if label == want and h * 0.08 < y < h * 0.88:
                shell(f"input tap {x} {y}")
                return True
        shell(f"input swipe {w // 2} {int(h * 0.7)} {w // 2} {int(h * 0.45)} 400")
        time.sleep(2)
    return False


def in_fight():
    """A fight fills the screen: neither the event page's words nor its buttons are left on it."""
    return not any(t in ("‹ Back", "PRIZES", "Fight", "Enter the crypt", "Go", BROKEN) for t, _, _ in texts())


# every page of the game: the link that opens it and words that are on it (any one of them). A page with a running clock cannot be
# read (uiautomator waits for it to stand still), so it only counts as broken when the error screen, which is still, is there.
PAGES = [
    ("campaign", ["Brightvale", "Harrowfields", "Cinderdeep", "Blightmarch", "Your characters"]),
    ("coop", ["Play with AI allies", "PLAY WITH AI ALLIES"]),
    ("daily", ["Daily run", "DAILY DUNGEON RUN", "CHOOSE YOUR CLASS", "Practice"]),
    ("endless", ["Endless Horde"]),
    ("season", ["Season of Frost"]),
    ("codex", ["Codex"]),
    ("world", ["World board", "WORLD BOARD", "Friends", "Today's best runs"]),
    ("friends", ["Friends"]),
    ("settings", ["Settings", "SETTINGS", "Language", "LANGUAGE"]),
]
BROKEN = "Something went wrong"


def open_every_page(pkg, out, problems):
    """Opens each page by its link and reads it: a page that stops shows the error screen, which no crash log tells."""
    for page, words in PAGES:
        shell(f"am start -a android.intent.action.VIEW -d trashpull://open/{page} {pkg}")
        time.sleep(5)
        seen = [t for t, _, _ in texts()]
        shot(out, f"page-{page}", width=420)
        print(f"  page {page}: " + (" | ".join(seen[:25]) or "(not readable)"))
        if any(BROKEN in t for t in seen):
            problems.append(f"page {page}: it stops with \"{BROKEN}\"")
        elif (seen or page == "coop") and not any(w in t for w in words for t in seen):
            problems.append(f"page {page}: none of {words} is on the screen")
        if not smoke.alive(pkg):
            problems.append(f"page {page}: the game is not running any more")
            return


def claim_gifts(day, out, problems, width):
    """The sign-in gifts open by themselves on the hub: takes them, and leaves the hub clear for what follows. The confetti keeps
    the hub moving, so the sheet cannot always be read: only a sheet that is read without its button counts as a problem."""
    seen = texts()
    button = next(((x, y) for t, x, y in seen if t == "Claim today's gifts"), None)
    if button:
        shell(f"input tap {button[0]} {button[1]}")
        time.sleep(3)
        shot(out, f"cal-{day}-gifts", width=width)
    elif any(t == "Daily gifts" for t, _, _ in seen):
        problems.append(f"{day}: the daily gifts have no button")
    else:
        print("  gifts: not readable, closed")
    shell("input keyevent KEYCODE_BACK")
    time.sleep(1)


def ally_fight(pkg, out, problems):
    """Co-op with AI allies, the part of it one phone can play: the first fight on the list, for a few seconds."""
    shell(f"am start -a android.intent.action.VIEW -d trashpull://open/coop {pkg}")
    time.sleep(4)
    size = re.findall(r"(\d+)x(\d+)", shell("wm size"))[-1]
    w, h = int(size[0]), int(size[1])
    if not tap_text("Go", w, h):
        problems.append("co-op: no fight with AI allies to start")
        return
    time.sleep(10)
    if not in_fight():
        problems.append("co-op: the fight with AI allies did not start")
    shell(f"input swipe {w // 2} {int(h * 0.7)} {w // 2 + 200} {int(h * 0.7)} 2500")
    shot(out, "coop-allies", width=420)
    if any(BROKEN in t for t, _, _ in texts()) or not smoke.alive(pkg):
        problems.append("co-op: the fight with AI allies stopped")


RESULT = ("NEXT PULL!", "AGAIN", "REVENGE!")


def pull_fight(pkg, out, problems, w, h, width):
    """The home's PULL! button: the one-minute fight starts at once, is played to its end, and its big button starts the next."""
    button = next(((x, y) for t, x, y in texts() if t.startswith("PULL!")), (w // 2, int(h * 0.8)))
    shell(f"input tap {button[0]} {button[1]}")
    time.sleep(5)
    shot(out, "pull-0", width=width)
    began, ended = time.time(), None
    for turn in range(120):
        dx, dy = [(260, 0), (0, 260), (-260, 0), (0, -260)][turn % 4]
        shell(f"input swipe {w // 2} {int(h * 0.55)} {w // 2 + dx} {int(h * 0.55) + dy} 1500")
        shell(f"input tap {w // 2} {int(h * 0.45)}")
        if turn in (3, 7, 12, 18, 24, 30):
            shot(out, f"pull-{turn}", width=width)
        if turn > 8 and turn % 3 == 0:
            ended = next(((t, x, y) for t, x, y in texts() if t in RESULT), None)
            if ended:
                break
        if not smoke.alive(pkg):
            problems.append("the one-minute fight: the game is not running any more")
            return
    if not ended:
        problems.append("the one-minute fight did not come to its result")
        return
    print(f"  one-minute fight: {ended[0]} after {time.time() - began:.0f} s on this machine")
    shot(out, "pull-result", width=width)
    shell(f"input tap {ended[1]} {ended[2]}")
    time.sleep(5)
    shot(out, "pull-again", width=width)
    if any(t in RESULT for t, _, _ in texts()):
        problems.append("the result's big button did not start the next fight")


def day_start(pkg, saves, day, who):
    print(f"--- {day} ({who})", flush=True)
    shell("wm size 1080x1920; wm density 420"); time.sleep(3)
    shell(f"am force-stop {pkg}")
    shell(f"date {day[5:7]}{day[8:10]}1200{day[:4]}.00", check=False)
    put_save(pkg, {**saves[who], "trashpull.whatsnew.v1": "99.0.0"})
    shell(f"monkey -p {pkg} -c android.intent.category.LAUNCHER 1"); time.sleep(12)


def dbg():
    for l in adb("logcat", "-d", "-v", "time", check=False).splitlines():
        if re.search(r"TPDBG|ReactNativeJS|AndroidRuntime|FATAL|JSError|Not responding|ANR in", l):
            print("   LOG " + l[:400])
    adb("logcat", "-c", check=False)


def main():
    pkg, out, saves_path = sys.argv[1:4]
    part = os.environ.get("ART_PART", "fights")
    saves = json.load(open(saves_path))
    for _ in range(12):
        adb("root", check=False); time.sleep(5); adb("wait-for-device", check=False)
        if "uid=0" in shell("id"):
            break
    shell("svc wifi disable; svc data disable; settings put global airplane_mode_on 1; settings put global auto_time 0; setprop persist.sys.timezone America/Toronto")
    time.sleep(5); print("  network: " + shell("ping -c 1 -W 3 8.8.8.8 | tail -2").strip())  # off before the game is ever opened
    shell(f"monkey -p {pkg} -c android.intent.category.LAUNCHER 1"); time.sleep(25)
    adb("logcat", "-c"); w, h = 1080, 1920
    if part.startswith("fights"):
        # the one-minute fight again and again, lost and won: does its result always come?
        for n in range(9):
            day_start(pkg, saves, "2027-01-12", "young")
            claim_gifts("2027-01-12", out, [], 0)
            adb("logcat", "-c", check=False)
            button = next(((x, y) for t, x, y in texts() if t.startswith("PULL!")), (w // 2, int(h * 0.8)))
            shell(f"input tap {button[0]} {button[1]}"); time.sleep(5)
            began, ended = time.time(), None
            for turn in range(60):
                dx, dy = [(260, 0), (0, 260), (-260, 0), (0, -260)][turn % 4]
                shell(f"input swipe {w // 2} {int(h * 0.55)} {w // 2 + dx} {int(h * 0.55) + dy} 1500")
                shell(f"input tap {w // 2} {int(h * 0.45)}")
                if turn > 8 and turn % 3 == 0:
                    ended = next((t for t, _, _ in texts() if t in RESULT), None)
                    if ended:
                        break
                    if time.time() - began > 200:
                        break
            print(f"FIGHT {n}: {ended or 'STUCK'} after {time.time() - began:.0f} s", flush=True)
            shot(out, f"loop-{n}", width=420); dbg()
        return
    zones = {"court": ("The Sunken Court", ["Sir Coralmere, Knight of the Gate", "Queen Velassa the Tide-Crowned"]), "crown": ("The Hollow Crown", [0, -1]), "roost": ("Obsidra's Roost", [0, -1])}
    for zone, (chip, bosses) in zones.items():
        for b, boss in enumerate(bosses):
            day_start(pkg, saves, "2027-03-12", "veteran")
            claim_gifts("2027-03-12", out, [], 0)
            shell(f"am start -a android.intent.action.VIEW -d trashpull://open/coop {pkg}"); time.sleep(5)
            for t, x, y in texts():
                if t == chip:
                    shell(f"input tap {x} {y}"); break
            time.sleep(2)
            for _ in range(3):
                seen = texts(); gos = [(x, y) for t, x, y in seen if t == "Go" and y < h * 0.93]
                if isinstance(boss, str):
                    at = next((y for t, x, y in seen if t == boss), None)
                    go = min(gos, key=lambda p: abs(p[1] - at)) if at and gos else None
                else:
                    names = [(t, y) for t, x, y in seen if t not in ("Go",)]
                    go = gos[0 if boss == 0 else min(len(gos) - 1, 3)] if gos else None
                if go:
                    break
                shell(f"input swipe {w // 2} {int(h * 0.7)} {w // 2} {int(h * 0.5)} 400"); time.sleep(2)
            print(f"  {zone} {b}: go {go} " + " | ".join(t for t, _, _ in seen[:60]), flush=True)
            if not go:
                shot(out, f"raid-{zone}-{b}-nogo", width=420); continue
            shell(f"input tap {go[0]} {go[1]}"); time.sleep(8)
            for i in range(24):
                shell(f"input swipe {w // 2} {int(h * 0.7)} {w // 2 + [120, -120][i % 2]} {int(h * 0.7) + [60, -60][i // 2 % 2]} 700")
                shot(out, f"raid-{zone}-{b}-{i:02d}", width=420)
            dbg()


if __name__ == "__main__":
    main()
