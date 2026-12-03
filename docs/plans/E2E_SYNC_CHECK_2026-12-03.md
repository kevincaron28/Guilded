# End-to-end sync check, 3 December 2026

The owner wrote: "pvp deaths and kills dont seem to show up on leaderboards, the full audit was to see if every single module is
working and sync, and show up on leaderboards". The 3 December code audit (`AUDIT_2026-12-03_*.md`) only read code. This check follows
the data of each module along its whole path, with evidence at every step:

1. the addon records it (the key it writes in `GuildedDB`);
2. the owner's real data on this PC, read-only (`WTF\Account\77911595#2\SavedVariables\Guilded.lua`, the companion's `startup.log`);
3. the companion exports and uploads it (`companion/lua-export-content.mjs`, `delta.mjs`, `device-sync.mjs`);
4. the bot stores it (`src/companion-api.ts`, the service, the Prisma table);
5. the boards show it (Discord, guildedwow.com fetched live on 3 December, the phone app).

The owner's saved file was parsed with the companion's own `readDatabase` and export functions, so the counts below are what the
companion really sends. No database query, no server access, no game. Server-side counts are left as SQL for the coordinator (end).

## Summary

| Module | Status before | Where it stopped | Fix |
|---|---|---|---|
| World PvP kills and deaths | **Broken on the boards** | Boards dropped every player whose week had deaths but no kill; "Map 2548" | #1348 (bot) |
| Dungeon runs | OK | | |
| Duels | **Partial** | Unsigned PCs never sent outside duels; old guild duels never reached the global ladder | #1352 (companion + backfill script) |
| Battlegrounds | **Not recording in game** | The addon never started a capture on the owner's PC (`sequence` 0) | Owed: in-game check (below) |
| Raid boss kills | OK as wired | Untestable before 9 Dec; each boss needs owner approval (#1332) | |
| Achievements and milestones | **Broken** | Saved under the first name; the bot wanted the full name | #1350 (bot) |
| Race to 60 / levels | OK to the bot | Race to 60 page cut before the guild filter (another worker's area) | Reported |
| Professions and recipes | OK (signed-in only) | No public page, by design | |
| Guild roster | OK | Guild page "Members" counts Discord members, not the roster | Note |
| Guild events | Partial | The game's event log syncs; the addon's own 9.5.0 events feed is never exported | Follow-up |
| Guild bank | **Broken** | Tab 1 dropped by the companion; gold saved as 0 by the addon | #1351 (companion + addon) |
| Calendar | No data to check | 0 events in the saved file | |
| Ledger | No data to check | No EP or GP on any PC; officer uploads only | Needs one award |
| Community points | OK by design | Deaths score nothing; Discord only; unsigned members earn none | |
| Linked characters | Partial | The addon shows every account character as "Linked to Discord" | Follow-up |
| Standings feed back to the game | OK | | |

All four PRs are against main, additive on the wire, no version bump, no migration.

## 1. World PvP kills and deaths

**Root cause of the owner's report.** The data reaches the bot. The boards then dropped it: `top()` in `src/services/leaderboard-pvp.ts`
(website PvP board, guild page, player page) and `worldPvpStandings()` / `worldPvpWeekLine()` in `src/services/world-pvp.ts` (Discord PvP
ladder, daily recap, weekly report) kept a player only when they had a kill, a defend or a call answered. A week of deaths alone hid the
player, and their deaths left every total.

| Step | Evidence |
|---|---|
| Addon | `Modules/WorldPvP.lua`: kills from the honor line and the honorable-kills statistic (`PLAYER_PVP_KILLS_CHANGED`, #1216), victim names (#1220), deaths on `PLAYER_DEAD` only when Call for help confirmed an enemy attack in the last minute (#862), map id and position per event (#902). Saved as `GuildedDB.worldPvp`: `total`, `week`, `prev`, `recent`, `deathsRecent`, `events`. |
| Owner's data | Total 13 kills, 36 deaths since 1794189407. Week 2969 (now): 0 kills, 4 deaths. Week 2968: 7 kills, 5 deaths. 43 events with a place (30 deaths, 13 kills), newest 3 Dec 11:06 UTC; 12 of them on map 2548 "Riverglades". |
| Companion | `exportWorldPvp`: this week and the week before (`worldPvp` blocks with deaths) plus `pvpEvents` (newest 500, sent because the bot announces `pvp-events`). The companion is signed in ("Your character is linked to your Discord account", uploads at 09:44 and 11:34 UTC on 3 Dec). |
| Bot | `companion-api.ts` "world-pvp" and "pvp-events" steps, only with `pairedMemberId` (a signed-in member). `WorldPvpWeek` (keeps the larger count per week), `WorldPvpEvent`. |
| Website | PvP, all weeks: Lebowski Holyroller 13 kills, 34 deaths, 1 helped (matches the file; the last 2 deaths are this week's). PvP, this week: only 2 players, "Kills 2, Deaths 3", while the zone table on the same page counts 12 deaths. The owner's 4 deaths this week are missing. The zone table shows "Map 2548". |
| Discord | Same filter in `worldPvpStandings`; the recap and weekly lines had no deaths. |
| Phone app | Links to the website PvP page (`mobile/src/stats/StatsTab.tsx`); no PvP view of its own. |

**Fixed in #1348:** deaths-only players are listed (below everyone with a kill; sorting unchanged); the recap and weekly report lines carry
the guild's deaths; map 2548 is named Riverglades (`OFF_MAP_ZONES` in `pvp-zones.ts`). No backfill: the rows are already stored.

**By design, unchanged, worth knowing:**
- A not-signed-in (device) companion sends no world PvP at all (`deviceUploadSchema`, companion-device.ts: "world PvP belongs to a linked
  member"). Those players' kills and deaths never reach a board. The SQL below counts how many devices are unsigned.
- A death counts only when Call for help saw an enemy player attack first (no combat log on Forever).
- Exact kill and death points on the map appear only where three members have some (`MIN_DOT_MEMBERS`); the zone itself is still lit.
- Only this week and last week are uploaded: a PC whose companion did not run for two weeks loses those weeks' counts.

## 2. Dungeon runs: OK

308 runs in the file (242 completed, 66 abandoned), newest 3 Dec 09:47 UTC; all but 8 relayed ones from today are in the bot's accepted
refs. `exportDungeonRuns` → `importDungeonRuns` (signed) or companion-device.ts (unsigned, completed runs only, newest 50). Live
/dungeons/: all 22 dungeons named, Lebowski Holyroller #13 (734). Small leftover: a "Test Dungeon" entry in the public dungeon filter.

## 3. Duels: partial, fixed in #1352

- Guild duels: 5 in the file (newest 20 Nov). Accepted only from the duel's own player's signed-in companion (`duels.ts`). The guild board
  (`guild/quebec-gold/duels.json`) shows the owner's duel with Blunt Cruising (13 Nov).
- **Break 1:** guild duels reach the global ladder only when an upload counts them for the first time (`mirrorGuildDuels` on `duels.fresh`,
  addon-import.ts). Duels counted before that step are not on /leaderboards/duels/ (6 duels live; the Blunt Cruising duel is missing).
  #1352 adds `scripts/backfill-guild-duel-mirror.ts` (dry run by default).
- **Break 2:** duels against outsiders: the bot accepts them from an unsigned companion since 9.4.2 and issues the #1340 proof challenge, but
  `deviceUploadBody` never sent them. #1352 sends them (this PC's own, newest 200).
- Design, unchanged: guild duels from an unsigned companion are refused; two players without a companion are not carried.
- Cosmetic: two rows show the old realm "CAMWOWUS2Realm2PvP"; the main gets credit for an alt's win ("Lebowski Holyroller 1-1").

## 4. Battlegrounds: not recording in game (owed: in-game check)

`GuildedDB.battleground`: `reports` empty, `sequence` 0, so a capture never started on this PC. Capture depends on modern-client calls
(`C_PvP.IsRatedSoloRBG`, `C_PvP.IsBrawlSoloRBG`, `GetActiveMatchBracket`, `C_GameRules.IsHardcoreActive`) and the `PVP_MATCH_*` events
(`Battleground.lua:34-46`, `:111-114`); `docs/BATTLEGROUND_CAPTURE_PILOT.md` says it was never checked on a real client. Companion and bot
are wired (signed-in only, consent set by the addon). Live /pvp/: "Battlegrounds, last 30 days 0".
Next step needs the game: in a battleground, `/guilded bgcapture` (prints ON or OFF), then `/reload` and send the saved file. If OFF,
make the solo-RBG and brawl checks optional and fall back to `UPDATE_BATTLEFIELD_STATUS` + `GetBattlefieldWinner`. Not changed here:
guessing at client APIs without a reading would be a blind change.

## 5. Raid boss kills: OK as wired

`RaidProgress.lua` saves `raidProgress.kills` on `ENCOUNTER_END` in a raid (empty now, as expected). Exported for signed and unsigned
uploads. The bot refuses kills before 9 Dec 23:00 UTC, needs 3 guild members and 40% of the raid, and (#1332) the owner's approval per
boss before the public board shows them. On 9 Dec: `/guilded-raidkills unknown`, then approve.

## 6. Achievements and milestones: broken, fixed in #1350

`Milestones.lua:75` keys them by `UnitName("player")`, which on Forever is the first name only: the file has 35 rows under "Lebowski" and
"Highpriest" (7 level, 19 profession, 6 in-game achievements, 2 HK, 1 duel), newest 30 Nov. The bot holds "Lebowski Holyroller" with a
game id, so a member's upload dropped every row (`personalSnapshot`, companion-access.ts) and `importMilestones` (duels.ts) refused them
even from an officer (its loose first-name rule skips rows with a game id). Live player page: "In-game achievements (1/1) Novice Paladin";
Explore Thousand Needles (ach:846) and Explore Arathi Highlands (ach:761) missing. #1350 accepts a bare first name of the member's own
character. The companion resends every milestone each upload, so they arrive by themselves after the deploy.

## 7. Race to 60 and levels: OK to the bot

`myCharacters`: Lebowski Holyroller level 43 (3 Dec 11:24 UTC); the players page shows 43. The leaderboard character page shows 41 (taken
from run data). Race to 60 page (another worker's area): `public-levels.ts:83` cuts to 5,000 rows before the guild filter, so with 4,907
level-60 characters the guild-filtered page can show none of the guild.

## 8. Professions and recipes: OK (signed-in only)

`db.recipeBook`: 80 players, 318 profession lists, newest 3 Dec 10:11. 279 recipe lists exported, stored in `RecipeKnown`. Shown on Discord
(profession board) and the signed-in Artisans page; no public page by design. Unsigned companions send professions and levels only.
Craft orders: no actions in the file, nothing to prove.

## 9. Guild roster, events and bank

- Roster: complete snapshot of 391 members (3 Dec 11:31) exported and stored. The public guild page's "Members 142" counts Discord
  members (`public-leaderboard.ts:625`), not the roster.
- Events: the game's event log (890 rows) is exported (newest 500) and stored in `GuildEventEntry`. The addon's own 9.5.0 feed
  (`db.guildEvents.list`, 127 rows) is never exported. Follow-up, not a break of a board.
- **Bank, fixed in #1351:** (a) the addon saves tabs as a Lua list, `readDatabase` makes it a JS array, and `exportGuildBank` read the key as
  the tab number: tab 1 was dropped and other tabs shown one lower (reproduced). (b) A scan reads 0 gold before the server answers: 17 of 24
  gold readings and the saved contents are 0 on a bank holding 1,118,594 copper. Needs a client release.
- Bank logs (owed in-game check): read only on `GUILDBANKLOG_UPDATE`; the money log is unchanged since 20 Nov although the bank was
  opened on 3 Dec, so donor cards are stale.

## 10. Ledger, community points, links, standings feed

- Ledger: no EP or GP anywhere (both `epgp` tables empty, every Standings row 0/0). The path exists (officer uploads only: member uploads
  strip `epgpTransactions`). To prove it, an officer awards EP once.
- Community points: computed from duels, battlegrounds, world PvP kills/defends/calls and dungeons (`community-ingame.ts`). Deaths score
  nothing, by design. Shown on Discord only. Members without a signed-in companion earn none.
- Linked characters: both owner characters confirmed. Follow-up: `companion/standings.mjs:140` marks every account character
  `confirmed: true`, so the addon shows "Linked to Discord" for a provisional link too. Additive fix: an optional `confirmedAccounts` list.
- Standings feed: rewritten 139 times today; carries what it should. It carries no community points, duel rating or world PvP totals (none
  are shown in game).
- Open item: carried run `QG-20261129-022544-Une_Piasse` has had no receipt for 2 days ("1 sent, 0 accepted, 1 not answered yet", 80
  times since 1 Dec 09:20 UTC). SQL below.
- Website: one fetch of /forever/leaderboards/ returned the 404 page, then 200 three times. Worth watching.

## SQL for the coordinator (read-only)

```sql
-- The owner's member and guild ids, used below as :mid and :gid
SELECT c.name, c."memberId", m."guildId", c."confirmedAt", c."linkEvidence", c.level FROM "Character" c JOIN "Member" m ON m.id = c."memberId"
 WHERE c.name IN ('Lebowski Holyroller', 'Highpriest Cheech');

-- 1. World PvP: expect week 2969 = 0 kills / 4 deaths, 2968 = 7 / 5
SELECT "weekKey", kills, deaths, defends, helped FROM "WorldPvpWeek" WHERE "memberId" = :mid ORDER BY "weekKey" DESC LIMIT 4;
SELECT kind, count(*), max(at) FROM "WorldPvpEvent" WHERE "memberId" = :mid GROUP BY kind;
-- Players the deaths-only filter hid this week (what #1348 brings back)
SELECT count(*) FROM "WorldPvpWeek" WHERE "weekKey" = 2969 AND kills = 0 AND defends = 0 AND helped = 0 AND deaths > 0;
-- Unsigned companions: their world PvP, guild duels, milestones and bank never reach the bot
SELECT count(*) FILTER (WHERE "claimedMemberId" IS NULL AND "revokedAt" IS NULL) AS unsigned,
       count(*) FILTER (WHERE "claimedMemberId" IS NOT NULL AND "revokedAt" IS NULL) AS claimed,
       count(*) FILTER (WHERE "claimedMemberId" IS NULL AND "revokedAt" IS NULL AND "lastSeenAt" > now() - interval '7 days') AS unsigned_active_7d
  FROM "CompanionDevice";

-- 3. Duels: guild duels vs the global ladder (before and after the backfill)
SELECT count(*) FILTER (WHERE counted AND NOT archived) AS counted, max("endedAt") FROM "DuelResult" WHERE "endedAt" >= '2026-11-13';
SELECT count(*) FROM "PublicDuel";
SELECT count(*) AS reports, count(*) FILTER (WHERE "deviceId" IS NOT NULL) AS via_device FROM "PublicDuelReport";

-- 4. Battlegrounds
SELECT status, count(*), max("endedAt") FROM "BattlegroundReport" GROUP BY status;

-- 6. Milestones: expect only a few for the owner before #1350, 35 after the next upload
SELECT kind, count(*), max("reachedAt") FROM "MemberMilestone" WHERE "memberId" = :mid GROUP BY kind;
SELECT kind, count(*) FROM "MemberMilestone" GROUP BY kind;

-- 9. Bank: expect money 0 and tab numbers one lower before #1351 ships
SELECT "observedAt", money, tabs FROM "GuildBankContents" WHERE "guildId" = :gid;
SELECT kind, count(*), max("createdAt") FROM "GuildBankTransaction" WHERE "guildId" = :gid GROUP BY kind;

-- 10. Ledger, carried run
SELECT count(*), max("createdAt") FROM "EpgpTransaction" WHERE "guildId" = :gid;
SELECT kind, key, status, "createdAt" FROM "CarriedRecord" WHERE key LIKE 'QG-20261129-022544%';
```

## Backfill for the coordinator

`scripts/backfill-guild-duel-mirror.ts` (#1352), after that PR is deployed:

```
npx tsx scripts/backfill-guild-duel-mirror.ts            # dry run: does the work in a transaction, prints, rolls back
npx tsx scripts/backfill-guild-duel-mirror.ts --apply
```

No other backfill is needed: world PvP rows are stored already (#1348 only changes what the boards show), and milestones and bank data are
resent by every upload (#1350, #1351).

## Still owed (needs the game or a person)

- Battlegrounds: `/guilded bgcapture` inside a battleground, then `/reload`, then read the saved file.
- Guild bank logs: open the bank, wait for the log tabs to load, `/reload`, check `guildBankLog.money` grows.
- Ledger: one officer EP award, then the companion upload, then the standings line in game.
- Raid kills: 9 Dec night, approve each boss.

## Second pass, afternoon of 3 December (after #1348, #1350, #1351, #1352 were merged and deployed)

A second worker repeated the check against the live site after the coordinator merged and deployed the first four fixes (bot 9.5.10,
`/health` "database ok"). Same evidence rules: live pages, the code, workerd (Miniflare) and vitest; no database, no server, no game.

| Module | Now | Evidence (3 Dec, about 16:00-16:45 UTC) |
|---|---|---|
| World PvP kills and deaths | **OK on the website** | PvP, this week: 6 players, "Kills this week 6, Deaths 13". Lebowski Holyroller 0 kills / 4 deaths (the saved file's week 2969), Arthas Desmeumeu 0 / 5, Tuningphil Evilmaster 0 / 1: the deaths-only players #1348 brought back. Zone table: "Riverglades 1 4". Discord ladder and recaps use the same fix (`world-pvp.ts`, merged); not seen in Discord from here. |
| Duels | **OK** | Duel ladder "Counted duels 7" (was 6): Highpriest Cheech 1-0 and Blunt Cruising 0-1 of 13 Nov are now listed, so `backfill-guild-duel-mirror.ts --apply` ran. |
| Achievements and milestones | Not seen yet | The owner's player page failed 4 of 6 loads (below); the fix needs the next companion upload anyway. |
| Linked characters | **Broken in game, fixed in #1360** | The bot sent every character it held for the member and the companion wrote each one as confirmed (`standings.mjs:140`), so a character held only as reported showed "Linked to Discord as ...". The addon already has "Reported, not confirmed" (`CompanionLink.lua:119`); nothing ever sent it. |
| Public pages under load | **Breaks pages** (new) | See "Pages that fail after 17 seconds". |
| Unsigned companions | **By design, the largest gap left** | See "What an unsigned PC never sends". |

### Pages that fail after 17 seconds

Timed with curl (one request at a time, a fresh address each time so no stored copy was used):

| Page | Loads | Slowest good answer | Failures |
|---|---|---|---|
| /forever/leaderboards/ (overview) | 4 | 4.5 s | 0 |
| /forever/leaderboards/duels/ | 4 | 6.8 s | 0 |
| /forever/leaderboards/dungeons/ | 7 | 13.5 s | 1 |
| /forever/leaderboards/pvp/ | 13 | 16.3 s | 4 |
| /forever/players/<owner's profile> | 6 | 11.4 s | 4 |
| /health | 3 | 0.8 s | 0 |

Every failure took 17.1 s, which is the Worker's origin budget (`ORIGIN_BUDGET_MS`, `worker/index.mjs:57`), and answered
`500` with the 17-byte body `error code: 1101` (Cloudflare: the Worker threw). Ten minutes later the same PvP page answered in
0.3 to 2 s five times in a row: the bot is slow in bursts, not always.

Two separate problems:

1. **The live Worker throws instead of answering.** The repo's Worker run in workerd (Miniflare, the compatibility date of
   `wrangler.jsonc`) with a bot that answers after 25 s returns the branded 503 "Back in a moment" page for a browser (17.06 s)
   and the JSON 502 for anything else (17.77 s), as `worker-page-resilience.test.ts` expects. Live, both kinds of request get 1101.
   So the deployed Worker differs from main, or Cloudflare's runtime behaves differently from workerd there. It needs
   `wrangler tail` during a slow minute, which this check may not run (owner rule). A visitor then sees a bare error, not the
   stored copy or the branded page.
2. **The bot renders some pages slowly.** The player profile's run query
   (`player-profiles.ts:108`) matches up to 25 characters with case-insensitive `equals` on `PublicRunPlayer.character`, which
   Prisma sends as `ILIKE`: the `(character, realm)` index cannot serve it, so each load scans the table. The PvP and dungeon
   pages are slow in the same bursts; their queries look bounded (`leaderboard-pvp.ts:59-67`). No change made without a
   measurement: the EXPLAIN below shows which query to fix.

### What an unsigned PC never sends

A companion that is not signed in with Discord (a "device") sends dungeon runs, levels, professions, raid kills and outside duels
only (`deviceUploadSchema`, `companion-device.ts:131`). Its world PvP, guild duels, milestones, battlegrounds, guild bank and
recipes are dropped on purpose: the bot has no member to file them under, and taking them would let any install write any
guildmate's numbers. On the PvP board only 6 Quebec Gold players appear against a roster of 391; most of the difference is
members who do not play PvP, but every member whose PC is unsigned is missing whatever they do. The count is the first SQL below.
Changing this is an owner decision (attribute a device's PvP to a roster character it reported, as for dungeon runs, with the same
trust rules), not a fix.

### SQL for the coordinator (second pass, read-only)

```sql
-- How many companions are unsigned and active: their world PvP, milestones and guild duels never reach a board.
SELECT count(*) FILTER (WHERE "claimedMemberId" IS NULL AND "revokedAt" IS NULL AND "lastSeenAt" > now() - interval '7 days') AS unsigned_active_7d,
       count(*) FILTER (WHERE "claimedMemberId" IS NOT NULL AND "revokedAt" IS NULL AND "lastSeenAt" > now() - interval '7 days') AS signed_active_7d
  FROM "CompanionDevice";

-- Characters the addon will now show as "Reported, not confirmed" instead of "Linked to Discord" (#1360).
SELECT g.name AS server, count(*) FILTER (WHERE c."confirmedAt" IS NULL) AS reported_only, count(*) AS total
  FROM "Character" c JOIN "Member" m ON m.id = c."memberId" JOIN "Guild" g ON g.id = m."guildId"
 WHERE c."detachedAt" IS NULL GROUP BY g.name ORDER BY total DESC LIMIT 10;

-- Milestones after #1350 (expect the owner's 35 once his companion has uploaded since the deploy).
SELECT kind, count(*), max("reachedAt") FROM "MemberMilestone" WHERE "memberId" = :mid GROUP BY kind;

-- The player profile's run query, as Prisma sends it (one character shown; the page sends up to 25 of these ORs).
EXPLAIN (ANALYZE, BUFFERS)
SELECT r.id FROM "PublicRun" r
 WHERE r.status = 'ACCEPTED' AND EXISTS (SELECT 1 FROM "PublicRunPlayer" p WHERE p."runId" = r.id
   AND p.character ILIKE 'Lebowski Holyroller' AND p.realm ILIKE '')
 ORDER BY r."endedAt" DESC, r.id LIMIT 50;
SELECT count(*) FROM "PublicRunPlayer";

-- What the slow bursts are (needs pg_stat_statements; skip if it is not installed).
SELECT round(mean_exec_time) AS ms, calls, left(query, 160) FROM pg_stat_statements ORDER BY mean_exec_time DESC LIMIT 15;
```

### Still owed after the second pass

- The 1101 answers: `wrangler tail` on the website Worker while a page is slow (owner or a session allowed to run wrangler).
- The slow bursts: the EXPLAIN and `pg_stat_statements` above, then an index or a query change.
- Battlegrounds, bank logs, one EP award, raid kills on 9 Dec: unchanged from the first pass.
- Unsigned PCs: the owner decides whether a device's world PvP and milestones should count.
