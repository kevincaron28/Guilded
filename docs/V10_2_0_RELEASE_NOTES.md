# Guilded 10.2.0 release notes

Prepared 22 December 2026. Protocol 2. Migrations 20270514100000_raid_signup_cleanup and 20270514110000_raid_push_settings (columns with defaults only; check the live commit first, a PC session may have deployed some of them).

Checks and ship steps: docs/V10_2_0_RELEASE_ACCEPTANCE.md. Plan: docs/plans/OTHER_WOW_VERSIONS.md.

Other WoW versions, in game only (owner, 22 December 2026: "We should start adaptation again for other wow versions", then "In game only for now"):
- Guilded, Guilded Dungeons and Guilded Duels load on Classic Era and Hardcore 1.15.9 (11509, #1804), TBC Anniversary 2.5.6 (20506, #1808), Mists Classic 5.5.4 (50504, #1810) and Retail 12.1.7 and 12.2.0 (120107 and 120200, #1811). Each version has its own gear and enchant checks, ring and back readiness slots, level cap, raid buff catalog and battleground capture; Classic Era keeps its Hardcore checks and Scarlet Monastery wings. Mythic+ keystones for Retail are not back yet.
- Discord sync stays WoW Forever only: the companion and the bot still take Forever data only, so on the other versions Guilded works in game, without the Discord side.
- Each version has its own release file: `-classic-era`, `-classic-tbc`, `-classic-mists` and `-retail` zips beside `-forever`, each listing only its own interfaces, with notes that leave out the companion leaderboards and duel ladders and an `EDITION.txt` that says it works in game only. `scripts/curseforge-upload.mjs` files each one under its own CurseForge game version (1.60.1, 1.15.9, 2.5.6, 5.5.4, 12.1.7; the dry run checks each name first) (#1814).

WoW Forever:
- Patch 1.60.2 (interface 16002, on the PTR since 16 December) counts as WoW Forever in the addon, companion and bot, and the Forever zips list 16001 and 16002, so nothing stops working when the patch goes live (#1803).

Bot, merged since 10.1.2 (check the live commit):
- Druids have a bear tank pick (Farouche (ours)) beside cat damage, and every spec option in the core players menu and the raid sign-up spec menu shows its role (#1806).
- Raid reminders, time changes and cancellations reach a phone only for raids its member signed up for; Me > Notifications has two new switches for them, on by default (#1807).
- Raid signup channel cleanup, off by default: `/automation raid-cleanup action:on` removes a raid's sign-up post and older member posts once the raid has passed; `action:preview` lists what would go (#1809).
- The Discord dungeon group form has separate boxes, and `/raid create` suggests the raid's bosses (#1819).

Companion: recognizes WoW Forever 1.60.2 (16002), so it keeps syncing after the patch (#1803). Its raid buff list also knows the other versions' buffs. A new installer and Microsoft Store build are needed.

Phone app: the Raids page redesign (#1812), raid card answers (#1813), Raid prep, I'm away and My raid record (#1815), Crafting (#1818) and Members (#1821) ship with the next Guilded app build, not with this release.

Not in this release: GoldCandle 0.6.2 beta is prepared separately (its own CurseForge project 1856816, #1801, #1802); Guilded Games stays at 0.1.0 alpha.
