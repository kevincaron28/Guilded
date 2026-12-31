# Guilded after 10.4.0: one test build for the PC (addons only)

**Commit:** `5690ec37383f8453b9c2adf9a17c982cc414b7b6`, branch `claude/next-version-test`. Test build only: this branch is never merged, released or uploaded anywhere.

It is 10.4.0 (main 71eb91e9) plus ten drafts: officer ranks #2087, rolls that end #2088, chat rolls #2093, trade button #2095, one announcement #2107, loot list #2108, raid sign-up page #2085, answers shared in game #2090, the list beside the calendar #2091, group clicks and posts from members #2099. #2084 is not in it: it has no addon part.

**Not needed:** no bot update, no database change, no companion install. The companion and the bot of 10.4.0 ignore the few new fields. GoldCandle is not touched: a GoldCandle test build is installed by its own steps, in the same WoW restart.

WoW must be closed for the install, and start from zero after it. Closing WoW is Kevin's call.

## 1. Build (Git Bash, about 2 minutes)

```bash
set -eo pipefail
FULL=5690ec37383f8453b9c2adf9a17c982cc414b7b6; SHORT=${FULL:0:8}
export npm_config_cache='D:\GuildedRelease\npm-cache' TEMP='D:\GuildedRelease\tmp' TMP='D:\GuildedRelease\tmp'
D=/d/GuildedRelease/guilded-next-test-$SHORT; OUTW="D:\\GuildedRelease\\guilded-next-test-$SHORT-zips"
[ -e "$D" ] && { echo "EXISTS - STOP"; exit 1; }
git clone -q -c core.autocrlf=false "$(git -C "/c/Users/Kev/Desktop/Quebec Gold Bot" remote get-url origin)" "$D"
cd "$D"; git checkout -q "$FULL"
[ "$(git rev-parse HEAD)" = "$FULL" ] || { echo "WRONG COMMIT - STOP"; exit 1; }
for part in OfficerRanks RaidLoot SignupSync Trades; do grep -q "Modules.$part.lua" addon/Guilded/Guilded.toc && [ -f "addon/Guilded/Modules/$part.lua" ] || { echo "$part MISSING - STOP"; exit 1; }; done
grep -q '^## Version: 10.4.0' addon/Guilded/Guilded.toc || { echo "VERSION LINE CHANGED - STOP"; exit 1; }
npm ci --prefer-offline --no-audit --no-fund >/d/GuildedRelease/tmp/ci-root.log 2>&1 || { tail -20 /d/GuildedRelease/tmp/ci-root.log; exit 1; }
node scripts/release/build-zips.mjs --apply --out "$OUTW" 2>&1 | tail -4
ls -la /d/GuildedRelease/guilded-next-test-$SHORT-zips | grep forever; echo BUILD_DONE
```

Go on only with three `...-v10.4.0-forever.zip` files and `BUILD_DONE`. The addon zips are written before anything about the installer: if the script only complains that the installer or its checksums are missing, that is fine here.

## 2. Install (PowerShell file, WoW closed)

```powershell
$ErrorActionPreference='Stop'
$short='5690ec37'
function Test-Game { [bool](Get-Process Wow* -ErrorAction SilentlyContinue) }
if(Test-Game){'GAME OPEN - STOP';exit 3}
$R='D:\GuildedRelease'; $F='D:\Program Files (x86)\World of Warcraft\_forever_'; $A="$F\Interface\AddOns"
$Z="$R\guilded-next-test-$short-zips"; $U="$R\guilded-next-test-$short-unpacked"; $B="$R\addons-backup-before-next-$short"
$names='Guilded','GuildedDungeons','GuildedDuels'; $backupNames=$names+'GuildedGames','GoldCandle','GuildedMarket'
foreach($path in $U,$B){ if(Test-Path $path){"$path already exists - STOP";exit 4} }
foreach($name in $names){ if(-not (Test-Path "$Z\$name-v10.4.0-forever.zip")){"MISSING $name - STOP";exit 8} }
function Get-Tree($dir){ Get-ChildItem $dir -Recurse -File | ForEach-Object { $_.FullName.Substring($dir.Length) + '|' + (Get-FileHash $_.FullName).Hash } | Sort-Object }
Set-Content -Path "$env:APPDATA\Guilded Companion\quit-for-update" -Value 'quit' -Encoding ascii
for($wait=0;$wait -lt 40 -and (Get-Process 'Guilded Companion' -ErrorAction SilentlyContinue);$wait++){Start-Sleep 1}
if(Get-Process 'Guilded Companion' -ErrorAction SilentlyContinue){'COMPANION STILL OPEN - STOP';exit 5}
New-Item -ItemType Directory $B,"$B\SavedVariables" | Out-Null
foreach($name in $backupNames){ if(Test-Path "$A\$name"){ Copy-Item "$A\$name" "$B\$name" -Recurse; if(Compare-Object (Get-Tree "$A\$name") (Get-Tree "$B\$name")){"BACKUP DIFFERS $name - STOP";exit 6}; "backup ok $name" } }
$saved=0
Get-ChildItem -LiteralPath "$F\WTF\Account" -Directory | Where-Object { Test-Path -LiteralPath "$($_.FullName)\SavedVariables" } | ForEach-Object {
  $to="$B\SavedVariables\$($_.Name)"; New-Item -ItemType Directory $to | Out-Null
  Get-ChildItem -LiteralPath "$($_.FullName)\SavedVariables" -File | Where-Object Name -match '^(Guilded|GoldCandle)' | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination $to
    if((Get-FileHash -LiteralPath $_.FullName).Hash -ne (Get-FileHash -LiteralPath "$to\$($_.Name)").Hash){"BACKUP DIFFERS $($_.Name) - STOP";exit 6}
    $script:saved++ } }
if($saved -eq 0){'NO SAVED DATA FOUND TO BACK UP - STOP';exit 6}; "saved files backed up: $saved"
Add-Type -A System.IO.Compression.FileSystem
foreach($name in $names){ [IO.Compression.ZipFile]::ExtractToDirectory("$Z\$name-v10.4.0-forever.zip",$U) }
Copy-Item "$A\Guilded\Standings.lua" "$U\Guilded\Standings.lua" -Force
Copy-Item "$A\GuildedDungeons\Accepted.lua" "$U\GuildedDungeons\Accepted.lua" -Force
if(Test-Game){'GAME OPENED - STOP before install';exit 3}
foreach($name in $names){ robocopy "$U\$name" "$A\$name" /MIR /IS /IT /R:2 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null; if($LASTEXITCODE -ge 8){"COPY FAILED $name - go back with step 3";exit 7}
  $diff=@(Compare-Object (Get-Tree "$U\$name") (Get-Tree "$A\$name")); "installed $name differences=$($diff.Count)" }
foreach($part in 'OfficerRanks','RaidLoot','SignupSync','Trades'){ "$part in place: $(Test-Path "$A\Guilded\Modules\$part.lua")" }
Start-Process "$env:LOCALAPPDATA\Programs\guilded-companion\Guilded Companion.exe"; Start-Sleep 25
foreach($part in 'OfficerRanks','RaidLoot','SignupSync','Trades'){ "$part still there after the companion started: $(Test-Path "$A\Guilded\Modules\$part.lua")" }
exit 0
```

Right when: every `differences=0`, every line says `True`, also the last four. Don't press "Reinstall addon" in the companion: that puts the released 10.4.0 back.

## 3. After the check: back to the released 10.4.0

WoW closed. Quit the companion as in step 2, then for each of the three names: `robocopy "$B\<name>" "$A\<name>" /MIR /IS /IT` from the backup folder `D:\GuildedRelease\addons-backup-before-next-5690ec37` if the backup is 10.4.0, otherwise from the released forever zips in `D:\GuildedRelease\guilded-10.4.0-release-files` (keep `Guilded\Standings.lua` and `GuildedDungeons\Accepted.lua`). Start the companion last. The saved data stays as it is.
