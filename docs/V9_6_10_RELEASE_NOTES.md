# Guilded 9.6.10 release notes

Prepared 12 December 2026. Protocol 2, WoW Forever only. No new migration.

Checks: docs/V9_6_10_RELEASE_ACCEPTANCE.md.

Addon:
- Layer swap: after moving to the helper's layer you leave their group by yourself, and Guilded respects the game's invite and group limits (#1646).
- Crafting orders browse by category and recipe, like Dragonflight's crafting orders (#1648), reworked after the in-game tests (#1653): rows light up on hover with a gold marker on the picked one, the whole "Guild can craft" line is clickable, a solid profession menu, one category open at a time, Projectiles (bullets and arrows) as its own category, search shows results across every category without opening a recipe, the mouse wheel moves a list 2 rows a notch with a gold position bar, the request form always fits the window with at least 4 crafters (online first) and "Ask anyone" beside the Crafters title, Favourites and Recent follow the profession filter, recipes without a level sort last. New file CraftCatalog.lua: restart the game after updating, /reload is not enough.
- Guilded's own window look: a slim gold frame, painted sidebar icons and a new GUILDED crest; the window is regrouped (Home, Guild, Dungeons, Raids, Crafting, Layer, then Officer and Settings), the dungeon board moves under Guild as a stats table, Dungeons holds My season, Runs and Group finder, the Layer page explains how a swap works, players who left the guild are hidden from Duels and the guild Standings (data kept) (#1654, #1655). New textures: restart the game after updating.
- Guilded Dungeons and Guilded Duels: the same window look and translations (#1646, #1654, #1655).

Companion: version only.

Bot: crafting orders by category for the addon and the phone (#1648); the in-game Raid sign-up tab names the event maker as leader and counts unlinked answers (#1641); officers add community streamers who are not members (#1637); instant server approval and a call to action on guild pages (#1647); phone app 1.2.0 routes (#1645). No new migration.

Website: a Guilded Dungeons run-complete screenshot (Alcaz Prison) on the features pages; the same picture goes in the CurseForge Guilded Dungeons gallery.
