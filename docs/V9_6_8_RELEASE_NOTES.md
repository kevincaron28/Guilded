# Guilded 9.6.8 release notes

Prepared 11 December 2026. Protocol 2, WoW Forever only. Two additive database migrations (20270421090000_raid_game_events, 20270422090000_signup_role_guessed).

Checks: docs/V9_6_8_RELEASE_ACCEPTANCE.md.

Addon:
- Raid sign-up panel in game: pick your role and sign up; roles the addon guesses are marked on Discord (#1626).
- Calendar: an officer's in-game event becomes a Discord raid, and moving or cancelling the event follows; the event's maker leads its open raid and is signed up, with an opt-out (#1614, #1622).
- A real Guild crafters panel instead of the copy box (#1619). It adds a new file: restart the game after updating (/reload is not enough).
- Dungeons inside the Guilded window, with a way back from the group finder (#1620).
- Ready to promote: the promote key comes first, no copy buttons while the key is ready (#1616).
- Blackmaw Hold and Shaper's Terrace boss lists and final bosses (#1627); Forever 1.60.1.71346 recipes and the client's dungeon boss ids (#1624).
- Guilded Dungeons and Guilded Duels: shared locale and dungeon data.

Companion: exports the new calendar event and sign-up data for the bot (#1614, #1626). Use the new addon and companion together.

Bot: migrations 20270421090000_raid_game_events and 20270422090000_signup_role_guessed; raid presets Hyjal 2/5/13, Onyxia 3/8/29 (#1625); every member sees who's coming on the phone (#1623); one-click "Set it all up for me" and Quebec Gold's layout for new servers (#1612, #1615); raid core journal private, /core add picks the character (#1611, #1613); painted banners on refreshed pins and the invite guide (#1618, #1621).

Phone app 1.1.2: every guild member can open Who's coming on a raid (#1623); release builds use R8 (#1605).
