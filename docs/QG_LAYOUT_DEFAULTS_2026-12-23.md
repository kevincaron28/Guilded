# Default setup follows Québec Gold's December merges (23 December 2026)

Owner request, 23 December 2026: "make the default setup and all channels for the bot reflect the new quebec gold merges and changes show me what changes before we merge".

The one-click setup (`/setup`) has copied Québec Gold's layout since 11 December. Between 20 and 22 December Kevin approved a series of merges in Québec Gold itself; this change brings the defaults for a new server in line. Nothing here moves, renames, archives or deletes a channel on a server that already has it.

| Québec Gold change (date) | What setup does now |
|---|---|
| infos-wow merged into wow-règles (20 Dec) | No wow-info channel; the wow-rules topic covers the guild info |
| chat-raids archived, raid cards to palmarès (20 Dec) | No raid-chat channel; raid cards fall back to the hall of fame before a core's chat |
| wow-question-aide archived (20 Dec) | No wow-help channel |
| wow-pvp archived (20 Dec) | No wow-pvp channel (PvP groups are in the group finder) |
| wow-leveling archived | No wow-leveling channel; the group finder topic names leveling groups |
| Raid 2 and Donjons 3 deleted (22 Dec) | No Raid 2 or Dungeon 3 voice channel (the bot opens its own raid and group voice channels) |
| guilded-annonces merged into guilded-guide (20 Dec) | The announcements setting points at the guide channel (`SHARED_CHANNELS`) |
| ⚜️ Guilded category folded into 🏠 Québec Gold (20 Dec) | A new server gets the guide in the `🏠 <server>` category, beside welcome and rules; an existing Guilded category is kept |
| archive-artisanat and meilleurs-artisans merged into commandes-artisanat (20 Dec) | The craft archive and top crafters settings point at the open craft requests channel |
| tableau-pug merged into recherche-de-groupe (20 Dec) | `/raid pug board enabled:true` with no channel uses the group finder |
| activités archived, season posts to leaderboard (22 Dec) | No activities channel; a new season announces in the podium channel, and the podium carries the hub's other buttons (current activities, polls, thanks, this week) when there is no activities channel |

Not changed here: the PvP module (each panel still needs its own channel), raid applications (Kevin kept candidatures-raid), the cleanup switches (raid sign-up and dungeon run cleanup stay off by default), the Diablo and PoE 2 channels (not made by setup).
