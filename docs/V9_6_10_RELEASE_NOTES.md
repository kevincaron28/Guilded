# Guilded 9.6.10 release notes

Prepared 12 December 2026. Protocol 2, WoW Forever only. One migration: 20270424090000_run_review_hold (two nullable reviewedAt columns).

Checks: docs/V9_6_10_RELEASE_ACCEPTANCE.md.

Addon:
- Layer swap: after moving to the helper's layer you leave their group by yourself, and Guilded respects the game's invite and group limits (#1646).
- Crafting orders browse by category and recipe, like Dragonflight's crafting orders (#1648), reworked after the in-game tests (#1653): rows light up on hover with a gold marker on the picked one, the whole "Guild can craft" line is clickable, a solid profession menu, one category open at a time, Projectiles (bullets and arrows) as its own category, search shows results across every category without opening a recipe, the mouse wheel moves a list 2 rows a notch with a gold position bar, the request form always fits the window with at least 4 crafters (online first) and "Ask anyone" beside the Crafters title, Favourites and Recent follow the profession filter, recipes without a level sort last. New file CraftCatalog.lua: restart the game after updating, /reload is not enough.
- Guilded's own window look: a slim gold frame, painted sidebar icons and a new GUILDED crest; the window is regrouped (Home, Guild, Dungeons, Raids, Crafting, Layer, then Officer and Settings), the dungeon board moves under Guild as a stats table, Dungeons holds My season, Runs and Group finder, the Layer page explains how a swap works, players who left the guild are hidden from Duels and the guild Standings (data kept) (#1654, #1655). New textures: restart the game after updating.
- Ready to promote finishes a climb through ranks in between: in a rank order like Member, Alt, Mute, Initiate the panel remembers for 3 days who the bot listed ready, keeps offering the next step for a member stuck half way (Mute or Alt), the buttons say how many clicks are left, and a Fix button moves back a member pushed past the rank asked for (#1659).
- Guilded Dungeons' end-of-run card scores with the active season's rules from the bot (level window, boss list) and shows "bosses N/M" in Raider.IO-style score colours, with the skip-time rule; improvement hints use the same level rule as the board (#1658).
- Guilded Dungeons and Guilded Duels: the same window look and translations (#1646, #1654, #1655).

Companion: writes the season's level rule and boss lists into Standings.lua for the run card (#1658).

Bot: the dungeon scoring review (#1658, migration 20270424090000_run_review_hold): boss lists from real runs (a boss killed in at least 60% of clears is required, so Solakar Flamewreath and other rarely killed bosses are optional and Maraudon's wing bosses required; the deploy rescores Season 2), skipped bosses cost time, a softer score curve, very fast runs held for review, endgame targets measured from real runs, Raider.IO-style score colours and hints with the season's level rule. The new rules switch on for the running Season 2 with the owner step `npx tsx scripts/season-rules-change.ts --review-fixes --apply` (`--restore` undoes it); crafting orders by category for the addon and the phone (#1648); the in-game Raid sign-up tab names the event maker as leader and counts unlinked answers (#1641); officers add community streamers who are not members (#1637); instant server approval and a call to action on guild pages (#1647); phone app 1.2.0 routes (#1645); owners and admins add a game to their server in one command, `/setup game` (#1660).

Website: a Guilded Dungeons run-complete screenshot (Alcaz Prison) on the features pages; the same picture goes in the CurseForge Guilded Dungeons gallery.
