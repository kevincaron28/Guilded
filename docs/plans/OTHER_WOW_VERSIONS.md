# Other WoW versions, again (started 22 December 2026)

Owner request (22 December 2026): "We should start adaptation again for other wow versions".

Guilded ran on five WoW clients until 7 November 2026 (Forever, Classic Era/Hardcore, TBC Anniversary, Mists Classic,
Retail), then became Forever only ([FOREVER_ONLY_REMOVAL.md](FOREVER_ONLY_REMOVAL.md)). Before the removal, only Retail
was tried in a real client (12.1.5, 28 to 30 October: load, pages, French, dungeon commands; `docs/archive/RETAIL_ACCEPTANCE_2026-10-28.md`).
Classic Era, TBC and Mists files were published on CurseForge but never run in a real client. The other editions'
stored rows are still in the database (stage 7 was declined).

## Client interfaces (warcraft.wiki.gg "Current builds", read 22 December 2026)

| Version | Patch | Interface |
| --- | --- | --- |
| WoW Forever | 1.60.1 live; 1.60.2 on the PTR since 16 Dec | 16001; 16002 |
| Classic Era (and Hardcore) | 1.15.9 | 11509 |
| Classic Anniversary (TBC) | 2.5.6 | 20506 |
| Mists of Pandaria Classic | 5.5.4 | 50504 |
| Retail (Midnight) | 12.1.7; 12.2.0 on the PTR | 120107; 120200 |
| Titan Reforged (Wrath) | 3.80.2 | 38002 (new since the removal) |

## Order

1. **Forever 1.60.2 ready** (PR #1803): 16000-16999 is Forever in the addon, companion and bot; TOCs list 16001, 16002.
2. **Classic Era and Hardcore, in game only**: the addons load on 11509 and report `classic-era`; the pre-removal Era
   paths are back (Scarlet Monastery wings, back and ring readiness slots, battleground and Hardcore checks, the Era raid
   buff catalog). The companion still skips `_classic_era_` folders and the bot still refuses Era uploads.
   Release zips stay Forever only (`EDITION_INTERFACES`), so nothing ships for Era until a packaging PR adds a
   `classic-era` zip and the owner says yes to a CurseForge file.
3. **TBC Anniversary, in game only** (2.5.6, 20506): same shape as Classic Era. Enchant checks from level 70 with the
   back, head and shoulders, back and ring readiness slots, level cap 70, the TBC raid buff catalog (no Classic world
   buffs), battleground capture (no Hardcore realms), Scarlet Monastery wings (#1808). Then **Mists Classic, in game
   only** (5.5.4, 50504): enchant checks from level 90 with the back and shoulders, back and ring readiness slots,
   level cap 90, its own group-wide raid buff catalog, battleground capture. Mists challenge modes (the old Retail
   keystone code) are not back.
4. **Retail, in game only** (12.1.7, 120107; the TOCs also list 12.2.0's 120200, on the PTR): enchant checks from
   level 90 on Retail's slots (head, shoulders, chest, legs, feet, rings, main hand), back and ring readiness slots,
   level cap 90, the six group-wide Retail raid buffs, battleground capture. Then **Retail Mythic+ in game**: a
   keystone starts the run (`CHALLENGE_MODE_START`), the run ends on the game's own completion (`CHALLENGE_MODE_COMPLETED`,
   not the last boss), a reset or a new key abandons the attempt, and the run keeps the key level, map, affixes,
   the official penalty-inclusive timer and whether it was in time; the results window and peer summaries show them.
   Only Retail runs this path; every other version ignores the challenge events. Not back: key sharing (the
   Availability module it lived in was removed in #821) and Retail dungeon scoring (the bot scores Forever only).
5. **Release files for the other versions** (owner, 22 December 2026: "Release prep"): `EDITION_INTERFACES` builds a zip
   per version (`-classic-era`, `-classic-tbc`, `-classic-mists`, `-retail` beside `-forever`), each listing only its own
   interfaces, with TOC notes that drop the companion leaderboard and duel ladder lines and an `EDITION.txt` saying it
   works in game only. `scripts/release/build-zips.mjs` gathers them, and `scripts/curseforge-upload.mjs` files each one
   under its own CurseForge game versions (defaults 1.60.1 and 1.60.2, 1.15.9, 2.5.6, 5.5.4, 12.1.7; `--game-version-<edition>`
   changes one, `--editions` picks some). They ship with the next version after 10.1.2, on the owner's yes; the dry run
   (`node scripts/release/curseforge.mjs`) checks that each game version name exists on CurseForge first. The
   companion still installs and updates the Forever zip only.
6. **Discord sync for the other versions** (owner, 22 December 2026: "Finish Discord sync", after "In game only for now"
   earlier that day), in stages:
   - **S1a, bot intake** (this stage): `SYNCED_EDITIONS` in `companion/game-edition.mjs` holds all five versions. Guild
     snapshots and character imports accept any of them (`assertSyncedEdition`), but only into an in-game guild of the
     same version (`assertSnapshotEdition`, `importCharacter`), so WoW Forever and Classic Era data never mix. `/setup
     guild add` takes `edition` (WoW Forever by default). A Discord server already holds several in-game guilds (`Guild`
     rows per `scopeKey`, each with its `gameEdition`). Personal dungeon runs (website companions) and dungeon rules stay
     WoW Forever only. With this stage, a saved file uploaded through `/setup import` reaches the right in-game guild.
   - **S1b, companion** (same PR as S1a): `companion/wow-folder.mjs` names each game folder's version
     (`_forever_`, `_classic_era_`, `_anniversary_`, `_retail_`). `_classic_` names none, so `companion/client-build.mjs`
     reads what Battle.net installed there: the product in `_classic_\.flavor.info` and its version in `.build.info`
     (5.5.x is Mists Classic, AN4); without those files it stays unjudged. The companion finds and offers every
     version's saved file (WoW Forever's first), never moves a connection to another version's file (`gameFolderEdition` in
     `live-folder.mjs`), checks the installed addon against its folder's version, and installs that version's zip
     (`Guilded-vX.Y.Z-<edition>.zip`, the same for Guilded Dungeons and Guilded Duels). The connection itself
     belongs to one in-game guild, picked at sign-in (the picker shows each guild's version), and an upload from
     another version is refused by the bot. From the first release after 10.2.0, `site/releases.json` must list
     the checksums of every version's zips (`missingAddonZips` in `scripts/release-sign.mjs` fails without them).
     A Mists Classic install in `_classic_` gets its addon installs and updates too (AN4). Still open: the unsigned
     "zero setup" sync (`companion/device-sync.mjs`, `src/services/companion-device.ts`) stays WoW
     Forever only (it finds the server from Forever guilds and rosters): members of another version sign in with
     Discord.
   - **S2, features:** about 190 places in `src/` (90 files) say `"forever"`. Most are WoW Forever's own rules and
     stay: realm-less names (`characterKey`), Battle.net, the realm hotfix, dungeon scoring, the public boards. The
     ones that read one guild's own data under WoW Forever are moved to the guild's version (`guildEdition` in
     `src/services/game-edition.ts`):
     - **S2a** (done): the in-game roster on the phone, the server stats' member trend (roster, joins, leaves), the
       guild participants check and the raid-kill check (`guildKnownNames`, which also knows a player by name when
       the roster keys carry the realm).
     - **S2b** (done): each version's raids as presets for raids and cores (`raid-presets.ts`: Classic Era, TBC
       Anniversary and Mists Classic by name, with the plain split of their size; Retail the generic sizes). Kills of
       raids `RAID_CATALOG` does not list are stored for the guild and kept off the public board, as before.
     - **S2c** (built 26 December 2026): the levelling race, its Hall of Fame, `/character race`, the daily and weekly
       recaps and the guild page's recap run to the guild's own level cap (`src/services/edition-facts.ts`: 60, 70 for TBC
       Anniversary, 90 for Mists Classic and Retail) and carry its version's name; "since launch" stays WoW Forever
       only. Raid saves of the other versions are kept (Forever still keeps only the raids the bot knows), found with or
       without a realm on the name, and the raid sheet lists the bosses each core killed.
     - **S2d, classes** (built 27 December 2026): raid sign-ups, applications (Discord, website and phone), `/character add`,
       class leaders in `/setup`, the class role menu, recruitment, pickup requests and the team page offer the classes of
       the guild's version: nine, plus Death Knight and Monk on Mists Classic, plus Demon Hunter and Evoker on Retail
       (`editionClasses`, `editionClass`). Specs follow too: Outlaw only on Retail, Combat elsewhere, and the druid tank is
       called Guardian on Mists and Retail. Discord keeps one command list per server, so `/apply` and `/character add`
       list the classes of every version that server's guilds play (`src/commands/edition-choices.ts`, refreshed after
       `/guild add`) and check the choice against the guild the command runs in.
   - **S3, website and phone app** (checked 22 December 2026): a guild's own website page (`guild-page.ts`, keyed by
     the guild's version) and the phone app (which reads the server's answers and names no version) show that
     guild's data with S2a. The public sections (`/forever/leaderboards`, recruitment, players) stay WoW Forever
     only, like dungeon scoring: the other versions' old sections still redirect there (`RETIRED_SECTIONS` in
     `site/nav.mjs`). Bringing them back is a separate decision.
   - **Retail Mythic+** (built 26 December 2026, roadmap AN5): a Retail guild's dungeon leaderboard channel,
     `/dungeon leaderboard`, `records` and `season`, and its public page show its finished keystones
     (`src/services/keystone-board.ts`). Key points are Guilded's own: each dungeon's best key, 10 points a level in time,
     two levels lower over the timer; practice keys do not count. They are not the game's Mythic+ rating and never enter
     WoW Forever's dungeon scoring. The board covers the Retail season in the bot's calendar, else the last 12 weeks.

## Not yet seen in a real client

Everything for Classic Era in this plan is tested in the Lua harness only (`tests/lua/classic-era.test.ts`, the whole
addon on 11509 in `tests/lua/full-addon.test.ts`).
