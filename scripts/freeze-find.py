#!/usr/bin/env python3
"""Diagnosis only, never merged: plays the one-minute fight again and again and looks at whether its result comes."""
import importlib.util, json, os, re, subprocess, sys, time
here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("walk", os.path.join(here, "trash-pull-calendar-walk.py"))
walk = importlib.util.module_from_spec(spec); spec.loader.exec_module(walk)
shell, adb, shot, texts = walk.shell, walk.adb, walk.shot, walk.texts
pkg, out, saves_path, mode = sys.argv[1:5]
saves = json.load(open(saves_path)); w, h = 1080, 1920
os.makedirs(out, exist_ok=True)
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "--user", "--break-system-packages", "pillow"], capture_output=True)
apk = os.environ["APK"]
adb("install", "-r", apk)
for _ in range(12):
    adb("root", check=False); time.sleep(5); adb("wait-for-device", check=False)
    if "uid=0" in shell("id"): break
shell("svc wifi disable; svc data disable; settings put global airplane_mode_on 1; settings put global auto_time 0; setprop persist.sys.timezone America/Toronto")
shell("wm size 1080x1920; wm density 420"); time.sleep(3)
shell("logcat -G 16M")
if mode.endswith("anim"):  # a phone's own setting: with animations
    shell("settings put global window_animation_scale 1; settings put global transition_animation_scale 1; settings put global animator_duration_scale 1")
def diag():
    return [l for l in adb("logcat", "-d", "-v", "time", "-s", "ReactNativeJS:V", check=False).splitlines() if "TPDIAG" in l]
def start():
    shell(f"am force-stop {pkg}"); shell("date 011212002027.00", check=False)
    shell(f"monkey -p {pkg} -c android.intent.category.LAUNCHER 1"); time.sleep(14)  # makes the save's database the first time
    shell(f"am force-stop {pkg}")
    walk.put_save(pkg, {**saves["young"], "trashpull.whatsnew.v1": "99.0.0"})
    shell(f"monkey -p {pkg} -c android.intent.category.LAUNCHER 1"); time.sleep(14)
    walk.claim_gifts("diag", out, [], 0)
    b = next(((x, y) for t, x, y in texts() if t.startswith("PULL!")), (w // 2, int(h * 0.8)))
    adb("logcat", "-c"); shell(f"input tap {b[0]} {b[1]}")
stop = time.time() + 60 * 38
good = bad = 0
start(); time.sleep(5)
while time.time() < stop:
    began, turn, done = time.time(), 0, None
    while time.time() - began < 400 and not done:
        if mode.startswith("walk"):
            dx, dy = [(260, 0), (0, 260), (-260, 0), (0, -260)][turn % 4]
            shell(f"input swipe {w // 2} {int(h * 0.55)} {w // 2 + dx} {int(h * 0.55) + dy} 1500"); shell(f"input tap {w // 2} {int(h * 0.45)}")
        else: time.sleep(4)
        turn += 1
        done = next((l for l in diag() if "TPDIAG done" in l), None)
    print(f"[{mode}] fight {good + bad + 1}: {time.time() - began:.0f} s, {done}", flush=True)
    time.sleep(6)
    if mode.startswith("walk"): shell(f"input tap {w // 2} {int(h * 0.45)}")
    time.sleep(6)
    found = None
    for _ in range(4):
        found = next(((t, x, y) for t, x, y in texts() if t in walk.RESULT), None)
        if found: break
        time.sleep(4)
    if not found and mode.endswith("anim"):
        # with animations on, a won fight's rays turn for ever and the screen can't be read: a picture for each, looked at by eye
        shot(out, f"{mode}-look{good + bad + 1}", width=300)
        print(f"  NOT READABLE, picture {mode}-look{good + bad + 1}: {done}", flush=True)
        good += 1; start(); time.sleep(5); continue
    if found:
        good += 1; print(f"  RESULT SHOWN {found}", flush=True)
        adb("logcat", "-c"); shell(f"input tap {found[1]} {found[2]}"); time.sleep(5); continue
    bad += 1
    shot(out, f"{mode}-stuck{bad}", width=420 if bad < 4 else 0)
    print("  NO RESULT")
    for l in diag()[-60:]: print("   " + l)
    if bad <= 3:
        log = adb("logcat", "-d", "-v", "threadtime", check=False).splitlines()
        at = next((i for i, l in enumerate(log) if "TPDIAG done" in l), max(0, len(log) - 300))
        pid = shell(f"pidof {pkg}").strip()
        keep = [l for l in log[max(0, at - 20):] if pid in l or "ActivityManager" in l or "WindowManager" in l][:260]
        print("   --- logcat from the death on"); print("\n".join("   " + l[:260] for l in keep))
        xml = shell("cat /sdcard/ui.xml"); print("   --- dump " + xml[:3000])
        print("   --- windows " + " / ".join(l.strip() for l in shell(f"dumpsys gfxinfo {pkg}").splitlines() if re.search(r"ViewRootImpl|views|Total", l))[:1200])
        shell("input keyevent KEYCODE_HOME"); time.sleep(3); shell(f"monkey -p {pkg} -c android.intent.category.LAUNCHER 1"); time.sleep(6)
        print("   --- after leaving and coming back: " + " | ".join(t for t, _, _ in texts())[:600]); shot(out, f"{mode}-back{bad}", width=420)
        if bad == 1:
            bt = shell(f"debuggerd -b {pid}", check=False)
            for block in bt.split("\n\n"):
                if re.search(r'"(mqt_v_js|mqt_js|.*trashpull|RenderThread|mqt_v_native|Reanimated|Worklets)[^"]*"', block): print("\n".join(block.splitlines()[:45]))
    start(); time.sleep(5)
print(f"[{mode}] TOTAL results shown {good}, results missing {bad}")
