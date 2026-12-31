#!/usr/bin/env bash
# Starts an Android emulator on a GitHub Linux runner and runs scripts/android-smoke.py against an APK.
# Usage: android-emulator-smoke.sh APK PACKAGE OUT_DIR
# (The android-emulator-runner action broke on the December 2026 runner images: its cmdline-tools install fails
# because the image already has that folder, so this uses the SDK tools that are already on the runner.)
set -euo pipefail
apk=$1 pkg=$2 out=$3; mkdir -p "$out"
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
sound="-noaudio"
if [ -n "${SOUND:-}" ]; then
  emulator -help-audio || true; export QEMU_AUDIO_DRV=wav QEMU_WAV_PATH=/tmp/fight.wav QEMU_WAV_FREQUENCY=44100; sound="-audio wav"
fi
nohup emulator -avd smoke ${EMU_ARGS:-} -no-window -gpu swiftshader_indirect $sound -no-boot-anim -camera-back none \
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
status=0
if [ "$MODE" = update ]; then python3 "$here/update-rehearsal.py" "$pkg" "$out" "$here/trash-pull-walk-save.json" "$apk" || status=$?
elif [ "$MODE" = calendar ]; then
  adb install -r -g "$apk"; adb root || true; sleep 6; adb wait-for-device
  adb shell "svc wifi disable; svc data disable; settings put global airplane_mode_on 1; iptables -I OUTPUT ! -o lo -p tcp -m multiport --dports 80,443 -j REJECT; iptables -I OUTPUT ! -o lo -p udp --dport 53 -j REJECT"
  adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1; sleep 25
  python3 "$here/trash-pull-calendar-walk.py" "$pkg" "$out" "$here/trash-pull-walk-save.json" | tee -a /tmp/walk.txt || true
  grep -v "THUMB" /tmp/walk.txt > "$out/results.txt"
else python3 "$here/phone-test.py" "$MODE" "$pkg" "$out" "$here/trash-pull-walk-save.json" "$apk" ${OLD_APK:-} || status=$?; fi
adb emu kill || true
sleep 5; ls -l /tmp/*.wav "$PWD"/*.wav 2>/dev/null || true; [ -f /tmp/fight.wav ] && cp /tmp/fight.wav "$out/fight.wav" || true
exit $status
