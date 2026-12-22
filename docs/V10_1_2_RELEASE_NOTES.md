# Guilded 10.1.2 release notes

Prepared 22 December 2026. Protocol 2, WoW Forever only. Migrations 20270512120000_core_apply_minimums, 20270512130000_core_member_spec and 20270513100000_dungeon_finder_live (columns with defaults and new tables only; check the live commit first, a PC session may have deployed some of them). Guilded Dungeons and Guilded Duels are unchanged since 10.1.1 and the companion is unchanged; their version follows the shared number.

Checks and ship steps: docs/V10_1_2_RELEASE_ACCEPTANCE.md.

Addon (Guilded), found by the fresh-install test on Kevin's PC, 22 December 2026:
- Guild > Dungeon board: Role grades and Duels work again. The locked dungeons pane was moved 30 px up into the gap above the page; under the Guild row's two lines it covered the second line and took the clicks, so those two sub-tabs did nothing while Dungeon board was open. The pane now moves up only as far as the gap below the section row and is placed again after the row is laid out (#1798).
- Login digest: on a clean install the first session no longer reports the whole guild as new members ("497 new guild member(s) seen"). The digest clock started at login and the first roster scan came seconds later; the first session now prints no digest (#1798).

Bot, merged since 10.1.1 (#1784 is live since the 21 December 11:54 UTC deploy; check the live commit for the rest):
- Rosters: a core roster takes the spec written on the player's application when the addon has not reported one ("Paladin — spé à préciser" became Protection only on the officer card). The addon's report still replaces it on the next sync (#1784).
- Raid cores: the core card's Officer menu runs the whole core (Roster, Raid dates, Size & roles, One-off raid, Apply minimums for level, item level and enchants); a Signups control moves a player into a raid, to the waitlist or out; officers set each player's role, place and spec in a few clicks; DPS splits into Melee, Ranged and Spec not known (#1789).
- Cards post as plain full-width pictures instead of shrunk inside embeds: achievements, promotions, cheers, honors, recaps, Hardcore, duel and season cards, dungeon runs, the boards and command replies (#1790).
- Character links: a player's main is the one they or an officer picked, else their highest-level linked character, and rosters follow it. A Discord name that fits a character never links it any more: the player gets one "Is this your character?" DM with Yes / Not mine. A character named by DM or in the invite channel that is already linked to someone else is never switched; the claim goes to the officer log (#1794).
- Live dungeon finder stage 1: the phone app and Discord show only groups your character can join (ruleset, faction, Hardcore, level, role), with timing rating and role grade beside each player, optional listing fields and four group finder pushes with switches (#1797; plan docs/plans/DUNGEON_FINDER_STAGE1.md).
- npm audit fixes: mysql2 override 3.27.0 and semver 7.8.6 (#1791).

Not in this release: GoldCandle stays at 0.6.1 beta (its own CurseForge project 1856816); Guilded Games stays at 0.1.0 alpha.

Store: no new companion build is needed (companion unchanged since 10.1.1). Microsoft Store 10.1.1.0 can still be submitted; no submission is pending.
