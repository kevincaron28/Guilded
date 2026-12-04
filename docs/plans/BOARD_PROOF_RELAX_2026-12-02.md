# Board proof relax (2 December 2026)

Owner, 2 December 2026: "let's make the proof for the leaderboards less strict; not a lot of people use the addon, so we need to populate
the leaderboards to make sure more people want to use it."

Direction given:
- single-reporter and addon-only data counts publicly;
- reported characters show with a small "reported" tag instead of being hidden;
- Season 2 keeps working;
- new sources fill the boards (Blizzard's WoW Forever API).

The protections that stay:
- the raid kill rules of #1332;
- no posting for a guild without signing in;
- the rate limits;
- officer and owner voids and excludes on every board that opens up.

No production data was read. Row counts below are therefore described, not counted; "How to measure" gives the queries for someone with
database access.

## 1. Where the proof gates are (before this change)

### Dungeon runs

Most of this was already open: single-witness since 13 November, `docs/plans/SINGLE_WITNESS_2026-11-13.md`.

| Gate | Where | Requires | Holds back |
| --- | --- | --- | --- |
| Basic sanity | `dungeon-rules.ts:155` `validateRun`, `public-runs.ts:52` `checkPublicRun` | completed, at most 30 days old, the uploader in the run, plausible boss timings | broken or impossible uploads only |
| Agreement | `public-runs.ts:316,469` | uploads of one run must agree, else `DISPUTED` | disputed runs (rare) |
| Season evidence | `public-score.ts:94-106`, `dungeon-rating.ts:187-200` | current-v1 (Season 1 and Season 2, owner decision 30 Nov): the addon's final boss, 7.4 evidence, 50% presence. current-v2 adds the observed start, a native checkpoint and 80% known presence | pre-7.4 rows and runs without a final boss |
| Device lane | `run-trust.ts:149`, `companion-device.ts:576,620` | `SINGLE_WITNESS=true`: no anchor. The PC is not excluded, the run is plausible (`holdsRun`), 20 runs per PC per day | held runs only (`DungeonRunWitness.status='held'`) |
| Carried runs | `carried-runs.ts:45-107`, `relay-public.ts:109-139` | one carrier; the 9.3.8 presence proof only for a v2 season | nothing under v1 |
| Guild lane | `public-runs.ts:517-533` `publishGuildRuns` | the guild shares (`publicDungeonRuns`), not a test server, 30 days, started after `publicDungeonRunsSince` | every run of a server whose sharing is off |
| Guild scores | `public-leaderboard.ts:553-558` `guildRoster` | a run counts for a guild only through its members' **linked** characters | **every guildmate who never linked a character** |
| Hidden profiles | `public-leaderboard.ts:359-391` | `PublicProfileHidden` | by choice, kept |

### Duels

| Gate | Where | Requires | Holds back |
| --- | --- | --- | --- |
| Device checks | `duel-integrity.ts:22`, `duel-global.ts:173-178` | challenge, chain and evidence are optional by default; 2 flags hold | very little |
| **Carried duels** | `duel-global.ts:247` (before) | held until the other side's own report, or until two members carried both sides | **every addon-only player's duel that a companion carried** |
| Caps | `duel-rules.ts` | 5 per pair per day, 25 per reporter per day | spam only |
| Server sharing | `public-leaderboard.ts:500` | a report from a guild server counts only if that server shares | reports from non-sharing servers |
| Exclusion | `PublicDuelExclusion` | read in two places, **never written** | nothing: there was no tool |

### Other boards

| Board | Gates | Holds back |
| --- | --- | --- |
| World PvP | signed-in member only (`companion-api.ts:1893`), weekly caps, sharing servers (`leaderboard-pvp.ts:45-67`) | non-sharing servers; addon-only players (kept: no posting for a guild without signing in) |
| Battlegrounds | signed-in member, `PROVISIONAL` status, 30 days | conflicts only |
| Achievements | `achievements-web.ts:23-28`: ACTIVE, not test, server approved | non-members |
| Race to 60 | Discord board only (`race-board.ts`); **no public page** | **all of it** |
| Directory / players | `guild-directory.ts:39`, `player-profiles.ts:58-100` | non-sharing, test and hidden servers |
| Confirmed vs reported | `character-trust.ts:63` is information only; no public gate reads it | nothing; there was no tag either |
| Blizzard Armory | `armory-sync.ts` every 6 h; shown only in the /g roster section | its levels and classes never reached a board |

### Void and exclude tools before this change

- Dungeon runs:
  - `/officer dungeon invalidate` stops only the guild copy;
  - **no tool removed a published public run**;
  - `/officer dungeon flagged` excludes a PC for new device runs.
- Duels: none.
- PvP: none.
- Achievements: none.
- Per-character public hide: self-service only. `Member.raceHidden` has no writer.

## 2. What this change does

### Relaxed

| # | Change | Where |
| --- | --- | --- |
| R1 | **A duel carried by a signed-in member's companion counts at once**, like the author's own report, within that member's daily allowance (`carriedConfirmationsPerDay`, 20). A bare device's carry stays held until the other side's own report: one person can register many devices (audit #3). | `duel-global.ts` (`memberCarried`) |
| R2 | **The guild's in-game roster counts for its public scores.** `guildRoster` adds the `GuildRosterEntry` rows that members' addons uploaded to their own server. A guildmate who never linked a character now scores for the guild on the guild board, guild page and guild ranks. | `public-leaderboard.ts` `guildRoster` |
| R3 | **A public level board, `/leaderboards/levels/` (Race to 60)**, plus `levels.json` and a hub tab. Every character of a sharing guild, from four sources: confirmed linked characters (no tag), unconfirmed linked characters, roster rows and the server's companion PCs (tagged "reported" / "signalé"), and **Blizzard's WoW Forever guild roster** (`profile-forever-us`, tagged "Armory" / "Armurerie"; first names, Blizzard's level and class). | `public-levels.ts`, `leaderboard-hub.ts`, `companion-api.ts`, `worker/index.mjs` |

What was already open and stays open:
- single-report and carried dungeon runs (owner, 13 November);
- device runs (published);
- outsiders on the duel ladder;
- unconfirmed linked characters on every page.

Nothing is relaxed for raid kills, world PvP uploads or battlegrounds.

### Season rules

No frozen rule changes. Season 1's snapshot (`OfficialSeason.rules`) and Season 2's proposal (current-v1, leniency 1, scoring model 2 with
`maxOver: 3`) are untouched.
- R1 affects the duel ladder, which follows the season calendar but has no frozen rules.
- R2 changes which runs count *for a guild*, not a run's score.
- R3 is a new board.

### Kept, and added where it was missing

| Protection | How |
| --- | --- |
| Raid kills (#1332) | Untouched: the owner approves bosses, device kills stay off, voids remain. The level board reads no raid data. |
| No posting for a guild without signing in | World PvP, battlegrounds, achievements and guild rosters still need a signed-in member. R1 counts carries only from signed-in members. R2 reads only rosters that members uploaded to their own server. |
| Rate limits | Unchanged: device upload limits, duel pair and reporter caps, the carrier's daily allowance (R1), the 20 runs per PC per day. |
| **Voids and excludes on every opened board (new)** | **`/setup boards`** (officers, own server):<ul><li>`hide`/`show` a name of their own roster on every public page, read like a hidden profile;</li><li>`void-run`/`restore-run` a public run with a player of their roster or sent by their server;</li><li>`list`.</li></ul>**`/guilded-boards`** (bot owner, home server): the same for any name or run, plus `reporters` (who reported a character's duels) and `exclude` (a PC code or `member:<id>`). This finally writes `PublicDuelExclusion`; an excluded member's carries go too. |
| A voided run stays voided | A later disagreeing upload no longer flips it to `DISPUTED`, and a first-hand report never replaces a voided relay-only run. |

`/setup boards` is a group of `/setup` (hidden from members, Manage Server): `/lead` (4,186 with it), `/mod` (3,883) and `/officer`
(3,894) are at Discord's 4,000-character limit, and the top-level command count is capped at 26. `/setup` is about 3,860 with it.

Migration `20270326090000_public_board_hide` adds the `PublicBoardHide` table. `PublicRun.status` gains the value `VOIDED` (a string, no
migration).

## 3. Owner decisions

1. **Public sharing for servers where it is off.** `GuildSettings.publicDungeonRuns` defaults to false. It is set true only for a new
   approved server or by `/mod leaderboard`. The owner decided on 7 November that sharing is always on, but older settings rows can still be
   false, and those servers stay off every public board (runs, duels, PvP, raids, levels). The owner console has a per-server toggle. Not
   changed here: an owner-turned-off server cannot be told apart from a never-turned-on one. Fix: run the owner console "sharing" toggle for
   each server, or approve a one-line migration that sets it for every non-test server (with `publicDungeonRunsSince = now()` so old imports
   stay private).
2. **Blizzard rosters of guilds that are not on Guilded.** The Armory sync reads only servers with a Guilded bot. Reading every guild seen
   in public runs (`PublicRunPlayer.guild` and realm) would fill the level board with guilds that never installed anything. It needs a new
   table keyed by guild slug, and the owner's yes for showing guilds that did not opt in. Not built.
3. **Device-carried duels.** These stay held (audit #3). Counting them needs the challenge and chain to be required for devices first
   (`DUEL_INTEGRITY_CONFIG`).

   **Built after #1337 (owner's choice, 2 December 2026):** decisions 2 and 3 above.
   - 2: `src/services/armory-outside.ts`, tables `ArmoryOutsideGuild` and `ArmoryOutsideMember` (docs/ARMORY_SYNC.md, "Guilds not on Guilded").
   - 3: a device's own duel report without the challenge and chain is held ("p", `requireDeviceProof`, on by default in `DUEL_INTEGRITY_CONFIG`),
     and released by the other player's own clean report; a duel carried by a PC with no signed-in member counts at once when the record has
     the challenge and a chain link that hashes right (`hasDuelProof`, `countProvenDeviceCarries`), within the carrier's daily allowance.
     The companion writes the challenge for the addon, and the addon hands it to players near it who have no companion
     (docs/DUEL_RATING_ADDON_SPEC.md). Older companions and addons send no proof: their device duels and carries stay held.
4. **Worker redeploy.** The bot serves `/leaderboards/levels` itself. The Worker change only adds the trailing-slash redirect for
   `/forever/leaderboards/levels`. Without it, the address without a slash goes to the bot, which redirects.

## 4. Before and after

| Board | Before | After |
| --- | --- | --- |
| Dungeon boards (characters, dungeons, runs) | single-report, carried and device runs; held runs out | same, plus officer and owner voids |
| Guild boards, guild pages, guild ranks | only runs of **linked** characters count for a guild | runs of anyone on the guild's **in-game roster** count |
| Global duel ladder | addon-only players' carried duels held | carried by a signed-in member: **counted at once**; device carries held; owner can exclude a PC or a member |
| Guild duel ladders | unchanged | unchanged |
| World PvP, battlegrounds | unchanged | unchanged; names can be hidden by officers and the owner |
| Raid progress | #1332 rules | unchanged |
| Race to 60 | Discord only | **public board** with confirmed, reported and Blizzard rows, tagged |
| Directory and character pages | unchanged | officer or owner hides apply |

## 5. How to measure (needs production access)

```sql
-- R1: carried duels held today, by carrier kind (member carries are the ones R1 releases from now on; old rows stay as they are)
SELECT split_part(r."reporterKey", '|', 2) LIKE 'member:%' AS member, count(*) FROM "PublicDuel" d JOIN "PublicDuelReport" r ON r."duelId" = d.id
WHERE d.held AND 'c' = ANY(d."holdFlags") AND r."reporterKey" LIKE 'install:carried|%' GROUP BY 1;
-- R2: roster names with no linked character, per server
SELECT e."guildId", count(*) FROM "GuildRosterEntry" e WHERE e."inGuild" AND NOT EXISTS (SELECT 1 FROM "Character" c JOIN "Member" m ON m.id = c."memberId"
WHERE m."guildId" = e."guildId" AND lower(c.name) = e."nameKey") GROUP BY 1;
-- R3: characters the level board can show
SELECT (SELECT count(*) FROM "GuildRosterEntry" WHERE "inGuild" AND level IS NOT NULL) AS roster, (SELECT count(*) FROM "ArmoryRosterEntry") AS armory;
-- Decision 1: servers whose sharing is off
SELECT count(*) FROM "GuildSettings" s JOIN "Guild" g ON g.id = s."guildId" WHERE NOT s."publicDungeonRuns" AND NOT g."isTestServer";
```

R1 does not release duels that are already held; only new carries count at once. Releasing the old ones would need a one-off owner script.
