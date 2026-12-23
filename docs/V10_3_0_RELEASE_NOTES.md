# Guilded 10.3.0 release notes

Prepared 23 December 2026. Protocol 2. Migrations 20270514120000_craft_push, 20270514130000_wishlist_drop_push, 20270514140000_bank_request_push, 20270514150000_announcement_pin_edit, 20270514160000_new_poll_push, 20270514170000_application_note_push and 20270515090000_trash_pull_play_counts (columns or a table with defaults only; check the live commit first, a PC session may have deployed some of them).

Checks and ship steps: docs/V10_3_0_RELEASE_ACCEPTANCE.md.

Group finder, linked across Discord, the phone app and the addon (owner, 23 December 2026: "build all 6 for the group card", "I want this group finder in discord linked with the application groupfinder and addon", then "Add it" for this release):
- Dungeon, PvP and other group finder posts list each player on one line with level, item level, Guilded score and runs (dungeon runs in that dungeon this season, or battleground games this season), the group's averages and a short legend. A member with several characters picks one on join and can change it with "Change character"; the level fit check runs on the picked character. Battleground names stay in English on French servers (#1872).
- Addon (Guilded): a Guild groups page (Dungeons > Groups, `/guilded groups`) lists the guild's open and started groups with players, roles, levels and what the leader needs. Join (with your role), leave and invite from the game; clicks go out through the companion on /reload or logout and show as waiting until the next export. French, German and Spanish text (#1876).
- Companion: writes the guild's groups into Standings.lua for the addon and uploads the addon's join and leave clicks (#1876).
- Bot: applies those clicks with the same fit check and the latest change winning, updates the Discord post and voice access, starts a full group and tells a player moved up from the waitlist. The phone's group finder shows level and item level for each member (#1876).

Discord sync for every WoW version:
- The bot and companion take guild uploads from Classic Era, TBC Anniversary, Mists Classic and Retail as well as Forever; an admin adds the in-game guild with `/setup guild add … edition:` and the companion installs and reads that version's addon (#1851). Rosters, server stats and raid kills use each guild's own version (#1854).

Addons (Guilded, Guilded Dungeons): on Retail, a Mythic+ run starts when the keystone goes in and ends on the game's completion, with key level, map, affixes, the official timer and whether it was in time (#1843). Guilded Duels is unchanged; its version follows the shared number.

Bot, merged since 10.2.0 (check the live commit; several are already deployed):
- `/officer panel` has a Recruit for a core button: a form, a private preview, a channel pick and a post with the apply button (#1783).
- A stream's go-live post is deleted once the stream ends, so the streams channel shows who is live now (#1852).
- Phone pushes and actions: crafting requests and Orders I can make (#1820), role and professions on the members list (#1822), wishlist item drops (#1827), "I'm coming" on a call for help (#1829), cancel a bank request and hear when an officer handles it (#1832), close a poll early and new poll pushes (#1837), an officer's note on an application decision and new application pushes (#1842).
- The leaderboards landing page stays up while the bot restarts (#1871), and the heap limit is 3072 MB, as already set on the server (#1870).

Website (live with the bot redeploy, merged 23 December after the release PR):
- Raids board: the five newest boss kills, a progress bar for each guild's bosses, and world firsts grouped by raid (#1881).
- Dungeons board: each dungeon's five fastest record runs (#1882).
- A name or guild search on the Characters, Duels, PvP and Raids boards, and from the Dungeons board (#1883).

Phone app: the page reviews merged since 10.2.0 (#1817, #1823, #1824, #1826, #1828, #1830, #1833, #1834, #1836, #1838 to #1841, #1847 to #1850, #1853, #1855 to #1861, #1863 to #1869, #1873) and the phone side of the bot changes above and the member level and item level of #1876 ship with the next Guilded app build, not with this release.

Not in this release: posting a new group from the addon (not built yet). Trash Pull 1.1 and 1.2 ship as their own app builds (#1793, #1795, #1796, #1844 to #1846). GoldCandle ships as its own 0.6.3 beta, which only adds the Forever 1.60.2 interface (#1885); Guilded Games stays at 0.1.0 alpha.
