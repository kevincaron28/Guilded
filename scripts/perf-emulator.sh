#!/usr/bin/env bash
# Starts an Android emulator on a GitHub Linux runner and runs scripts/android-smoke.py against an APK.
# Usage: android-emulator-smoke.sh APK PACKAGE OUT_DIR
# (The android-emulator-runner action broke on the December 2026 runner images: its cmdline-tools install fails
# because the image already has that folder, so this uses the SDK tools that are already on the runner.)
set -euo pipefail
apk=$1 pkg=$2 out=$3
here=$(cd "$(dirname "$0")" && pwd)
image="system-images;android-35;google_apis;x86_64"
sdk=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}
# avdmanager and the emulator must agree on where AVDs live.
export ANDROID_USER_HOME="$HOME/.android" ANDROID_AVD_HOME="$HOME/.android/avd"
mkdir -p "$ANDROID_AVD_HOME"
export PATH="$sdk/cmdline-tools/latest/bin:$sdk/platform-tools:$sdk/emulator:$PATH"

# Hardware acceleration (KVM) makes the emulator usable on these runners.
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules >/dev/null
sudo udevadm control --reload-rules
sudo udevadm trigger --name-match=kvm
ls -l /dev/kvm

# The emulator links PulseAudio and libGL even with -noaudio; the runner image no longer ships them.
sudo apt-get update -qq >/dev/null && sudo apt-get install -y -qq libpulse0 libgl1 libnss3 libxcomposite1 libxcursor1 libxi6 libxtst6 >/dev/null
yes | sdkmanager --licenses >/dev/null || true
sdkmanager --install "platform-tools" "emulator" "$image" | tr "\r" "\n" | grep -v "%" | tail -3
emulator -version | head -1 || true
emulator -accel-check || true
echo no | avdmanager create avd -n smoke -k "$image" --force -p "$ANDROID_AVD_HOME/smoke.avd"
emulator -list-avds
nohup emulator -avd smoke -no-window -gpu swiftshader_indirect -noaudio -no-boot-anim -camera-back none \
  -no-snapshot -accel on >"$RUNNER_TEMP/emulator.log" 2>&1 &
fail() { echo "::error::$1"; echo "--- emulator log"; tail -80 "$RUNNER_TEMP/emulator.log"; exit 1; }
timeout 300 adb wait-for-device || fail "The emulator did not start within 5 minutes"
for i in $(seq 1 120); do
  [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ] && break
  sleep 5
done
[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = "1" ] || fail "The emulator did not finish booting"
for s in window_animation_scale transition_animation_scale animator_duration_scale; do adb shell settings put global $s 0; done
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard || true
adb install -r "$apk" >/dev/null
adb logcat -c; adb logcat -G 8M || true
adb shell settings put secure immersive_mode_confirmations confirmed || true
adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 >/dev/null
for i in $(seq 1 60); do
  sleep 6
  now=$(adb logcat -d -s ReactNativeJS:* | grep -o "PERF-START.*" | tail -1 || true)
  if [ -n "$now" ] && [ "$now" != "${last:-}" ]; then
    [ -n "${last:-}" ] && { echo "== $last"; adb shell dumpsys gfxinfo "$pkg" | grep -E "Total frames|Janky|percentile" || true; adb shell dumpsys meminfo "$pkg" | grep -E "TOTAL PSS|Native Heap|GL mtrack|EGL|Graphics:" || true; }
    last=$now; adb shell dumpsys gfxinfo "$pkg" reset >/dev/null || true
    sleep 14; adb exec-out screencap -p > "$out-$i.png" || true
  fi
  adb logcat -d -s ReactNativeJS:* | grep -q PERF-DONE && break
done
echo "== logs"; adb logcat -d | grep -E "PERF|FATAL|AndroidRuntime|lowmemory|Choreographer.*Skipped|Davey" | cut -c1-1500
pip install -q pillow >/dev/null 2>&1 || true
python3 - "$out" <<'P' || true
import glob,sys,io,base64
from PIL import Image
for f in sorted(glob.glob(sys.argv[1]+"-*.png"))[:4]:
    im=Image.open(f).convert("RGB"); im.thumbnail((240,520)); b=io.BytesIO(); im.save(b,"JPEG",quality=55); print("THUMB-BEGIN",f); print("THUMB "+base64.b64encode(b.getvalue()).decode()); print("THUMB-END")
P
adb emu kill || true
