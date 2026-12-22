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
3. **TBC Anniversary**, then **Mists Classic**: same shape (pre-removal branches: enchant level 70/90, extra enchant
   slots, raid buff catalogs, level caps).
4. **Retail**: the most work (Midnight secret values, the old Mythic+ keystone code from #567 and #573).
5. **Discord sync for another version** (owner's choice): accept that edition again in `companion/game-edition.mjs`
   (`assertForeverEdition`), let the companion watch its folder, and bring back the bot's per-edition rules that a
   feature needs. Stored rows of that edition become visible again.

## Not yet seen in a real client

Everything for Classic Era in this plan is tested in the Lua harness only (`tests/lua/classic-era.test.ts`, the whole
addon on 11509 in `tests/lua/full-addon.test.ts`).
