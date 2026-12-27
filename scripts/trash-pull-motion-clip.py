#!/usr/bin/env python3
"""Menu motion, filmed. From the store pictures:  the installed release build, in one language, on the launch day. The screen is 62 pixels taller than the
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
W, H = 1080, 1920


def film(name, seconds, do):
    shell("rm -f /sdcard/m.mp4"); p = subprocess.Popen(["adb", "shell", f"screenrecord --size 540x960 --bit-rate 6000000 --time-limit {seconds} /sdcard/m.mp4"]); time.sleep(1.2)
    do(); p.wait(timeout=seconds + 60); time.sleep(1); adb("pull", "/sdcard/m.mp4", os.path.join(OUT, f"{LANG}-{name}.mp4")); print("film", name, flush=True)



def shot(name):
    raw = subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True, timeout=60).stdout
    try:
        img = Image.open(io.BytesIO(raw)).convert("RGB")
    except Exception as e:
        print("  no picture", name, e); return
    img.save(os.path.join(OUT, f"{LANG}-{name}.png")); print("shot", name, img.size, flush=True)


def start(day, who, density=420, prefs=None):
    shell(f"am force-stop {PKG}"); shell(f"wm size {W}x{H}; wm density {density}"); time.sleep(2)
    shell(f"date {day[5:7]}{day[8:10]}1200{day[:4]}.00", check=False)
    s = {k: (json.loads(v) if isinstance(v, str) else json.loads(json.dumps(v))) for k, v in saves[who].items()}
    a = s["trashpull.account.v1"]
    a["calendar"] = {"claimed": 1, "last": day}; a["signIn"] = {"last": day, "streak": 1, "best": 1, "paid": []}
    if "2027-01-07" <= day <= "2027-01-24": a["festivals"] = {"great-pull-2027": {"stamps": [], "n": {}, "claimed": [], "gifts": {"n": 3, "last": day}}}
    s.update({"trashpull.whatsnew.v1": "99.0.0", "trashpull.opened.v1": ["raid_roost", "arsenal", "codex", "raid_crown", "raid_court", "keys"],
              "guilded.play.prefs": {"crowd": "full", "calm": False, "cardTime": False, "slow": False, **(prefs or {})}})
    walk.put_save(PKG, s)
    db = f"/data/data/{PKG}/databases/RKStorage"
    shell(f"sqlite3 {db} \"INSERT OR REPLACE INTO catalystLocalStorage VALUES ('guilded.mobile.lang', 'en');\"")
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
    shell("settings put global airplane_mode_on 1; settings put global auto_time 0; setprop persist.sys.timezone America/Toronto")
    # nothing leaves the machine: no account on the live game server, no clock from the website
    for tool in ("iptables", "ip6tables"):
        shell(f"{tool} -I OUTPUT ! -o lo -p tcp -m multiport --dports 80,443 -j REJECT; {tool} -I OUTPUT ! -o lo -p udp --dport 53 -j REJECT; {tool} -I OUTPUT ! -o lo -p udp --dport 443 -j REJECT")
    print("rules:", shell("iptables -S OUTPUT").strip())
    if False:
        shell("setprop persist.sys.locale fr-CA; settings put system system_locales fr-CA; stop; sleep 3; start"); time.sleep(20)
        for _ in range(60):
            if shell("getprop sys.boot_completed", check=False).strip() == "1" and "package:" in shell(f"pm path {PKG}", check=False): break
            time.sleep(3)
        time.sleep(15); shell("input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard", check=False)
        print("locale:", shell(f"cmd locale set-app-locales {PKG} --user 0 --locales fr-CA; cmd locale get-app-locales {PKG} --user 0", check=False).strip())
    # the phone's own bar at the top left empty (after the restart for French, which brings it back)
    shell("settings put secure icon_blacklist clock,battery,wifi,mobile,airplane,alarm_clock,volume,rotate,cast,vpn,ethernet,bluetooth,location,zen,mute,speakerphone,hotspot,sync_failing,sync_active,managed_profile,ime,nfc,tty,data_saver")
    shell("settings put global sysui_demo_allowed 1")
    for c in ("enter", "notifications -e visible false", "status -e volume hide", "network -e wifi hide -e mobile hide -e airplane hide -e nosim hide"):
        shell(f"am broadcast -a com.android.systemui.demo -e command {c}")
    # the first start makes the game's own storage
    shell(f"pm grant {PKG} android.permission.POST_NOTIFICATIONS", check=False)
    shell(f"monkey -p {PKG} -c android.intent.category.LAUNCHER 1"); time.sleep(25)
    def part(fn):
        try: fn()
        except Exception as e: print("::warning::", fn.__name__, repr(e), flush=True)
    DAY = "2026-12-28"
    start(DAY, "young")
    # this phone's animations on: the game reads the setting when it starts
    shell("settings put global window_animation_scale 1; settings put global transition_animation_scale 1; settings put global animator_duration_scale 1")
    start(DAY, "young"); shot("home")
    def tap(x, y, wait):
        shell(f"input tap {x} {y}"); time.sleep(wait)
    def launch():
        shell(f"am force-stop {PKG}; monkey -p {PKG} -c android.intent.category.LAUNCHER 1"); time.sleep(12)
    def heroes():
        for _ in range(3): tap(990, 1085, 3)
    def menus():
        for x in (540, 324, 752, 116):
            tap(x, 1740, 3.2); tap(80, 140, 2.4)
    def fight_card():
        tap(324, 1740, 3); tap(540, 850, 4); shot("fight-card")
    small = lambda n: Image.open(os.path.join(OUT, f"{LANG}-{n}.png")).resize((270, 480)).save(os.path.join(OUT, f"{LANG}-{n}.jpg"), quality=80)
    def quick(n): shot(n); small(n); os.remove(os.path.join(OUT, f"{LANG}-{n}.png"))
    for r in range(2):
        start(DAY, "young")
        for k in range(18): tap(990, 1085, 1.3); quick(f"hero-{r}-{k:02}")
        for k in range(10): tap(540, 1740, 1.6); quick(f"fights-{r}-{k:02}"); tap(80, 140, 1.6); quick(f"home-{r}-{k:02}")
    for r in range(2):
        start(DAY, "young"); tap(324, 1740, 4)
        for k in range(15): tap(540, 850, 2.2); quick(f"card-{r}-{k:02}"); shell("input keyevent KEYCODE_BACK"); time.sleep(1.4)
    n = len(os.listdir(OUT)); print("files:", n); sys.exit(0 if n > 3 else 1)


main()
