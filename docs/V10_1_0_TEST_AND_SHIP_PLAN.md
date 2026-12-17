# 10.1.0: test and ship plan for the PC session (Thursday 17 December 2026, after 5 AM)

Kevin, 16 December 2026: "release is tommorow AM after limit resets and you do all testing". One Claude Code
session on DESKTOP-QLI338Q runs this, after his weekly limit resets at 5 AM Toronto. It tests, then ships, and
writes the results into `docs/V10_1_0_RELEASE_ACCEPTANCE.md`. A failed check stops the release and goes to Kevin
in the main chat. Desktop-control rules: [V8_5_0_GAME_TEST_PLAN.md](V8_5_0_GAME_TEST_PLAN.md) "Ground rules" and
"How to keep it cheap" (Lebowski Holyroller, windowed, read files not pixels, never type a password or code).

The candidate is the open "Release 10.1.0" PR (branch `claude/release-10.1.0`): 10.0.3 (never shipped) plus the
10.1 builds #1731 streamer mode, #1732 raid night shopping list, #1734 Discord status, #1736 `/guilded` anywhere,
#1737 alliance raids, #1738 GoldCandle prices from the companion, #1739 Hardcore death cards. GoldCandle 0.5.2 ships
beside it. Migrations applied by the deploy: 20270504090000_meter_avoidable, 20270505094500_raid_status,
20270505150000_raid_alliances, 20270506120000_hardcore_deaths.

## 1. Automatic, no game (about 30 minutes)

In a clean worktree (`git -c core.autocrlf=false worktree add D:\Kev\Desktop\qgb-rel1010 origin/claude/release-10.1.0`):

1. `npm ci`, `npm ci --prefix companion-app`, `npx prisma generate`.
2. `npm test` (vitest and the Lua suite), `npx tsc --noEmit`, `npm run lint`, `node addon/Guilded/validate-addon.mjs`.
3. `node scripts/release/build-zips.mjs --apply` (zips, `-forever` editions, `addon:verify-editions`),
   `npm run dist --prefix companion-app`, `npm run companion:selftest` (must print `"selfTest":"ok"`),
   `npm run goldcandle:zip`. `git checkout -- addon` afterwards (line endings).
4. `gh pr checks` on the release PR: every check green.
5. Companion on this PC from the new installer (it replaces the running one; close it first): its log shows the
   GoldCandle prices line (GP5: "GoldCandle prices filled in (…, N items)") and
   `_forever_\Interface\AddOns\GoldCandleData\Prices.lua` exists; Advanced > Discord status shows the section (#1734).

## 2. In game, by the session itself (desktop control, about 45 minutes)

Install by copy at the character screen (back up the old folders to `backups/addon-before-10.1/`): `addon\Guilded`
(skip `Standings.lua`), `GuildedDungeons`, `GuildedDuels`, `GoldCandle` from the worktree. 10.1 adds new files
(Modules\EnemyList.lua, Modules\Hardcore.lua), so restart the client: close WoW and press Play in Battle.net
(it opens the character screen by itself). If Battle.net or WoW asks for a password or an authenticator, stop and
ask Kevin. Then, on Lebowski Holyroller, with `/console scriptErrors 1`:

| Check | How | Pass |
|---|---|---|
| Version, no errors | `/guilded` and a `/reload` | 10.1.0, no Lua error window |
| Combat close (#1712) | open the window from the minimap, attack a low-level mob near town, press X | window closes in combat |
| Enemy list (#1708, E3) | `/guilded enemies` | the list opens |
| Meter (#1720, #1728) | after that fight, out of combat, `/guilded probe meter` | `API true`, seconds read; `a=` shows a number or `-` (solo may be 0) |
| Streamer mode (#1731) | `/guilded streamer`, open Home, then turn it off | the top line shows; gold and Discord name masked |
| Hardcore (#1739) | `/guilded hardcore` | says on or off; on a Hardcore realm only, `/played` then the companion upload |
| GoldCandle prices (#1738, GP6) | after the companion line, `/reload`, `/gc market` | names the house, faction, item count and age |
| GoldCandle 0.5.2 and #1728 | at the auction house: Post tab before any scan; Craft tab with a profession window open | items show a price; prices filed under Horde or Alliance, not Neutral |
| Offline whispers (#1710) | passive: keep `/chatlog` on while guildmates log off during the session | no "No player named" lines; `/guilded diag` shows the whisper was not sent |

Leave WoW as found. Discord checks by page text in Kevin's signed-in Chrome on Discord web (test server
"Kevmister28's server" first): `/readiness` with a planned raid shows the "Raid night shopping list" box after a
`/guilded consumes` scan (#1732, needs the deploy); `/leaderboard board:survivors` answers (#1739).

Alliance raids (#1737, migration 20270505150000_raid_alliances; steps from [RAID_ALLIANCES.md](RAID_ALLIANCES.md)),
after the deploy, by page text in Kevin's Chrome. A test server only allies with another test server, and the
main server's posts are seen by members, so run it on two test servers: Kevmister28's server (A) and a second
test server (B). The session makes B itself (Kevin, 16 December: "the pc session makes it"):
0. In Kevin's Chrome on Discord web: Add a Server > Create My Own > For me and my friends, name it
   "Guilded test B". Add Guilded with the same invite link Kevmister28's server used (the website's Add to
   Discord button), only to "Guilded test B", keeping the permissions it asks for. In B run `/setup` and set a raid
   sign-up channel. From A (or any server with the owner console), mark B as a test server:
   `/guilded-console test on:true server:<B's server id>` (docs/OWNER_CONSOLE.md). If "K Caron Projects", already
   marked test, still has the bot and a sign-up channel, use it as B instead of making a new one.
1. A, as officer: `/raid alliance create name:Test alliance`, then `/raid alliance invite`; note the code.
2. B, as officer: `/raid alliance join code:<code>`; `/raid alliance info` in either server lists both guilds.
3. A: post a test raid with 1 tank, then `/raid alliance share raid:<it>`; a copy appears in B's sign-up channel.
4. Sign up as Tank in A; both posts show the name.
5. A: start the raid, `/raid alliance attendance` (pick who came), `/raid alliance loot` for a player, then
   `/raid alliance ledger` in B shows it.
6. `/raid alliance leave` in B removes its copy; then in A to end the alliance. Leave no test raid posted.

## 3. What needs Kevin or other players

- **Kevin's yes, then the session does it:** Discord Developer Portal > Guilded's app > Installation: tick
  **User Install** (keep Guild Install, `applications.commands` scope) before `/guilded profile` anywhere (#1736)
  can be tested; it changes the live app's install options.
- **Other players or a later night (checked after the release, not blocking):** a raid boss kill for the "Guilded
  recorded" line and the kill card, Hyjal x/13 (#1714, #1716, #1724); a group dungeon for the DPS/HPS line on the
  run card, the Season 2 route target on the end-of-run card and a real `a=` total (#1713, #1720, #1728); a PvP death for the killer's name (#1708); a real alliance raid with a second guild (#1737); a real Hardcore death card (#1739, a throwaway level 1 Hardcore character works if Kevin
  wants one).
- **Kevin, at a time that suits him (not blocking):** the alliance waitlist and move-up (steps 4 and 5 of
  RAID_ALLIANCES.md) need a second Discord account signing up as Tank on B's copy. Waiting on that account:
  Kevin creates it himself (16 December: "we will create one"); the session never creates or signs in to an
  account. Once it exists and has joined "Guilded test B", the session asks Kevin to sign up as Tank with it.
- **Kevin at the keyboard only if asked:** a Battle.net password or authenticator prompt; a `gh auth login` or
  `npx wrangler login` browser sign-in if either has lapsed.

## 4. Ship (after sections 1 and 2 pass)

1. Merge the "Release 10.1.0" PR; wait for green CI on main.
2. `redeploy-oracle.bat --yes` from `C:\Users\Kev\Desktop\Quebec Gold Bot` on clean main (applies the four
   migrations); check `127.0.0.1:8787/health` on the server and the bot online in Discord.
3. In the worktree, now at main: rebuild the zips and installer if main moved (step 1.3), then
   `gh release create v10.1.0 "%USERPROFILE%\Desktop\guilded-release-10.1.0\*" --title "Guilded 10.1.0" --notes-file docs\V10_1_0_RELEASE_NOTES.md --latest`.
4. `node scripts/release/upload-installer.mjs --apply` (server and R2).
5. `node scripts/release/curseforge.mjs --apply` from the bot folder (its `.env.local` has the token); GoldCandle
   0.5.2 (`dist\preview\GoldCandle-v0.5.2-preview.zip`) goes to its own CurseForge project 1856816 as a Beta for
   WoW Forever (not in `curseforge.mjs`: upload on authors.curseforge.com in Kevin's Chrome).
6. Website PR: `site/releases.json` (10.1.0, installer size and sha256, `addonZips` from `SHA256SUMS`, CurseForge
   links once approved), then `node scripts/release/sign-feed.mjs --apply` with `GUILDED_RELEASE_SIGNING_KEY` set to
   the key file (never print it); merge when green. Then add the `data/releases.json` 10.1.0 entry's date if needed.
7. From Duet (no PC needed): tag Cardstead `v4.10.1` (pokeflip-studio; goes straight to Play production, full
   rollout) and GoldCandle Android `v1.7.0` (Trading-Wow tag ref only; its workflow makes the GitHub release).
8. Play Console uploads, in Kevin's Chrome or by Kevin: GoldCandle 1.7.0 bundle (Trading-Wow run 49791163239),
   Guilded app 1.2.0 (39) and Trash Pull 0.12.0 (21) (Guilded runs 49789403772 and 49789406722). Rebuild those two
   first, because the phone app's Expo packages moved to their newest patch versions on 16 December evening
   (expo 58.1.4, expo-notifications 58.1.12, expo-updates 58.0.24, react-native-worklets 0.13.3, to keep the
   `expo install --check` step green) after those builds were made (`mobile-store-build.yml`, `game-store-build.yml`).
9. Microsoft Store 10.1.0.0 once the earlier submission passes certification (by hand, docs/MICROSOFT_STORE_MSIX.md).
