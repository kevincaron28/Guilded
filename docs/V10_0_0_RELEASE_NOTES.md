# Guilded 10.0.0 release notes

Prepared 13 December 2026. Protocol 2, WoW Forever only. A major version for role grades and role boards (owner, 13 December 2026). Three migrations: 20270425090000_dungeon_meter (nullable meter columns), 20270425090000_public_boards_default_on (guilds share on the public boards from now on) and 20270426090000_role_grades. Plan: docs/plans/ROLE_GRADES_2026-12-13.md. No new addon file: /reload is enough.

Checks: docs/V10_0_0_RELEASE_ACCEPTANCE.md.

Addon:
- Role grades: every dungeon run records each player's numbers from the game's own damage meter (damage, healing, damage taken, interrupts, dispels, read out of combat, pets counted for their owner), the end-of-run card shows them with each player's 0-100 role grade, and a new Role grades page shows the tank, healer and DPS boards; `/guilded probe meter` saves what the meter exposes; meter numbers are carried for addon-only players (#1664, #1669, #1671).
- Calendar: a player signed up on Discord signs up on the in-game event by itself, whoever made the event; the event's maker or moderator invites Discord sign-ups missing from the event (Signed up, Tentative for a maybe, Standby for the waiting list), moves an event Guilded made when its Discord raid moves, and marks Out a player who said can't come on Discord; a Discord name with no linked character is matched to the guild character by first name; one change per click or key press, because WoW Forever refuses calendar changes from timers (#1670, #1672).
- No more "No player named" lines after any addon's whisper, not only Guilded's own (#1673).

Companion: exports the meter numbers with each run and writes the role boards (GuildedRoleBoards) into Standings.lua (#1664, #1671).

Bot and website: migrations 20270425090000_dungeon_meter, 20270425090000_public_boards_default_on and 20270426090000_role_grades. Role grades: each player's run gets a 0-100 grade against the same role in the same dungeon and level band this season (DPS within class once 20 runs allow it), recomputed every 15 minutes; the dungeon rating itself stays time-only, like Raider.IO; grades on the Discord run card, `/leaderboard tanks|healers|dps`, the website Role grades tab (/leaderboards/roles/, roles.json) and the character and run pages, the phone's Role grades view (#1664, #1669, #1671). Guilds appear on the public boards by default from now on (older runs stay private, a server the owner turned off stays off); character, guild and raid pages carry a "Get your guild on this board" strip, links carry ?ref= source tags, boards show in-game guild names (#1666). The in-game sign-up list leaves out a player already shown by their Discord name, and Discord sign-ups without a linked character reach the addon (#1670, #1672). Already live: one-click setup copies Québec Gold's welcome area, WoW role gate, PvP names and order (#1662).

Store: newest package once 9.6.9.0 (Submission 32) passes certification (the companion changed).
