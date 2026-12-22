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
5. **Discord sync** (owner, 22 December 2026: "Sync to Discord too"), Classic Era first, in stages:
   - **S1a, bot intake:** `SYNCED_EDITIONS = ["forever", "classic-era"]` in `companion/game-edition.mjs`. Guild snapshots
     and character imports accept Classic Era (`assertSyncedEdition`), and only into an in-game guild of the same
     edition (`assertSnapshotEdition`, `importCharacter`), so Forever and Classic Era data never mix. `/wow add` takes
     `edition: Classic Era`. A Discord server already holds several in-game guilds (`Guild` rows per `scopeKey`, each
     with its `gameEdition`); the roster, character and guild-event writers already store the snapshot's edition.
     Personal dungeon runs and dungeon rules stay Forever only.
   - **S1b, companion:** watch `_classic_era_` folders (today `companion/wow-folder.mjs` skips them) and pair them to the
     Classic Era in-game guild the member picked with `/wow use`.
   - **S2, features:** about 190 places in `src/` (90 files) still say `"forever"`, written during the Forever-only
     weeks. Each feature that should work for a Classic Era guild reads the in-game guild's edition instead
     (`currentEdition()`): roster and characters first, then standings, raids, dungeons (Classic Era rules and
     catalog), boards and cards. Forever-only features (full names, the realm hotfix, Battle.net) stay as they are.
   - **S3:** website and phone app pages for a Classic Era guild.

## Not yet seen in a real client

Everything for Classic Era in this plan is tested in the Lua harness only (`tests/lua/classic-era.test.ts`, the whole
addon on 11509 in `tests/lua/full-addon.test.ts`).
