#!/usr/bin/env python3
"""Temporary (never merged): the 1.3.5 store code gets the art update from Expo's real service, on a slow test phone. Usage: PACKAGE OUT SAVES APK"""
import glob, importlib.util, io, json, shutil, os, re, subprocess, sys, time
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
    f = shell(f"find /data/data/{PKG} -name 'updates.db' 2>/dev/null | tail -1").strip()
    if not f: return "no update store yet"
    rows = shell(f"sqlite3 {f} \"select hex(id), status, datetime(last_accessed/1000,'unixepoch'), successful_launch_count, failed_launch_count, datetime(commit_time/1000,'unixepoch') from updates order by last_accessed desc\"").strip().replace("\n", " ; ")
    return f"{rows} | {shell(f'du -sk /data/data/{PKG}/files/.expo-internal | cut -f1').strip()} KB, {shell(f'ls /data/data/{PKG}/files/.expo-internal | wc -l').strip()} files"
def opening(name, seconds=25, film=True):
    """opens the game and times when the start page (spinner on plain dark) gives way to the hub"""
    adb("logcat", "-c"); p = None
    if film: shell("rm -f /sdcard/o.mp4"); p = subprocess.Popen(["adb", "shell", f"screenrecord --size 360x640 --bit-rate 2000000 --time-limit {seconds} /sdcard/o.mp4"]); time.sleep(1)
    t0 = time.time(); shell(f"am start -n {PKG}/.MainActivity >/dev/null"); seen = []; small = []; hub = None
    while time.time() - t0 < seconds:
        began = time.time()
        try: img = grab().resize((135, 240))
        except Exception: continue
        at = round(began - t0, 1); small.append((at, img)); rich = sum(ImageStat.Stat(img).stddev) / 3; seen.append((at, round(rich)))
        if rich > 34: hub = hub or at
        elif rich < 12: hub = None   # it went back to a plain page: the game restarted with the update
        time.sleep(0.3)
    if p: p.wait(timeout=60); adb("pull", "/sdcard/o.mp4", os.path.join(OUT, f"open-{name}.mp4"))
    from PIL import ImageDraw
    sheet = Image.new("RGB", (135 * 10, 262 * 3))
    for i, (at, im) in enumerate(small[:30]): sheet.paste(im, (135 * (i % 10), 262 * (i // 10) + 20)); ImageDraw.Draw(sheet).text((135 * (i % 10) + 4, 262 * (i // 10) + 4), f"{at} s", fill="white")
    sheet.save(os.path.join(OUT, f"sheet-open-{name}.jpg"), quality=80)
    log = adb("logcat", "-d", "-v", "time", check=False); open(os.path.join(OUT, f"log-{name}.txt"), "w").write("\n".join(l for l in log.splitlines() if re.search(r"expo|Updates|ReactNative|AndroidRuntime|FATAL|trashpull", l))[-200000:])
    say(f"OPEN {name}: hub on screen for good after {hub} s | {" ".join(f"{t}:{r}" for t, r in seen[:45])}"); say("   ", updates()); alive(name); return hub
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
def rx(): return sum(int(l.split(":")[1].split()[0]) for l in shell("cat /proc/net/dev").splitlines() if ":" in l and not l.strip().startswith("lo:"))
def ready():
    f = shell(f"find /data/data/{PKG} -name 'updates.db' 2>/dev/null | tail -1").strip()
    return bool(f) and "|1|" in shell(f"sqlite3 {f} \"select 'x', status, 1 from updates where hex(id) = '{UPDATE}'\"")
def line(kbit, ms):
    open("/tmp/line", "w").write(f"{kbit} {ms}")
    say(f"line {kbit} kbit/s, {ms} ms, measured:", subprocess.run(["curl", "-s", "-x", "http://127.0.0.1:3128", "-m", "60", "-r", "0-300000", "-o", "/dev/null", "-w", "%{size_download} bytes in %{time_total} s", "https://registry.npmjs.org/react-native/-/react-native-0.70.0.tgz"], capture_output=True, text=True).stdout)
def slow(name, speed, delay):
    """a new player on a slow line: what opens, how long until the update is on the phone, and the next open; then every open after that"""
    line(0, 0); net(True); shell(f"pm clear {PKG}"); time.sleep(1); line(speed, delay); r0 = rx(); t0 = time.time(); opening(f"{name}-1", 28, False); done = None
    while time.time() - t0 < 200:
        if ready(): done = round(time.time() - t0); break
        time.sleep(2)
    got = (rx() - r0) / 1024; say(f"  {name}: update on the phone after {done} s, {got:.0f} KB received in {time.time() - t0:.0f} s = {got * 8 / (time.time() - t0):.0f} kbit/s on average")
    for n in (2,):
        stop(); r0 = rx(); opening(f"{name}-{n}", 14, False); say(f"  {name} open {n}: {(rx() - r0) / 1024:.0f} KB received")
UPDATE = "none"
def served():
    got = subprocess.run(["curl", "-s", "-H", "expo-platform: android", "-H", "expo-runtime-version: 1.3.5", "-H", "expo-protocol-version: 1", "-H", "expo-api-version: 1", "-H", "accept: multipart/mixed,application/expo+json,application/json", "-H", "expo-channel-name: game-rehearsal", "https://u.expo.dev/" + os.environ["EAS_GAME_PROJECT_ID"]], capture_output=True).stdout.decode("utf8", "replace")
    return re.search(r'"id":"([0-9a-f-]{36})"', got)[1].replace("-", "").upper()
def film(name, seconds, size="540x960"):
    shell("rm -f /sdcard/f.mp4"); return subprocess.Popen(["adb", "shell", f"screenrecord --size {size} --bit-rate 4000000 --time-limit {seconds} /sdcard/f.mp4"])
def look(name, p):
    """every picture of the film with its time: L brightness (0 to 255), r richness. Black is L under 12"""
    p.wait(timeout=120); f = os.path.join(OUT, f"{name}.mp4"); print("film", name, p.returncode, shell("ls -l /sdcard/"), flush=True); adb("pull", "/sdcard/f.mp4", f); d = f"/tmp/film-{name}"; shutil.rmtree(d, ignore_errors=True); os.makedirs(d)
    info = subprocess.run(["ffmpeg", "-i", f, "-vsync", "0", "-vf", "scale=135:240,showinfo", f"{d}/%04d.png"], capture_output=True, text=True).stderr
    times = [float(x) for x in re.findall(r"pts_time:([0-9.]+)", info)]; rows = []
    for t, q in zip(times, sorted(glob.glob(d + "/*.png"))):
        im = Image.open(q).convert("RGB"); st = ImageStat.Stat(im); rows.append((t, sum(st.mean) / 3, sum(st.stddev) / 3, im))
    black = 0.0
    for a, b in zip(rows, rows[1:]): black += (b[0] - a[0]) if a[1] < 12 else 0
    say(f"FILM {name}: black for {black:.2f} s in all |", " ".join(f"{t:.2f}:L{l:.0f}r{r:.0f}" for t, l, r, _ in rows[:60]))
    sheet = Image.new("RGB", (135 * 10, 262 * 4))
    from PIL import ImageDraw
    for i, (t, l, r, im) in enumerate(rows[:40]): sheet.paste(im, (135 * (i % 10), 262 * (i // 10) + 20)); ImageDraw.Draw(sheet).text((135 * (i % 10) + 4, 262 * (i // 10) + 4), f"{t:.2f} s", fill="white")
    sheet.save(os.path.join(OUT, f"sheet-{name}.jpg"), quality=80)
def start(name):
    """the first seconds of a fight, from the tap on PULL!, in a game opened afresh without internet"""
    put("young"); shell(f"am start -n {PKG}/.MainActivity >/dev/null"); time.sleep(22)
    button = next(((x, y) for t, x, y in texts() if t.startswith("PULL!")), (540, 1560)); p = film(name, 12); time.sleep(1.5); tap(*button); look(name, p); alive(name)
def during(name):
    """on a 1 Mbit/s line, a new player: the hub, then a fight while the update is still coming down"""
    net(False); shell(f"pm clear {PKG}"); shell(f"am start -n {PKG}/.MainActivity >/dev/null"); time.sleep(15); put("young"); line(0, 0); net(True); line(1000, 120); p = film(name + "-open", 20, "360x640"); time.sleep(1); shell(f"am start -n {PKG}/.MainActivity >/dev/null"); look(name + "-open", p)
    got = texts(); button = next(((x, y) for t, x, y in got if t.startswith("PULL!")), None); say(name, "after 20 s the page reads:", " | ".join(t for t, _, _ in got)[:200], "| update in:", ready())
    if not button: return
    p = film(name + "-fight", 15); time.sleep(1.5); tap(*button); look(name + "-fight", p); say(name, "update in after the fight film:", ready()); alive(name)
STORE, BEFORE, AFTER = APK.replace("before.apk", "store135.apk"), APK, APK.replace("before.apk", "after.apk")
def put_on(apk):
    adb("uninstall", PKG, check=False); adb("install", "-g", apk); shell(f"am start -n {PKG}/.MainActivity >/dev/null"); time.sleep(20); stop()
shell("logcat -G 16M"); line(0, 0); adb("install", "-g", BEFORE)
net(False)
for turn in (1, 2, 3):
    put_on(AFTER); part(f"fight start after {turn}", lambda: start(f"fight-after-{turn}"))
publish("new"); UPDATE = served(); say("the update served:", UPDATE)
for which, apk in (("store135", STORE), ("before", BEFORE), ("after", AFTER)):
    line(0, 0); put_on(apk)
    for _ in range(6):
        net(False); net(True); time.sleep(10); shell(f"pm clear {PKG}"); opening("z-net", 20, False)
        if ready(): break
    else: say("::error::the test phone has no internet"); sys.exit(4)
    for name, speed, delay in (("1mbit-a", 1000, 120), ("1mbit-b", 1000, 120), ("1mbit-c", 1000, 120), ("300kbit", 300, 200)):
        part(f"{which}: new player, line {name}", lambda: slow(f"{which}-{name}", speed, delay))
    part(f"{which}: a fight while the update comes down", lambda: during(f"{which}-during"))
line(0, 0)
log = adb("logcat", "-d", "-v", "threadtime", check=False); say("crashes in the last log:", len([l for l in log.splitlines() if walk.smoke.CRASH.search(l) and PKG in l]))
