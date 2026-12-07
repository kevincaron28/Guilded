# Guilded 9.6.2 release notes

Prepared 7 December 2026. Protocol 2, WoW Forever only. A companion release with the Store update fix, released with phone app 0.11.0. The bump adds no database migration.

Checks: docs/V9_6_2_RELEASE_ACCEPTANCE.md.

## Companion

- The Store build shows Check for updates. It asks the Microsoft Store at once, even while WoW runs, and installs when the Store has the update. Otherwise it says which version is out and that the Store follows after Microsoft's review (the release feed is read only, nothing is downloaded) (#1495).
- The silent Store install is used only when the Store allows it (CanSilentlyDownloadStorePackageUpdates); otherwise the one-prompt install (#1495).
- A Store install found by its WindowsApps path also gets the Store updater, and startup.log records each Store check (#1495).

## Addon

- Version only (Guilded, Guilded Dungeons, Guilded Duels).

## Bot, website and phone

- Daily Dungeon Run engine 3: slower pacing (about 10 card screens a run), 9 classes, an MMO screen and guild ghosts (#1492). The bot serves one engine version, so it deploys only after phone 0.11.0 is live on Google Play; the 0.10.0 app then asks to update for the daily run.
- Phone app 0.11.0: the badge album by category and grouped Settings (#1496); members, Running late, tonight's loot, officer raid tools, players, PvP, My week, the guild bank and the Android "Next raid" widget (#1499); the real guild map (#1500).
- Trash Pull, the standalone game: shared engine, world board and privacy page (#1494, #1497).
