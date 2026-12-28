#!/usr/bin/env python3
"""Temporary (never merged): Kevin's phone test of 1.3.3 on a test phone, offline. Usage: MODE PACKAGE OUT SAVES APK [OLD_APK]"""
import importlib.util, io, json, os, re, subprocess, sys, time, urllib.request
here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("walk", os.path.join(here, "trash-pull-calendar-walk.py"))
walk = importlib.util.module_from_spec(spec); spec.loader.exec_module(walk)
from PIL import Image
shell, adb, texts = walk.shell, walk.adb, walk.texts
MODE, PKG, OUT, SAVES, APK = sys.argv[1:6]
OLD = sys.argv[6] if len(sys.argv) > 6 else None
os.makedirs(OUT, exist_ok=True)
saves = json.load(open(SAVES)); W, H = 1080, 1920
DB = f"/data/data/{PKG}/databases/RKStorage"
LOG = open(os.path.join(OUT, "results.txt"), "a")
def say(*a):
    line = " ".join(str(x) for x in a); print(line, flush=True); LOG.write(line + "\n"); LOG.flush()
def shot(name):
    raw = subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True, timeout=60).stdout
    try: Image.open(io.BytesIO(raw)).convert("RGB").save(os.path.join(OUT, f"{name}.jpg"), quality=88); print("shot", name, flush=True)
    except Exception as e: print("no picture", name, e, flush=True)
def film(name, seconds, do):
    shell("rm -f /sdcard/m.mp4")
    p = subprocess.Popen(["adb", "shell", f"screenrecord --size 540x960 --bit-rate 5000000 --time-limit {seconds} /sdcard/m.mp4"]); time.sleep(1.2)
    t = time.time(); do(); say(f"film {name}: moves took {time.time() - t:.1f} s of {seconds}")
    p.wait(timeout=seconds + 60); time.sleep(1); adb("pull", "/sdcard/m.mp4", os.path.join(OUT, f"{name}.mp4"))
def tap(x, y, wait=0): shell(f"input tap {x} {y}"); time.sleep(wait)
def launch(wait=14): shell(f"monkey -p {PKG} -c android.intent.category.LAUNCHER 1"); time.sleep(wait)
def stored(): return shell(f"sqlite3 {DB} \"select key || '=' || value from catalystLocalStorage where key in ('trashpull.campaign.v1','trashpull.account.v1') order by key\"").strip()
def put(who, prefs=None, whatsnew="99.0.0"):
    shell(f"am force-stop {PKG}"); time.sleep(1)
    day = shell("date +%Y-%m-%d").strip()
    s = {k: (json.loads(v) if isinstance(v, str) else json.loads(json.dumps(v))) for k, v in saves[who].items()}
    a = s["trashpull.account.v1"]; a["calendar"] = {"claimed": 1, "last": day}; a["signIn"] = {"last": day, "streak": 1, "best": 1, "paid": []}
    s.update({"trashpull.whatsnew.v1": whatsnew, "trashpull.opened.v1": ["raid_roost", "arsenal", "codex", "raid_crown", "raid_court", "keys"], "guilded.play.prefs": {"crowd": "full", "calm": False, "cardTime": False, "slow": False, **(prefs or {})}})
    walk.put_save(PKG, s)
    shell(f"sqlite3 {DB} \"INSERT OR REPLACE INTO catalystLocalStorage VALUES ('guilded.mobile.lang', 'en');\"")
    owner = shell(f"stat -c %U /data/data/{PKG}").strip(); shell(f"chown {owner}:{owner} {DB}*; restorecon -R /data/data/{PKG}/databases")
def alive(where):
    if not walk.smoke.alive(PKG): say(f"FAILED {where}: the game is not running"); return False
    return True
def swipe(t, y=1130, reach=230, ms=900):
    dx, dy = [(reach, 0), (0, reach), (-reach, 0), (0, -reach)][t % 4]
    shell(f"input swipe 540 {y} {540 + dx} {y + dy} {ms}")
def animations(on):
    for s in ("window_animation_scale", "transition_animation_scale", "animator_duration_scale"): shell(f"settings put global {s} {int(on)}")
def version(): return " ".join(re.findall(r"version(?:Name|Code)=\S+", shell(f"dumpsys package {PKG}"))[:2])
def offline():
    for _ in range(12):
        adb("root", check=False); time.sleep(5); adb("wait-for-device", check=False)
        if "uid=0" in shell("id"): break
    shell("svc wifi disable; svc data disable; settings put global airplane_mode_on 1; settings put global auto_time 0; setprop persist.sys.timezone America/Toronto")
    for tool in ("iptables", "ip6tables"):
        shell(f"{tool} -I OUTPUT ! -o lo -p tcp -m multiport --dports 80,443 -j REJECT; {tool} -I OUTPUT ! -o lo -p udp --dport 53 -j REJECT; {tool} -I OUTPUT ! -o lo -p udp --dport 443 -j REJECT")
    out = shell("ping -c 1 -W 3 1.1.1.1; toybox nc -w 3 1.1.1.1 443 </dev/null && echo OPEN").strip()
    say("offline check:", out.splitlines()[-1] if out else "no answer")
    if "OPEN" in out or "1 received" in out: say("::error::the test phone is online: stopping before the game starts"); sys.exit(2)
def part(fn):
    try: say("---", fn.__name__); fn()
    except Exception as e: say("PROBLEM", fn.__name__, repr(e))
def crashes():
    log = adb("logcat", "-d", "-v", "threadtime", check=False); open(os.path.join(OUT, "logcat.txt"), "w").write(log)
    ours = [l for l in log.splitlines() if walk.smoke.CRASH.search(l) and (PKG in l or re.search(r"AndroidRuntime|ReactNative|ReactNativeJS", l))]
    say("crashes in the phone's log:", len(ours)); [say("  ", l[:220]) for l in ours[:15]]

def update():
    """a tester's phone: 1.3.2 with a played save, then 1.3.3 over it"""
    adb("install", "-r", "-g", OLD); say("installed", version()); launch(25); put("veteran", whatsnew="1.3.2"); launch(); shot("update-1-before")
    shell(f"am force-stop {PKG}"); before = stored()
    adb("install", "-r", "-g", APK); say("updated to", version()); after = stored()
    say("the save is the same after the update:", before == after and len(before) > 100, len(before), "characters"); launch(16); shot("update-2-after"); alive("update")
def menus():
    animations(True); put("veteran"); launch(); shot("menu-home")
    seen = texts(); say("home:", " | ".join(f"{t}@{x},{y}" for t, x, y in seen[:40]))
    def tabs():
        for x in (116, 324, 540, 752): tap(x, 1740, 3.2); tap(80, 140, 2.4)
    film("menus-tabs", 28, tabs)
    for page in ("season", "codex", "settings", "campaign", "world", "daily", "endless", "coop"):
        shell(f"am force-stop {PKG}") if page == "campaign" else None
        if page == "campaign": launch()
        shell(f"am start -a android.intent.action.VIEW -d trashpull://open/{page} {PKG}"); time.sleep(5); shot(f"menu-{page}")
        got = [t for t, _, _ in texts()]; say(f"page {page}:", "BROKEN" if any(walk.BROKEN in t for t in got) else "opens", "|", " | ".join(got[:14])); alive(page)
    def pages():
        for page in ("season", "codex", "settings"):
            shell(f"am start -a android.intent.action.VIEW -d trashpull://open/{page} {PKG}"); time.sleep(3.4); tap(80, 140, 2.2)
    film("menus-pages", 26, pages)
def settings():
    shell(f"am start -a android.intent.action.VIEW -d trashpull://open/settings {PKG}"); time.sleep(5); every = []
    for n in range(7):
        got = texts(); every += [t for t, _, _ in got if t not in every]; shot(f"settings-{n}")
        shell("input swipe 540 1500 540 700 500"); time.sleep(1.5)
    say("settings says:", " | ".join(every)); low = " | ".join(every).lower()
    for want in ("google play games", "sign in to play games", "remove ads", "dragonfire"): say(f"  '{want}' is there:", want in low)
def solo():
    animations(True); shell("cmd media_session volume --stream 3 --set 13")
    put("young"); launch(); shot("fight-0-home")
    button = next(((x, y) for t, x, y in texts() if t.startswith("PULL!")), (540, 1560))
    rec = subprocess.Popen(["parec", "-d", "rec.monitor", "--file-format=wav", "--rate=44100", "--channels=2", os.path.join(OUT, "fight.wav")]) if os.environ.get("SOUND") else None
    def one():
        tap(*button)
        for t in range(24):
            swipe(t); tap(960, 1690)
            if t % 3 == 2: tap(540, 1290)
            if t in (3, 11, 19): say("sound tracks playing:", len(re.findall(r"state:started", shell("dumpsys audio"))))
    film("fight-solo", 40, one)
    if rec: rec.terminate()
    alive("solo fight"); shot("fight-1-after")
    say("frames:", " ".join(shell(f"dumpsys gfxinfo {PKG} | grep -E 'Total frames|Janky frames|50th|90th|99th'").split()))
def win():
    animations(True); put("veteran"); launch()
    button = next(((x, y) for t, x, y in texts() if t.startswith("PULL!")), (540, 1560)); tap(*button, 4); began = time.time(); ended = None
    for t in range(130):
        swipe(t, ms=1200); tap(960, 1690)
        if t % 2: tap(540, 1290)
        if t in (4, 14, 24): shot(f"win-fight-{t}")
        if t > 8 and t % 3 == 0:
            ended = next(((s, x, y) for s, x, y in texts() if s in walk.RESULT), None)
            if ended: break
        if not alive("win"): return
    say("result button:", ended and ended[0], f"after {time.time() - began:.0f} s"); time.sleep(1); shot("win-1-result"); time.sleep(3); shot("win-2-result")
    say("result says:", " | ".join(t for t, _, _ in texts()))
    if ended:
        tap(ended[1], ended[2], 5); shot("win-3-next-fight"); alive("next fight")
def background():
    shell("input keyevent KEYCODE_HOME"); time.sleep(5); launch(6); shot("back-from-background"); alive("back from the background")

def state(): return json.loads(urllib.request.urlopen("http://127.0.0.1:8778/state", timeout=5).read())
def coop():
    adb("install", "-r", "-g", APK); adb("reverse", "tcp:8777", "tcp:8777"); say("installed", version()); launch(25); animations(True); put("young"); launch()
    shell(f"am start -a android.intent.action.VIEW -d trashpull://open/coop {PKG}"); time.sleep(6); shot("coop-1-page")
    say("co-op page:", " | ".join(t for t, _, _ in texts()))
    if not walk.tap_text("Make a party", W, H, 8): say("PROBLEM: no 'Make a party' button read")
    time.sleep(6); shot("coop-2-party"); say("room:", state()["room"], "|", " | ".join(t for t, _, _ in texts())[:400])
    for _ in range(3):
        walk.tap_text("Start the run", W, H, 14); time.sleep(5)
        if state()["phase"]: break
    say("fight:", state()); hands = 0; up = False; t0 = time.time(); step = 0
    p = subprocess.Popen(["adb", "shell", "screenrecord --size 540x960 --bit-rate 5000000 --time-limit 150 /sdcard/c.mp4"])
    while time.time() - t0 < 170:
        s = state()
        if s["phase"] != "play": say("fight ended:", s); break
        if s["phone"]["offers"] and not up:
            up = True; hands += 1; say(f"hand {hands}: cards are up, shield {s['phone']['guard']} at {s['perSecond']:.1f} steps a second")
            shot(f"coop-cards-{hands}-a")
            if hands % 3 == 0: tap(540, 1290); time.sleep(0.4); say("  tapped a card:", state()["phone"])
            else: shot(f"coop-cards-{hands}-b")
            continue
        if not s["phone"]["offers"]: up = False
        if s["partner"]["guard"] and step % 2 == 0 and hands: shot(f"coop-partner-{step}")
        swipe(step, ms=350); step += 1
        if step % 5 == 0: tap(960, 1690)
        if not walk.smoke.alive(PKG): say("FAILED co-op: the game is not running"); break
    p.wait(timeout=200); adb("pull", "/sdcard/c.mp4", os.path.join(OUT, "coop.mp4")); shot("coop-9-end"); say("end:", state())

def opening():
    """how long a fight shows an empty arena before its first picture, with nothing else running on this machine"""
    animations(True); put("young"); launch(20)
    for n in range(1, 5):
        button = next(((x, y) for t, x, y in texts() if t.startswith("PULL!")), (540, 1560))
        shell(f"input tap {button[0]} {button[1]}"); t0 = time.time(); seen = []
        while time.time() - t0 < 9:
            raw = subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True, timeout=60).stdout; at = time.time() - t0
            img = Image.open(io.BytesIO(raw)).convert("RGB"); mid = img.crop((100, 400, 980, 1150)).resize((40, 40)); px = list(mid.getdata())
            green = sum(1 for r, g, b in px if g > r and g > b and g > 35) / len(px); dark = sum(1 for p in px if max(p) < 26) / len(px)
            seen.append((round(at, 1), "fight" if green > 0.4 else "black" if dark > 0.9 else "other"))
            if seen[-1][1] == "fight": break
        say(f"fight {n} opened in {seen[-1][0]} s:", seen)
        shell(f"input keyevent KEYCODE_BACK"); time.sleep(2); walk.tap_text("Leave the fight", W, H, 1); time.sleep(3)
        shell(f"am start -a android.intent.action.VIEW -d trashpull://open/settings {PKG}"); time.sleep(3); shell("input keyevent KEYCODE_BACK"); time.sleep(4); shot(f"opening-{n}-home")
def sound():
    animations(True); shell("cmd media_session volume --stream 3 --set 15; media volume --stream 3 --set 15"); put("young"); launch(6)
    time.sleep(8); t0 = time.time(); tap(540, 1560)
    for t in range(26):
        swipe(t, ms=700); tap(960, 1690)
        if t % 3 == 2: tap(540, 1290)
    say("fight sound from 8 s to", round(time.time() - t0 + 8), "s after the game opened")
def winning():
    saves["veteran"] = json.loads(json.dumps(saves["veteran"])); a = saves["veteran"]["trashpull.account.v1"]; a = json.loads(a) if isinstance(a, str) else a
    a["hall"] = {"vigor": 5, "might": 5, "insight": 5, "greed": 5, "celerity": 5, "keen_eye": 5, "fleet": 3, "reach": 3, "mending": 3, "breadth": 3, "second_look": 2}; saves["veteran"]["trashpull.account.v1"] = a
    for who in ("veteran", "young"):
        # a much stronger hero in the same looks: only the numbers on the gear change, so the script can live to the win screen
        c = saves[who]["trashpull.campaign.v1"]; c = json.loads(c) if isinstance(c, str) else c
        for h in c["heroes"].values(): h["gear"]["chest"]["stats"] = {"stamina": 6000, "power": 900}
        saves[who]["trashpull.campaign.v1"] = c
    animations(False)
    for go, who in enumerate(("veteran", "young", "veteran", "young", "veteran"), 1):
        put(who); launch(); button = next(((x, y) for t, x, y in texts() if t.startswith("PULL!")), (540, 1560)); tap(*button, 3); ended = None
        for t in range(150):
            # wide loops, so the red circles are left before they fill up
            swipe(t // 2, reach=300, ms=700); tap(960, 1690)
            if t % 2: tap(540, 1290)
            if t > 20 and t % 6 == 0:
                ended = next(((s, x, y) for s, x, y in texts() if s in walk.RESULT), None)
                if ended: break
        time.sleep(2); shot(f"win-{go}-{who}"); got = []; [got.append(t) for t, _, _ in texts() if t not in got]; say(f"try {go} ({who}):", " | ".join(got)[:300]); alive("win")
        if ended and ended[0] == "NEXT PULL!":
            time.sleep(2); shot(f"win-{go}-{who}-later"); tap(ended[1], ended[2], 6); shot(f"win-{go}-next"); say("WON; the next fight opened:", not any(t in walk.RESULT for t, _, _ in texts())); return

def allies():
    """the main pages one after the other from the bar at the bottom, then a dungeon with two AI allies, filmed"""
    animations(True); put("young"); launch(20); shot("page-home")
    # the bar at the bottom, by its place: a page whose hero floats never gives its words
    NAV = {"Heroes": 108, "Road": 324, "Fights": 540, "Hall": 756, "Friends": 972}
    for name in ("Fights", "Heroes", "Road", "Hall", "Friends", "Fights"):
        tap(NAV[name], 1790, 5); shot(f"page-{name.lower()}")
    shell("input swipe 540 1400 540 500 500"); time.sleep(2); shot("page-fights-down")
    shell("input keyevent KEYCODE_BACK"); time.sleep(4); shot("page-back-home")
    tap(NAV["Hall"], 1790, 5); shell("input keyevent KEYCODE_BACK"); time.sleep(4); shot("page-hall-back"); alive("pages")
    saves["young"] = json.loads(json.dumps(saves["young"])); c = saves["young"]["trashpull.campaign.v1"]; c = json.loads(c) if isinstance(c, str) else c
    c["heroes"]["mage"]["level"] = 14; c["heroes"]["mage"]["gear"]["chest"]["stats"] = {"stamina": 900, "power": 20}; saves["young"]["trashpull.campaign.v1"] = c
    put("young"); launch(18); shell(f"am start -a android.intent.action.VIEW -d trashpull://open/coop {PKG}"); time.sleep(6); shot("page-coop")
    if not walk.tap_text("Go", W, H, 1): say("PROBLEM: no Go button read")
    def play():
        for t in range(52):
            swipe(t // 2, ms=800)
            if t % 3 == 2: tap(540, 1290)
    film("allies", 75, play); shot("allies-late"); say("on screen:", " | ".join(t for t, _, _ in texts())[:300]); alive("allies")
    say(shell(f"dumpsys gfxinfo {PKG} | grep -E 'Total frames|Janky|percentile' | head -8"))

def stick():
    """the thumb holds the stick while another finger presses the PULL, five times; then the other way round"""
    animations(True); put("young"); launch(20); shot("stick-0-home")
    adb("push", "tf/classes.dex", "/data/local/tmp/tf.dex")
    button = next(((x, y) for t, x, y in texts() if t.startswith("PULL!")), (540, 1560))
    def one():
        tap(*button); time.sleep(3)
        p = subprocess.Popen(["adb", "shell", "CLASSPATH=/data/local/tmp/tf.dex app_process /system/bin TwoFingers"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        for line in p.stdout:
            line = line.strip(); say("  fingers:", line)
            if line.startswith("SHOT "): shot("stick-" + line[5:])
        p.wait()
    film("stick", 60, one); alive("stick"); shot("stick-9-end")

offline(); adb("logcat", "-c"); shell("wm size 1080x1920; wm density 420")
if MODE == "solo":
    for fn in (update, menus, settings, solo, win, background): part(fn)
elif MODE == "stick":
    adb("install", "-r", "-g", APK); say("installed", version()); launch(25); part(stick)
elif MODE == "allies":
    adb("install", "-r", "-g", APK); say("installed", version()); launch(25); part(allies)
elif MODE == "again":
    adb("install", "-r", "-g", APK); say("installed", version()); launch(25)
    part({"sound": sound}.get(os.environ.get("ONLY"), winning))
else: part(coop)
crashes()
