#!/usr/bin/env python3
"""Temporary (never merged): the 1.3.5 store code gets the art update from Expo's real service, on a slow test phone. Usage: PACKAGE OUT SAVES APK"""
import importlib.util, io, json, os, re, subprocess, sys, time
here = os.path.dirname(os.path.abspath(__file__))
PKG, OUT, SAVES, APK = sys.argv[1:5]
sys.argv = ["x"]
spec = importlib.util.spec_from_file_location("walk", os.path.join(here, "trash-pull-calendar-walk.py"))
walk = importlib.util.module_from_spec(spec); spec.loader.exec_module(walk)
from PIL import Image, ImageStat
shell, adb, texts = walk.shell, walk.adb, walk.texts
os.makedirs(OUT, exist_ok=True); saves = json.load(open(SAVES)); W, H = 1080, 1920
DB = f"/data/data/{PKG}/databases/RKStorage"; LOG = open(os.path.join(OUT, "results.txt"), "a")
def say(*a):
    line = " ".join(str(x) for x in a); print(line, flush=True); LOG.write(line + "\n"); LOG.flush()
def grab():
    raw = subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True, timeout=60).stdout
    return Image.open(io.BytesIO(raw)).convert("RGB")
def shot(name):
    try: grab().save(os.path.join(OUT, f"{name}.jpg"), quality=88)
    except Exception as e: print("no picture", name, e, flush=True)
def tap(x, y, wait=0): shell(f"input tap {x} {y}"); time.sleep(wait)
def stop(): shell(f"am force-stop {PKG}"); time.sleep(1.5)
def alive(where):
    if not walk.smoke.alive(PKG): say(f"FAILED {where}: the game is not running"); return False
    return True
def root():
    for _ in range(12):
        adb("root", check=False); time.sleep(5); adb("wait-for-device", check=False)
        if "uid=0" in shell("id"): return
FW = "! -o lo -p tcp -m multiport --dports 80,443 -j REJECT", "! -o lo -p udp --dport 53 -j REJECT", "! -o lo -p udp --dport 443 -j REJECT"
def net(on, speed="full", delay="none"):
    for tool in ("iptables", "ip6tables"):
        for rule in FW: shell(f"while {tool} -D OUTPUT {rule} 2>/dev/null; do :; done")
        if not on:
            for rule in FW: shell(f"{tool} -I OUTPUT {rule}")
    if on:
        shell("cmd connectivity airplane-mode disable; svc wifi disable; svc data enable"); time.sleep(4)
        subprocess.run(["adb", "emu", "network", "speed", speed]); subprocess.run(["adb", "emu", "network", "delay", delay]); time.sleep(6)
        got = shell("curl -s -m 60 -o /dev/null -w '%{speed_download} bytes/s, first byte after %{time_starttransfer} s' https://raw.githubusercontent.com/facebook/react-native/main/yarn.lock").strip()
        say(f"network {speed}/{delay}:", got)
    else:
        shell("svc wifi disable; svc data disable; cmd connectivity airplane-mode enable"); time.sleep(2); say("network off")
def stored(): return shell(f"sqlite3 {DB} \"select key || '=' || value from catalystLocalStorage where key in ('trashpull.campaign.v1','trashpull.account.v1') order by key\"").strip()
def put(who, prefs=None):
    stop(); day = shell("date +%Y-%m-%d").strip()
    s = {k: (json.loads(v) if isinstance(v, str) else json.loads(json.dumps(v))) for k, v in saves[who].items()}
    a = s["trashpull.account.v1"]; a["calendar"] = {"claimed": 1, "last": day}; a["signIn"] = {"last": day, "streak": 1, "best": 1, "paid": []}
    s.update({"trashpull.whatsnew.v1": "99.0.0", "trashpull.opened.v1": ["raid_roost", "arsenal", "codex", "raid_crown", "raid_court", "keys"], "guilded.play.prefs": {"crowd": "full", "calm": False, "cardTime": False, "slow": False, **(prefs or {})}})
    walk.put_save(PKG, s); shell(f"sqlite3 {DB} \"INSERT OR REPLACE INTO catalystLocalStorage VALUES ('guilded.mobile.lang', 'en');\"")
    owner = shell(f"stat -c %U /data/data/{PKG}").strip(); shell(f"chown {owner}:{owner} {DB}*; restorecon -R /data/data/{PKG}/databases")
def updates():
    """what the phone's own update store holds: which code opened last, and the space taken"""
    f = shell(f"ls /data/data/{PKG}/files/.expo-internal/*.db 2>/dev/null | tail -1").strip()
    if not f: return "no update store yet"
    rows = shell(f"sqlite3 {f} \"select hex(id), status, datetime(last_accessed/1000,'unixepoch'), successful_launch_count, failed_launch_count, datetime(commit_time/1000,'unixepoch') from updates order by last_accessed desc\"").strip().replace("\n", " ; ")
    return f"{rows} | {shell(f'du -sk /data/data/{PKG}/files/.expo-internal | cut -f1').strip()} KB, {shell(f'ls /data/data/{PKG}/files/.expo-internal | wc -l').strip()} files"
def opening(name, seconds=25, film=True):
    """opens the game and times when the start page (spinner on plain dark) gives way to the hub"""
    adb("logcat", "-c"); p = None
    if film: shell("rm -f /sdcard/o.mp4"); p = subprocess.Popen(["adb", "shell", f"screenrecord --size 360x640 --bit-rate 2000000 --time-limit {seconds} /sdcard/o.mp4"]); time.sleep(1)
    t0 = time.time(); shell(f"am start -n {PKG}/.MainActivity >/dev/null"); seen = []; hub = None
    while time.time() - t0 < seconds:
        try: img = grab().resize((54, 96))
        except Exception: continue
        at = round(time.time() - t0, 1); rich = sum(ImageStat.Stat(img).stddev) / 3; seen.append((at, round(rich)))
        if rich > 34: hub = hub or at
        elif rich < 12: hub = None   # it went back to a plain page: the game restarted with the update
        time.sleep(0.3)
    if p: p.wait(timeout=60); adb("pull", "/sdcard/o.mp4", os.path.join(OUT, f"open-{name}.mp4"))
    shot(f"open-{name}"); log = adb("logcat", "-d", "-v", "time", check=False); open(os.path.join(OUT, f"log-{name}.txt"), "w").write("\n".join(l for l in log.splitlines() if re.search(r"expo|Updates|ReactNative|AndroidRuntime|FATAL|trashpull", l))[-200000:])
    say(f"OPEN {name}: hub on screen for good after {hub} s | picture richness {[r for _, r in seen][:40]}"); say("   ", updates()); alive(name); return hub
def frames(): return " ".join(shell(f"dumpsys gfxinfo {PKG} | grep -E 'Total frames|Janky frames:|50th|90th|95th|99th'").split())
def memory(): return " ".join(re.findall(r"TOTAL PSS:\s+\d+|Graphics:\s+\d+", shell(f"dumpsys meminfo {PKG}")))
def hub_speed(name):
    time.sleep(3); shell(f"dumpsys gfxinfo {PKG} reset >/dev/null"); time.sleep(15); say(f"SPEED {name} hub, 15 s:", frames(), "|", memory())
def fight(name, who="young", lose=False):
    """one campaign fight; its own frame counter is Skia's, so the phone's gfxinfo and the screen film tell the speed"""
    s = json.loads(json.dumps(saves[who])); put(who); shell(f"am start -n {PKG}/.MainActivity >/dev/null"); time.sleep(22)
    button = next(((x, y) for t, x, y in texts() if t.startswith("PULL!")), (540, 1560)); shell(f"dumpsys gfxinfo {PKG} reset >/dev/null")
    shell("rm -f /sdcard/f.mp4"); p = subprocess.Popen(["adb", "shell", "screenrecord --size 540x960 --bit-rate 4000000 --time-limit 45 /sdcard/f.mp4"]); time.sleep(1)
    tap(*button); time.sleep(0.4); shot(f"{name}-0-loading"); time.sleep(1); shot(f"{name}-1-loading"); began = time.time(); ended = None
    for t in range(140):
        if not lose:
            dx, dy = [(230, 0), (0, 230), (-230, 0), (0, -230)][t % 4]; shell(f"input swipe 540 1130 {540 + dx} {1130 + dy} 800"); tap(960, 1690)
            if t % 3 == 2: tap(540, 1290)
        else: time.sleep(1.2)
        if t in (4, 10, 18): shot(f"{name}-2-fight-{t}")
        if t == 20: say(f"SPEED {name} fight:", frames(), "|", memory())
        if lose and t % 4 == 1: shot(f"{name}-3-{t}") if t < 20 else None; tap(540, 1290)
        if t > 8 and t % 4 == 0:
            ended = next(((q, x, y) for q, x, y in texts() if q in walk.RESULT), None)
            if ended: break
        if not alive(name): return
    p.wait(timeout=90); adb("pull", "/sdcard/f.mp4", os.path.join(OUT, f"fight-{name}.mp4")); time.sleep(2); shot(f"{name}-4-result"); say(f"fight {name}: result button {ended and ended[0]} after {time.time() - began:.0f} s |", " | ".join(t for t, _, _ in texts())[:300])
def publish(which):
    t0 = time.time(); r = subprocess.run(["bash", os.path.join(here, "update-publish.sh"), which], capture_output=True, text=True); say(f"PUBLISH {which} to game-rehearsal: {'ok' if r.returncode == 0 else 'FAILED'} in {time.time() - t0:.0f} s"); say(re.sub(r"\x1b\[[0-9;]*m", "", r.stdout[-900:]))
    if r.returncode: say(re.sub(r"\x1b\[[0-9;]*m", "", r.stderr[-900:])); sys.exit(3)
    time.sleep(8)
def pages(name):
    for page in ("season", "campaign", "world", "settings"):
        shell(f"am start -a android.intent.action.VIEW -d trashpull://open/{page} {PKG}"); time.sleep(5); shot(f"{name}-page-{page}")
        got = [t for t, _, _ in texts()]
        if any(walk.BROKEN in t for t in got): say(f"FAILED page {page}: BROKEN")
        alive(page)
def part(title, fn):
    say(f"\n=== {title}")
    try: fn()
    except SystemExit: raise
    except Exception as e: say("PROBLEM", title, repr(e))

root(); shell("wm size 1080x1920; wm density 420; settings put global auto_time 0; setprop persist.sys.timezone America/Toronto"); adb("logcat", "-c")
def one():
    net(False); adb("install", "-r", "-g", APK); say("installed", " ".join(re.findall(r"version(?:Name|Code)=\S+", shell(f"dumpsys package {PKG}"))[:2]))
    opening("a1-first-no-internet"); put("veteran"); opening("a2-135-save-no-internet"); hub_speed("1.3.5"); pages("old"); fight("old"); fight("old-lose", lose=True)
part("1. 1.3.5 as the store has it, first open with no internet, then a played save", one)
def two():
    put("veteran"); opening("b0-135-again", 18, False); stop(); before = stored(); publish("new"); net(True); opening("b1-update-arrives", 40); after = stored(); say("the save is the same with the update:", before == after and len(before) > 100, len(before), len(after), "characters")
    stop(); opening("b2-second-open", 20); hub_speed("update"); pages("new")
part("2. the update, on a good connection, with an existing save", two)
def three():
    net(False); stop(); opening("c1-update-no-internet", 20); fight("new"); fight("new-lose", lose=True)
part("3. no internet with the update already on the phone, and fights", three)
def four():
    net(True); shell(f"pm clear {PKG}"); time.sleep(2); opening("d1-new-player-good-internet", 40)
    say("    app data after a new player's first open:", shell(f"du -sk /data/data/{PKG} | cut -f1").strip(), "KB")
part("4. a new player, good connection", four)
def five():
    net(True, "umts", "umts"); shell(f"pm clear {PKG}"); time.sleep(2); opening("e1-new-player-slow", 40); shell(f"am force-stop {PKG}"); time.sleep(2); say("closed halfway through the download:", updates())
    opening("e2-slow-second-open", 40)
    for n in range(12):
        time.sleep(20); u = updates(); say(f"  {40 + 20 * (n + 1)} s:", u[-60:])
    stop(); opening("e3-slow-third-open", 40); net(True, "gsm", "gprs"); shell(f"pm clear {PKG}"); time.sleep(2); opening("e4-new-player-very-slow", 40)
part("5. a new player, slow connection, closing the game halfway", five)
def six():
    net(True); shell(f"pm clear {PKG}"); time.sleep(2); opening("f0", 30, False); put("veteran"); opening("f1-update-on", 25, False); stop(); before = stored()
    publish("old"); opening("f2-back-to-135", 40); say("the save is the same after going back:", stored() == before, len(before)); stop(); opening("f3-back-second-open", 20); fight("back")
part("6. going back to 1.3.5's own code", six)
def seven(): stop(); publish("new"); opening("g1-forward-again", 40)
part("7. the update once more after going back", seven)
log = adb("logcat", "-d", "-v", "threadtime", check=False); say("crashes in the last log:", len([l for l in log.splitlines() if walk.smoke.CRASH.search(l) and PKG in l]))
