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
   under its own CurseForge game version (defaults 1.60.1, 1.15.9, 2.5.6, 5.5.4, 12.1.7; `--game-version-<edition>`
   changes one, `--editions` picks some). They ship with the next version after 10.1.2, on the owner's yes; the dry run
   (`node scripts/release/curseforge.mjs`) checks that each game version name exists on CurseForge first. The
   companion still installs and updates the Forever zip only.
6. **Discord sync for another version**: on hold (owner, 22 December 2026: "In game only for now"). The first stage
   (the bot takes Classic Era guild uploads into a Classic Era in-game guild only, `/wow add` edition option) is draft
   PR #1805; after it, the companion watches `_classic_era_` folders and each feature that still reads `"forever"`
   (about 190 places in `src/`) reads the in-game guild's edition.

## Not yet seen in a real client

Everything for Classic Era in this plan is tested in the Lua harness only (`tests/lua/classic-era.test.ts`, the whole
addon on 11509 in `tests/lua/full-addon.test.ts`).
