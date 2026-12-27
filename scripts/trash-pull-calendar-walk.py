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


# Google measures this from 15 February 2027 (support.google.com/googleplay/android-developer/answer/18852573): the memory a game
# keeps for itself (RssAnon + VmSwap), at most 2.25 GB in use and 2 GB in the background on a 4 GB phone, the smallest it judges.
MEMORY_MB = {"in use": 2304, "in the background": 2048}


def memory(pkg, when, kind):
    """Prints the memory the game keeps for itself, and a warning above Google's limit. Never fails the walk: an emulator isn't a phone."""
    pid = (shell(f"pidof {pkg}").split() or [""])[0]
    kb = dict(re.findall(r"^(RssAnon|VmSwap):\s+(\d+) kB", shell(f"cat /proc/{pid}/status") if pid else "", re.M))
    if "RssAnon" not in kb:
        print(f"  memory {when}: can't be read")
        return
    mb = (int(kb["RssAnon"]) + int(kb.get("VmSwap", 0))) // 1024
    bitmaps = [l.strip() for l in shell(f"dumpsys meminfo {pkg}").splitlines() if "itmap" in l or l.strip().startswith(("Graphics:", "GL mtrack"))]
    print(f"  memory {when}: {mb} MB, {kind} (Google's limit {MEMORY_MB[kind]} MB)" + "".join("\n    " + re.sub(r"\s+", " ", l) for l in bitmaps[:4]))
    if mb > MEMORY_MB[kind]:
        print(f"::warning::{when}: the game keeps {mb} MB {kind}, over Google's {MEMORY_MB[kind]} MB")


def in_fight():
    """A fight fills the screen: neither the event page's words nor its buttons are left on it."""
    return not any(t in ("‹ Back", "PRIZES", "Fight", "Enter the crypt", "Go", BROKEN) for t, _, _ in texts())


def windows(pkg):
    """How many windows the game has open: a fight is one of its own over the page that started it."""
    return len(re.findall(r"Window #\d+ Window\{[^}]*" + re.escape(pkg), shell("dumpsys window windows")))


def start_headliner(pkg, w, h):
    """The event page's one big button ("Fight. <headliner>"), at the foot of its first screen. The page breathes, so it cannot always
    be read: then the button's own place. Returns whether a fight opened over the page."""
    before = windows(pkg)
    spot = next(((x, y) for t, x, y in texts() if t.startswith(("Fight. ", "Again. "))), None)
    # twice at most: the button waits for the game's own files the first time
    for x, y in [spot or (w // 2, int(h * 0.83)), (w // 2, int(h * 0.86))]:
        shell(f"input tap {x} {y}")
        time.sleep(6)
        if windows(pkg) > before:
            return True
    return False


# every page of the game: the link that opens it and words that are on it (any one of them). A page with a running clock cannot be
# read (uiautomator waits for it to stand still), so it only counts as broken when the error screen, which is still, is there.
PAGES = [
    ("campaign", ["The road", "Brightvale", "Harrowfields", "Cinderdeep", "Blightmarch", "Your characters"]),
    ("coop", ["Play with AI allies", "PLAY WITH AI ALLIES"]),
    ("daily", ["Today's crypt", "Practice", "Weekly crypt"]),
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
        elif (seen or page == "coop") and not any(w.lower() in t.lower() for w in words for t in seen):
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
    elif any(t.lower() == "daily gifts" for t, _, _ in seen):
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


def cards_dealt():
    """Whether the three level-up cards lie on the screen: each third of it is mostly the cards' own dark colours (on grass)."""
    try:
        from PIL import Image
        raw = subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True, timeout=60).stdout
        img = Image.open(io.BytesIO(raw)).convert("RGB").resize((270, 480))
    except Exception:  # no Pillow, or a broken frame
        return False
    for left in (12, 100, 188):
        box = img.crop((left, 262, left + 70, 372))
        own = [n for n, c in box.getcolors(70 * 110) if any(all(abs(c[i] - k[i]) <= 12 for i in range(3)) for k in ((26, 18, 30), (44, 28, 36), (66, 34, 6)))]
        if sum(own) < 0.4 * 70 * 110:
            return False
    return True


def cards_picture(pkg, out, day, w, h, width):
    """The level-up cards for a picture: a fight with "more card time" on (it stops until a card is tapped) and the whole crowd."""
    button = next(((x, y) for t, x, y in texts() if t.startswith("PULL!")), (w // 2, int(h * 0.8)))
    shell(f"input tap {button[0]} {button[1]}")
    time.sleep(5)
    for turn in range(16):
        dx, dy = [(260, 0), (0, 260), (-260, 0), (0, -260)][turn % 4]
        shell(f"input swipe {w // 2} {int(h * 0.55)} {w // 2 + dx} {int(h * 0.55) + dy} 1200")
        if turn in (1, 3):
            shot(out, f"crowd-{turn}", width=width)
        if cards_dealt():
            time.sleep(2)
            shot(out, f"levelup-{day}", width=width)
            print(f"  level-up cards: on the screen after {turn + 1} moves")
            return
    print("  level-up cards: not caught this time")


def main():
    pkg, out, saves_path = sys.argv[1:4]
    with open(saves_path) as f:
        saves = json.load(f)
    screen = re.search(r"(\d+)x(\d+)", shell("wm size"))
    small = (int(screen.group(1)), int(screen.group(2))) if screen else (720, 1280)
    # adb starts again as root, and on a slow machine it is not back within a few seconds: ask until it is, up to a minute
    for _ in range(12):
        said = adb("root", check=False).strip()
        time.sleep(5)
        adb("wait-for-device", check=False)
        if "uid=0" in shell("id"):
            break
        print("  waiting for adb root: " + (said or "no answer"))
    else:
        print("::error::adb root is not available on this image")
        sys.exit(1)
    shell("svc wifi disable; svc data disable; settings put global airplane_mode_on 1; settings put global auto_time 0; setprop persist.sys.timezone America/Toronto")
    adb("logcat", "-c")
    problems = []
    # a status bar without the emulator's icons, for pictures that can be used
    shell("settings put global sysui_demo_allowed 1")
    for day, who, event, fight in DAYS:
        # the launch days on the emulator's own small screen and a common phone size, the rest on the phone size
        big = day != "2027-01-07"
        w, h = (1080, 1920) if big else small
        full = 1080 if day in ("2027-01-12", "2027-01-20") else 420  # these two can be used as store pictures
        shell("wm size 1080x1920; wm density 420" if big else "wm size reset; wm density reset")
        time.sleep(3)
        print(f"--- {day} ({who})")
        shell(f"am force-stop {pkg}")
        shell(f"date {day[5:7]}{day[8:10]}1200{day[:4]}.00", check=False)
        print("  clock: " + shell("date").strip())
        # the first day shows the update's card on the hub, the others start with it closed
        put_save(pkg, saves[who] if day == DAYS[0][0] else {**saves[who], "trashpull.whatsnew.v1": "99.0.0"})
        shell(f"monkey -p {pkg} -c android.intent.category.LAUNCHER 1")
        time.sleep(14)
        for c in ("enter", "clock -e hhmm 0900", "battery -e level 100 -e plugged false", "network -e wifi show -e level 4", "notifications -e visible false"):
            shell(f"am broadcast -a com.android.systemui.demo -e command {c}")
        shot(out, f"cal-{day}-hub", width=full)
        claim_gifts(day, out, problems, 420)
        # the home once the sheet is closed: one painted screen, nothing to scroll
        shot(out, f"cal-{day}-hub2", width=max(300, full if full > 420 else 0))
        if day == "2027-01-12":
            # the class page, from the bar at the bottom of the home (Heroes), then a whole fight from the one big button
            shell(f"input tap {int(w * 0.1)} {int(h * 0.955)}")
            time.sleep(4)
            shot(out, f"cal-{day}-classes", width=full)
            shell("input keyevent KEYCODE_BACK")
            time.sleep(3)
            pull_fight(pkg, out, problems, w, h, full)
            shell(f"am force-stop {pkg}")
            put_save(pkg, {**saves[who], "trashpull.whatsnew.v1": "99.0.0", "guilded.play.prefs": {"crowd": "full", "calm": False, "cardTime": True, "slow": False}})
            shell(f"monkey -p {pkg} -c android.intent.category.LAUNCHER 1")
            time.sleep(12)
            claim_gifts(f"{day}-again", out, problems, 0)
            cards_picture(pkg, out, day, w, h, full)
            shell(f"am force-stop {pkg}")
            # the class page once more as a larger phone shows it, down to its Play button: this one is the store picture
            shell("wm density 350")
            put_save(pkg, {**saves[who], "trashpull.whatsnew.v1": "99.0.0"})
            shell(f"monkey -p {pkg} -c android.intent.category.LAUNCHER 1")
            time.sleep(12)
            claim_gifts(f"{day}-large", out, problems, 0)
            shell(f"input tap {int(w * 0.1)} {int(h * 0.955)}")
            time.sleep(4)
            shot(out, f"cal-{day}-classes-large", width=full)
            shell(f"am force-stop {pkg}")
            shell("wm density 420")
            put_save(pkg, {**saves[who], "trashpull.whatsnew.v1": "99.0.0", "guilded.play.prefs": {"crowd": "auto", "calm": False, "cardTime": False, "slow": False}})
            shell(f"monkey -p {pkg} -c android.intent.category.LAUNCHER 1")
            time.sleep(10)
        if day == "2027-02-26":
            # everything is open by now: each page once, and a co-op fight
            open_every_page(pkg, out, problems)
            ally_fight(pkg, out, problems)
            shell(f"am force-stop {pkg}")
            shell(f"monkey -p {pkg} -c android.intent.category.LAUNCHER 1")
            time.sleep(10)
        if event:
            shell(f"am start -a android.intent.action.VIEW -d trashpull://event {pkg}")
            time.sleep(6)
            shot(out, f"cal-{day}-event", width=full)
            seen = [t for t, _, _ in texts()]
            print("  on screen: " + " | ".join(seen[:70]))
            if any(BROKEN in t for t in seen):
                problems.append(f"{day}: the event page stops with \"{BROKEN}\"")
            if seen and not any(event.lower() in t.lower() for t in seen):
                problems.append(f"{day}: the event page does not say {event}")
            if fight:
                started = tap_text("Enter the crypt", w, h) if "Crypt" in event else start_headliner(pkg, w, h)
                if not started:
                    problems.append(f"{day}: no Fight button")
                time.sleep(8)
                if started and not in_fight():
                    problems.append(f"{day}: the fight did not start")
                # a slow circle with one thumb, so the hero kites the horde, with a tap on the middle card at each level-up
                lit, cards = brightness() if full > 420 else None, False
                for turn in range(22):
                    dx, dy = [(260, 0), (0, 260), (-260, 0), (0, -260)][turn % 4]
                    shell(f"input swipe {w // 2} {int(h * 0.7)} {w // 2 + dx} {int(h * 0.7) + dy} 2200")
                    if lit and not cards:
                        now = brightness()
                        if now is not None and now < lit * 0.6:
                            cards = True
                            time.sleep(1)
                            shot(out, f"cal-{day}-cards", width=full)
                    shell(f"input tap {w // 2} {int(h * 0.5)}")
                    if turn in (4, 10, 16, 21):
                        shot(out, f"cal-{day}-fight{turn}", width=full)
            else:
                shell(f"input swipe {w // 2} {int(h * 0.75)} {w // 2} {int(h * 0.25)} 400")
                time.sleep(2)
                shot(out, f"cal-{day}-event2", width=300)
        memory(pkg, f"{day}, at the end", "in use")
        if fight:
            shell("input keyevent KEYCODE_HOME")
            time.sleep(8)
            memory(pkg, f"{day}, after a fight", "in the background")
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
