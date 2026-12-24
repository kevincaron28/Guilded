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
    ("2027-01-20", "veteran", "The Great Pull", True),  # two weeks in: fourteen headliners open
    ("2027-01-30", "veteran", "Horde Weeks", False),
    ("2027-02-12", "veteran", "Frostfall", False),
    ("2027-02-26", "veteran", "The Frost Crypt", True),
    ("2027-03-12", "veteran", None, False),             # Tidebreak: its banner opens co-op
    ("2027-03-25", "veteran", None, False),             # the Key Cup: its banner opens the campaign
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
    img.save(buf, "JPEG", quality=72)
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
        text = json.dumps(value, separators=(",", ":")).replace("'", "''")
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


def tap_text(want, tries=3):
    for _ in range(tries):
        for label, x, y in texts():
            if label == want:
                shell(f"input tap {x} {y}")
                return True
        time.sleep(2)
    return False


def main():
    pkg, out, saves_path = sys.argv[1:4]
    with open(saves_path) as f:
        saves = json.load(f)
    size = re.search(r"(\d+)x(\d+)", shell("wm size"))
    w, h = (int(size.group(1)), int(size.group(2))) if size else (1080, 2400)
    adb("root", check=False)
    time.sleep(3)
    adb("wait-for-device")
    if "uid=0" not in shell("id"):
        print("::error::adb root is not available on this image")
        sys.exit(1)
    shell("svc wifi disable; svc data disable; settings put global airplane_mode_on 1; settings put global auto_time 0; setprop persist.sys.timezone America/Toronto")
    adb("logcat", "-c")
    problems = []
    for day, who, event, fight in DAYS:
        print(f"--- {day} ({who})")
        shell(f"am force-stop {pkg}")
        shell(f"date {day[5:7]}{day[8:10]}1200{day[:4]}.00", check=False)
        print("  clock: " + shell("date").strip())
        put_save(pkg, saves[who])
        shell(f"monkey -p {pkg} -c android.intent.category.LAUNCHER 1")
        time.sleep(14)
        shot(out, f"cal-{day}-hub", width=420)
        shell(f"input swipe {w // 2} {int(h * 0.75)} {w // 2} {int(h * 0.3)} 400")
        time.sleep(2)
        shot(out, f"cal-{day}-hub2", width=300)
        if event:
            shell(f"am start -a android.intent.action.VIEW -d trashpull://event {pkg}")
            time.sleep(6)
            shot(out, f"cal-{day}-event", width=420)
            seen = [t for t, _, _ in texts()]
            print("  on screen: " + " | ".join(seen[:70]))
            if not any(event in t for t in seen):
                problems.append(f"{day}: the event page does not say {event}")
            if fight:
                started = tap_text("Fight") or tap_text("Start") or tap_text("Enter the crypt")
                if not started:
                    problems.append(f"{day}: no Fight button")
                time.sleep(12)
                # a slow circle with one thumb, so the hero kites the horde, with a tap on the middle card at each level-up
                for turn in range(14):
                    dx, dy = [(260, 0), (0, 260), (-260, 0), (0, -260)][turn % 4]
                    shell(f"input swipe {w // 2} {int(h * 0.7)} {w // 2 + dx} {int(h * 0.7) + dy} 2200")
                    shell(f"input tap {w // 2} {int(h * 0.5)}")
                    if turn in (4, 9, 13):
                        shot(out, f"cal-{day}-fight{turn}", width=420)
            else:
                shell(f"input swipe {w // 2} {int(h * 0.75)} {w // 2} {int(h * 0.25)} 400")
                time.sleep(2)
                shot(out, f"cal-{day}-event2", width=300)
        if not smoke.alive(pkg):
            problems.append(f"{day}: the game is not running any more")
    log = adb("logcat", "-d", "-v", "threadtime", check=False)
    with open(os.path.join(out, "calendar-logcat.txt"), "w") as f:
        f.write(log)
    ours = [l for l in log.splitlines() if smoke.CRASH.search(l) and (pkg in l or re.search(r"AndroidRuntime|ReactNative|ReactNativeJS", l))]
    if ours:
        problems.append("crash or R8 symptom in logcat:\n  " + "\n  ".join(ours[:40]))
    if problems:
        print("CALENDAR WALK FAILED:\n" + "\n".join(problems))
        sys.exit(1)
    print("CALENDAR WALK PASSED")


if __name__ == "__main__":
    main()
