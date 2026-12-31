# Guilded 10.4.0: the final candidate on the PC

**Commit: the main commit that merged pull request #NNNN.** The build script finds it by itself and writes it to `D:\GuildedRelease\candidate.txt`, which the install script reads.

It replaces `7f0bdf04` (pull request #2064), the build of the morning of 31 December: its game check found five faults, and #NNNN fixes them (section 5 has the short re-check). The build holds the calendar popup fix (#2060) and the changes held for after 10.4.0: leader setup (#1965), Hardcore page (#1967), texts and colours (#1978), standings table (#1979), loot rows (#1985), private core raids (#2025), stuck runs and clicks (#2043), boss and wing names (#2062), MS over OS +1 as a loot method (#2069), and the polish and newcomer fixes (#2064), and the fixes of the game check (#NNNN). GitHub checks: the pull request was merged only after all of them passed.

Kevin, 31 December, 7:07 AM Toronto time: "we need to release everything we are holding back today and do a polish round to make sure everything is perfect". Test build only: no release, no tag, no version change, no CurseForge, GitHub, Store or website upload.

**The build may run while WoW is open only if Kevin's words allow work on the PC then; the install needs WoW closed.** The files are new, so WoW has to start from zero to load them. The install script stops by itself when it sees WoW. The build script as written stops too: leave its first `tasklist` line out only when Kevin allowed it (31 December, 7:07 AM Toronto time: "contineu even if wow is opened"). Closing the game is Kevin's call: the coordinator says whether it was given. They are the scripts already used for `7f0bdf04`, with the commit changed and one check added for the new part.

What is new for the PC: Guilded, Guilded Dungeons, Guilded Duels and the companion. GoldCandle, Guilded Market and Guilded Games are **left alone** (they have their own channel and tests).

The addon fix needs nothing from the bot.

## 1. Build (Git Bash, in the background, about 4 minutes the last times)

```bash
set -eo pipefail
BOT="/c/Users/Kev/Desktop/Quebec Gold Bot"
git -C "$BOT" fetch -q origin main
FULL=$(git -C "$BOT" log origin/main --first-parent -1 --format=%H --grep='^Merge pull request #NNNN ')
[ ${#FULL} = 40 ] || { echo "PR NNNN IS NOT MERGED YET - STOP"; exit 1; }
SHORT=${FULL:0:8}
tasklist | grep -iE '^wow' && { echo "GAME OPEN - STOP"; exit 3; } || true
export npm_config_cache='D:\GuildedRelease\npm-cache' ELECTRON_CACHE='D:\GuildedRelease\electron-cache' ELECTRON_BUILDER_CACHE='D:\GuildedRelease\electron-builder-cache' TEMP='D:\GuildedRelease\tmp' TMP='D:\GuildedRelease\tmp'
D=/d/GuildedRelease/guilded-10.4.0-test-$SHORT; OUTW="D:\\GuildedRelease\\guilded-10.4.0-test-$SHORT-zips"
[ -e "$D" ] && { echo "EXISTS - STOP"; exit 1; }
git clone -q -c core.autocrlf=false "$(git -C "/c/Users/Kev/Desktop/Quebec Gold Bot" remote get-url origin)" "$D"
cd "$D"; git checkout -q "$FULL"
[ "$(git rev-parse HEAD)" = "$FULL" ] || { echo "WRONG COMMIT - STOP"; exit 1; }
grep -q 'moving to %s, waiting for the game' addon/Guilded/Modules/Promotion.lua || { echo "PROMOTE FIX MISSING - STOP"; exit 1; }
grep -q 'module.waitingShares = waitingShares' addon/Guilded/Modules/Promotion.lua || { echo "PROMOTE LIST FIX MISSING - STOP"; exit 1; }
grep -q 'guildedMenu' addon/Guilded/Util.lua || { echo "ROSTER WINDOW FIX MISSING - STOP"; exit 1; }
grep -q 'provisional target\."' addon/Guilded/Modules/DungeonScorePanel.lua || { echo "GROUP FINDER FIX MISSING - STOP"; exit 1; }
grep -q 'local function takesInvites' addon/Guilded/Modules/Calendar.lua || { echo "CALENDAR POPUP FIX MISSING - STOP"; exit 1; }
for part in LeaderSetup Graveyard StandingsTable LootAnswers; do grep -q "Modules.$part.lua" addon/Guilded/Guilded.toc && [ -f "addon/Guilded/Modules/$part.lua" ] || { echo "$part MISSING - STOP"; exit 1; }; done
grep -q 'function calendar.coreRaids' addon/Guilded/Modules/Calendar.lua || { echo "CORE RAIDS MISSING - STOP"; exit 1; }
grep -q 'function util.listKnowsClick' addon/Guilded/Util.lua || { echo "STUCK CLICKS FIX MISSING - STOP"; exit 1; }
grep -q 'function loot.tradeHours' addon/Guilded/Modules/Loot.lua || { echo "NEWCOMER FIXES MISSING - STOP"; exit 1; }
grep -q 'MS_OS_PLUS1 = true' addon/Guilded/Modules/Loot.lua || { echo "MS OVER OS MISSING - STOP"; exit 1; }
grep -q 'local function settlePages' addon/Guilded/Modules/Minimap.lua || { echo "LAYOUT FIX MISSING - STOP"; exit 1; }
grep -q '^## Version: 10.3.0' addon/Guilded/Guilded.toc || { echo "VERSION LINE CHANGED - STOP"; exit 1; }
npm ci --prefer-offline --no-audit --no-fund >/d/GuildedRelease/tmp/ci-root.log 2>&1 & A=$!
npm ci --prefer-offline --no-audit --no-fund --prefix companion-app >/d/GuildedRelease/tmp/ci-comp.log 2>&1 & B=$!
wait $A || { tail -20 /d/GuildedRelease/tmp/ci-root.log; exit 1; }
wait $B || { tail -20 /d/GuildedRelease/tmp/ci-comp.log; exit 1; }
echo "deps ok"; date
node scripts/release/build-zips.mjs --apply --out "$OUTW" 2>&1 | tail -4
npm run dist --prefix companion-app 2>&1 | tail -4
npm run companion:selftest 2>&1 | tail -4
node scripts/release/build-zips.mjs --apply --gather-only --out "$OUTW" 2>&1 | tail -2
grep -E 'forever|Setup' "$D-zips/SHA256SUMS"; git rev-parse HEAD; printf '%s' "$SHORT" > /d/GuildedRelease/candidate.txt; echo BUILD_DONE; date
```

Go on only when the output shows `"selfTest":"ok"`, the commit and `BUILD_DONE`.

## 2. Install (save as `install.ps1` in the session's scratchpad, then run it with `powershell -NoProfile -ExecutionPolicy Bypass -File`)

It does this in order: checks the built files, quits the companion, backs up and compares the backup, copies the addons, and starts the companion last. It keeps `Guilded\Standings.lua` and `GuildedDungeons\Accepted.lua`, and it never touches a version line.

```powershell
$ErrorActionPreference='Stop'
$short=(Get-Content 'D:\GuildedRelease\candidate.txt' -Raw).Trim(); if($short -notmatch '^[0-9a-f]{8}$'){'NO CANDIDATE - STOP';exit 2}
function Test-Game { [bool](Get-Process Wow* -ErrorAction SilentlyContinue) }
if(Test-Game){'GAME OPEN - STOP';exit 3}
$R='D:\GuildedRelease'; $F='D:\Program Files (x86)\World of Warcraft\_forever_'; $A="$F\Interface\AddOns"
$C="$R\guilded-10.4.0-test-$short"; $Z="$C-zips"; $U="$C-unpacked"; $B="$R\addons-backup-before-$short"
$setup="$Z\Guilded.Companion.Setup.10.3.0.exe"
$names='Guilded','GuildedDungeons','GuildedDuels'; $backupNames=$names+'GuildedGames','GoldCandle','GuildedMarket'
foreach($path in $U,$B){ if(Test-Path $path){"$path already exists - STOP";exit 4} }
$sums=@{}; Get-Content "$Z\SHA256SUMS" | ForEach-Object { $h,$file=$_ -split '\s+',2; $sums[$file]=$h }
foreach($file in (($names | ForEach-Object {"$_-v10.3.0-forever.zip"}) + 'Guilded.Companion.Setup.10.3.0.exe')){ if(-not $sums[$file] -or (Get-FileHash "$Z\$file").Hash -ne $sums[$file]){"HASH MISMATCH $file - STOP";exit 8} }
function Get-Tree($dir){ Get-ChildItem $dir -Recurse -File | ForEach-Object { $_.FullName.Substring($dir.Length) + '|' + (Get-FileHash $_.FullName).Hash } | Sort-Object }

# 1 quit the companion first (its own save-and-quit request)
Set-Content -Path "$env:APPDATA\Guilded Companion\quit-for-update" -Value 'quit' -Encoding ascii
for($wait=0;$wait -lt 40 -and (Get-Process 'Guilded Companion' -ErrorAction SilentlyContinue);$wait++){Start-Sleep 1}
if(Get-Process 'Guilded Companion' -ErrorAction SilentlyContinue){'COMPANION STILL OPEN - STOP';exit 5}
"companion quit after $wait s"

# 2 backup, compared file by file
New-Item -ItemType Directory $B,"$B\companion-settings","$B\SavedVariables" | Out-Null
foreach($name in $backupNames){ if(Test-Path "$A\$name"){ Copy-Item "$A\$name" "$B\$name" -Recurse; if(Compare-Object (Get-Tree "$A\$name") (Get-Tree "$B\$name")){"BACKUP DIFFERS $name - STOP";exit 6}; "backup ok $name" } }
Copy-Item "$env:APPDATA\Guilded Companion\config.secure*" "$B\companion-settings"
$saved=0
Get-ChildItem -LiteralPath "$F\WTF\Account" -Directory | Where-Object { Test-Path -LiteralPath "$($_.FullName)\SavedVariables" } | ForEach-Object {
  $to="$B\SavedVariables\$($_.Name)"; New-Item -ItemType Directory $to | Out-Null
  Get-ChildItem -LiteralPath "$($_.FullName)\SavedVariables" -File | Where-Object Name -match '^(Guilded|GoldCandle)' | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination $to
    if((Get-FileHash -LiteralPath $_.FullName).Hash -ne (Get-FileHash -LiteralPath "$to\$($_.Name)").Hash){"BACKUP DIFFERS $($_.Name) - STOP";exit 6}
    $script:saved++; "backup ok $($_.Name)" } }
if($saved -eq 0){'NO SAVED DATA FOUND TO BACK UP - STOP';exit 6}

# 3 unpack, keep the two live data files, install
Add-Type -A System.IO.Compression.FileSystem
foreach($name in $names){ [IO.Compression.ZipFile]::ExtractToDirectory("$Z\$name-v10.3.0-forever.zip",$U) }
Copy-Item "$A\Guilded\Standings.lua" "$U\Guilded\Standings.lua" -Force
Copy-Item "$A\GuildedDungeons\Accepted.lua" "$U\GuildedDungeons\Accepted.lua" -Force
if(Test-Game){'GAME OPENED - STOP before install';exit 3}
foreach($name in $names){ robocopy "$U\$name" "$A\$name" /MIR /IS /IT /R:2 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null; if($LASTEXITCODE -ge 8){"COPY FAILED $name - go back with step 4";exit 7}
  $diff=@(Compare-Object (Get-Tree "$U\$name") (Get-Tree "$A\$name")); "installed $name files=$((Get-ChildItem "$A\$name" -Recurse -File).Count) differences=$($diff.Count)" }
foreach($file in 'Guilded\Standings.lua','GuildedDungeons\Accepted.lua'){ "kept $file : $((Get-FileHash "$A\$file").Hash -eq (Get-FileHash "$B\$file").Hash)" }
"promote fix in place: $([bool](Select-String -LiteralPath "$A\Guilded\Modules\Promotion.lua" -SimpleMatch 'moving to %s, waiting for the game' -Quiet))"
"promote list fix in place: $([bool](Select-String -LiteralPath "$A\Guilded\Modules\Promotion.lua" -SimpleMatch 'module.waitingShares = waitingShares' -Quiet))"
"roster window fix in place: $([bool](Select-String -LiteralPath "$A\Guilded\Util.lua" -SimpleMatch 'guildedMenu' -Quiet))"
"group finder fix in place: $([bool](Select-String -LiteralPath "$A\Guilded\Modules\DungeonScorePanel.lua" -SimpleMatch 'provisional target."' -Quiet))"
"calendar popup fix in place: $([bool](Select-String -LiteralPath "$A\Guilded\Modules\Calendar.lua" -SimpleMatch 'local function takesInvites' -Quiet))"
"layout fix in place: $([bool](Select-String -LiteralPath "$A\Guilded\Modules\Minimap.lua" -SimpleMatch 'local function settlePages' -Quiet))"
foreach($part in 'LeaderSetup','Graveyard','StandingsTable','LootAnswers'){ "$part in place: $(Test-Path "$A\Guilded\Modules\$part.lua")" }
foreach($name in $names){ "$name $((Select-String -LiteralPath "$A\$name\$name.toc" -Pattern '^## Version').Line)" }

# 4 companion last
$prog="$env:LOCALAPPDATA\Programs\guilded-companion"; $since=Get-Date
$proc=Start-Process $setup -ArgumentList '/S' -PassThru; if(-not $proc.WaitForExit(100000)){'installer still running';exit 9}; "installer exit $($proc.ExitCode)"
Start-Sleep 3
"app.asar matches build: $((Get-FileHash "$prog\resources\app.asar").Hash -eq (Get-FileHash "$C\dist\companion\win-unpacked\resources\app.asar").Hash)"
if(-not (Get-Process 'Guilded Companion' -ErrorAction SilentlyContinue)){ Start-Process "$prog\Guilded Companion.exe"; 'started' }
Start-Sleep 25
Get-Content "$env:APPDATA\Guilded Companion\startup.log" -Encoding UTF8 | Where-Object { $_ -match '^(\S+Z) ' -and ([datetime]::Parse($Matches[1])) -ge $since } | Select-Object -Last 25
"companion processes: $(@(Get-Process 'Guilded Companion' -ErrorAction SilentlyContinue).Count)"
foreach($name in $names){ $diff=@(Compare-Object (Get-Tree "$U\$name") (Get-Tree "$A\$name")); "after companion start $name differences=$($diff.Count) $(($diff | ForEach-Object { ($_.InputObject -split '\|')[0] } | Select-Object -Unique) -join ',')" }
exit 0
```

## 3. It is right when

- every `installed ...` line says `differences=0`, and both `kept ...` lines say `True`
- all six `... fix in place` lines and the four `... in place` lines say `True`, and `app.asar matches build: True`
- the three version lines still read **10.3.0**. That is on purpose. Never change them: `10.4.0-test` cannot be read, and the companion would put the released addon back
- after the companion starts, only `\Standings.lua` or `\Accepted.lua` may differ. Its log may say `addon update not needed: up-to-date`

Don't press "Reinstall addon" in the companion. It puts the released 10.3.0 back.

WoW then has to start from zero. A `/reload` is not enough.

## 4. Going back to the build of the morning (`7f0bdf04`)

WoW closed. This puts the addons and the companion back, and keeps the saved data as it is.

```powershell
$ErrorActionPreference='Stop'
$short=(Get-Content 'D:\GuildedRelease\candidate.txt' -Raw).Trim(); if($short -notmatch '^[0-9a-f]{8}$'){'NO CANDIDATE - STOP';exit 2}
if(Get-Process Wow* -ErrorAction SilentlyContinue){'GAME OPEN - STOP';exit 3}
$A='D:\Program Files (x86)\World of Warcraft\_forever_\Interface\AddOns'; $B="D:\GuildedRelease\addons-backup-before-$short"
$setup='D:\GuildedRelease\guilded-10.4.0-test-7f0bdf04-zips\Guilded.Companion.Setup.10.3.0.exe'
foreach($path in "$B\Guilded","$B\GuildedDungeons","$B\GuildedDuels",$setup){ if(-not (Test-Path $path)){"MISSING $path - STOP";exit 4} }
Set-Content -Path "$env:APPDATA\Guilded Companion\quit-for-update" -Value 'quit' -Encoding ascii
for($wait=0;$wait -lt 40 -and (Get-Process 'Guilded Companion' -ErrorAction SilentlyContinue);$wait++){Start-Sleep 1}
if(Get-Process 'Guilded Companion' -ErrorAction SilentlyContinue){'COMPANION STILL OPEN - STOP';exit 5}
foreach($name in 'Guilded','GuildedDungeons','GuildedDuels'){ robocopy "$B\$name" "$A\$name" /MIR /IS /IT /R:2 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null; if($LASTEXITCODE -ge 8){"COPY FAILED $name";exit 7}; "restored $name" }
$proc=Start-Process $setup -ArgumentList '/S' -PassThru; if(-not $proc.WaitForExit(100000)){'installer still running';exit 9}
Start-Sleep 3
if(-not (Get-Process 'Guilded Companion' -ErrorAction SilentlyContinue)){ Start-Process "$env:LOCALAPPDATA\Programs\guilded-companion\Guilded Companion.exe" }
'back on 7f0bdf04'; exit 0
```

The saved data is in the backup's `SavedVariables` folder too. Put it back only if a file is really damaged, because that loses what was played since.

## 5. The short re-check, about 10 minutes

Only what failed on `7f0bdf04`, and a quick look that nothing else moved. The rules of section 6 hold (captures private, nothing written in guild chat, nothing awarded outside the pretend raid, the automatic calendar stays on). WoW started from zero, on the officer character, out of any group, with `/console scriptErrors 1`.

| | Do this | It is right when |
|---|---|---|
| 1 | Click around for the whole re-check | The calendar popup never shows, and no "did not add ... to the calendar event" line comes |
| 12 | Home: press each button once and come back | Each opens its page |
| 6 | `/guilded setup leader`, page 3 (tick and press nothing that sends or saves) | The next raid shows the same hour as Officer, Calendar and as Discord |
| 8 | `/guilded core auto`, then `/guilded sim start`, `/guilded bid start 10 Lionheart Helm`, `/guilded sim bids`, Award on one row and its "Confirm?", last `/guilded sim clear` **before any `/reload`** | Opening the bids says that no raid core is picked. The award says who gets the item **without any GP**, and one line says why none was recorded. If a core was picked by itself, the GP is said and recorded instead: right too |
| 14 | Pick the core set to MS over OS +1: `/guilded core <name>`. Look at Home, Raid, and the last Raids tab. Put the core back after | The tab is called **MS > OS +1**. No "council", no GP box, no GP on that page |
| 15 | On that core: `/guilded sim start`. On the MS > OS +1 page type Lionheart Helm in the item box, press **Open item**, then `/guilded sim council`, wait or press Close now, press Award on the first row, last `/guilded sim clear` **before any `/reload`** | The popup and the rows say main spec or off-spec, the winner reads +1 for the next item, no GP anywhere. "The roll could not start" is expected in a pretend raid when two are level: name the winner with Award selected Player |
| 11 | `/guilded lang fr`, `/reload`. Every page once at **90%** (the smallest the - button gave last time), then press - once more and + twice **with the window open** and look at Raids: Raid, Butin and Options again. Then `/guilded lang auto`, `/reload` | No button lies on another, no text under a button, at every size. The buttons move by themselves when the size changes. A capture of Prêt, Raid, Butin, Options and Donjons |

One line per check: works, does not work, or not tested and why. The release goes out only when nothing here does not work.

## 6. All game checks, about 30 minutes (done on `7f0bdf04` on 31 December)

WoW started from zero, on an officer character, out of any group, with `/console scriptErrors 1`. Take a capture of each check. Captures stay on the PC and in the private chat, never in this public repository.

- Nothing is written in guild chat, and no Share, Publish or Post button is pressed.
- No real EP, GP or loot award: only inside the pretend raid of check 8, which is cleared before any `/reload`.
- No group is posted to the real guild.
- Nobody is promoted except the one character Kevin named, and that rank goes back after.
 One line per check in the report: works, does not work, or not tested.

**The automatic calendar stays on.** Never turn it off, and never suggest it.

| | Do this | It is right when |
|---|---|---|
| 1 | Click around the game world for ten minutes, while doing the rest | "Members are automatically invited to sign up for this event." never shows, and no "[Guilded] The game did not add ... to the calendar event" line comes in chat |
| 2 | `/guilded`, then the Roster admin window, in the small and the large window | It covers neither the menu on the left nor the page tabs |
| 3 | `/guilded promote`, with two long waiting groups open | Each group has its own "+N more", and rows shown plus N is the number in its heading |
| 4 | The group finder's Dungeons page, small window | The grey rules line stays on one row, clear of the first dungeon |
| 5 | Guild, Standings | A table with straight columns; the chosen player's row is lit; Next, Previous and Copy are in view |
| 6 | `/guilded setup leader` | Four pages. The address on the first copies with Ctrl+C. The last one says which guild ranks open the officer tools. **Tick no loot rule** (Next saves a ticked one) and don't press Save loot rule, Add to the guild calendar or Share: they change or send real things |
| 7 | `/guilded graveyard`, See an example, Close the example | The names, times and places fit. The Guild menu has no Hardcore page on this character |
| 8 | `/guilded sim start`, then `/guilded bid start 10 Lionheart Helm` and `/guilded sim bids`. Press Award on one row, then its "Confirm?". Last, `/guilded sim clear` **before any `/reload`** | Bids show as rows, each with its own button. The points are back where they were after the clear |
| 9 | `/guilded supplies` | It names the next raid with flasks and food. Press + once, see the number go up, then - once. No `/reload` in between. With no raid in the next 7 days it says so: then report **not tested** |
| 10 | Raids, Signups | The core's next private raid shows for the player who made it. See the warning below |
| 11 | Every page once in the small window, in French (`/guilded lang fr`, `/reload`, then `/guilded lang auto`, `/reload`) | Nothing cut or covered, no error window |
| 12 | Home: press each button once, and come back to Home | Each opens its page. "Set up my guild" or "Finish setup" shows only while that setup is not finished |
| 13 | If a soulbound drop that can still be traded is **already** in the bags, hover it. Loot nothing for this | The tooltip's trade time says whether the game gives 4 hours or 2. Guilded counts 4 on WoW Forever. No such item: not tested |
| 14 | Pick the core that Kevin set to MS over OS +1 (the coordinator gives its name): `/guilded core <name>`, then look at Home, Raids and Loot. Put the core back as it was after | The loot method reads "MS > OS rolls, +1", and nowhere loot council, GP bids or EPGP as a second method. It needs the companion's newest file: if it still reads loot council, the bot may not have the change yet. Then report **not tested, waits for the bot** |
| 15 | On that core: `/guilded sim start`, `/guilded drop Lionheart Helm`, `/guilded sim council`, wait for the time to run out, press Award on the first row, then `/guilded sim clear` **before any `/reload`** | Main spec comes before off-spec, no GP anywhere, and the winner reads +1 for the next item |

### Core raids: real invites, and the check that stops everything

For the player who made a private core raid on Discord, the addon adds one event to the game calendar and invites **the core's characters and whoever signed up for that raid**, for example a recruit. It does it by itself, once, up to 14 days ahead. For the core's next raid that can happen at the first click after the install, if the calendar has no event for that raid yet. When the raid's time is changed in Discord later, the same event moves with it, at a click after the next `/reload`, and nobody is invited twice. It is what the feature is for. Add or delete nothing by hand.

Look at the game calendar on that day, whether the event is new or was there already:

1. Open the event and take a capture of the whole invite list (private, never in this repository).
2. Compare every name with the core's list in Discord (`/core view`), and then with the sign-ups on that raid's own post.
3. **A name that is not in the core: stop there, do nothing more in the game, and report it at once with whether that player is on the raid's sign-up list.** On the sign-up list, it is right and the check goes on once the coordinator says so. On neither list, the check has failed: a core raid that reaches people outside the core is the fault Kevin was most upset about.
4. Nobody invited at all: nothing leaked, but report it as a fault, with any line the addon wrote in chat. Go on with the other checks.
5. The guild sees no sign-up event for it, and nothing about it was written in guild chat.

### The promote button, on one character only

Only the Initiate that Kevin named on 28 December (the coordinator gives the name). The rank goes back to **Initiate** after. Promote nobody else.

**On this WoW version the page has one shared button for everyone it lists, not one per person.** Its text names who a press moves, so read it before every press.

1. Note that character's rank now. Stop if it isn't Initiate, and report it.
2. Open `/guilded promote`. Go on only if the button names that character **alone**, with nothing but the clicks left after the name.
3. If it says "and N more", names someone else, or the character isn't listed, **press nothing**. Take a capture and report it as not tested. The macro key does the same as the button, so don't use it either.
4. Press once. Good when the button stays, turns grey with "Waiting for the game" for up to about 15 seconds, then lights up again if clicks are left.
5. Read the button again before each next press. Good when the character ends at Member, or at Alt if the bot lists it as an alt, and the row goes away.
6. Put the character back to Initiate in the game's own guild window, and read the rank there to be sure. If the game refuses, report it at once.

### The report

One line per check: works, does not work, or not tested and why. Then any red error text, word for word. The release goes out only when nothing in the list does not work.

## 7. What is new since the build on the PC (`7f0bdf04`)

The layout, loot page, setup hour and bidding fixes of #NNNN, and the officer menu on Discord (#2077, nothing in the addon). The companion is the same.
