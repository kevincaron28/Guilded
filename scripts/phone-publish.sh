set -e
cp "$RUNNER_TEMP/emulator.log" "out-$1/emulator.log" 2>/dev/null || true
cd "out-$1"; [ -f fight.wav ] && (which ffmpeg >/dev/null || sudo apt-get install -y -qq ffmpeg >/dev/null; ffmpeg -loglevel error -y -i fight.wav -b:a 128k fight.mp3 && rm fight.wav) || true
find . -name '*.png' -size +0 | while read f; do python3 -c "import sys;from PIL import Image;p=sys.argv[1];Image.open(p).convert('RGB').save(p[:-4]+'.jpg',quality=80)" "$f" && rm "$f" || true; done
rm -rf .git; git init -q; git checkout -q -b x; git add -A
git -c user.name=github-actions -c user.email=41898282+github-actions[bot]@users.noreply.github.com commit -qm "Temporary: phone test, $1"
git push -qf "https://x-access-token:$T@github.com/$GITHUB_REPOSITORY" "HEAD:trash-pull-phone-test-$1"
