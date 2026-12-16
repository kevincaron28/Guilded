# Guilded Companion

Install the Windows app from [Microsoft Store](https://apps.microsoft.com/detail/9N680XX3QFL9)
or the [install page](https://guilded.kcaron.top/companion/) on the website.
Store installations use Store updates and separate protected settings; close the standalone
companion before switching. The commands below are for local development and CLI use.

**Easiest: the desktop app** (`companion-app/`): a window with status, settings
and an activity log, plus a tray icon (green = running, red = a problem, amber =
setup needed). Closing the window keeps it running in the tray; it can start
with Windows. Double-click `start-companion-app.bat` (first run installs it),
or run `npm run companion:app`. Settings are stored in the app's own folder; the
first run picks up an existing `companion.config.json`. To build a normal
Windows installer: `cd companion-app`, `npm install`, `npm run dist` (needs
about 1 GB free disk; the installer lands in `dist/companion/`).

The command-line watcher below does the same job without a window; both use
`companion/engine.mjs`.

This lightweight companion watches a normalized addon export file and sends new exports to the bot. It runs on the same Windows computer as WoW; the bot may run on Oracle.

## One-time setup

1. Copy `companion.config.example.json` to `companion.config.json`.
2. Set the bot URL, server ID and saved-data path. Run `/character link` and enter its code as `pairingCode`.
3. Ensure the existing bot is running (do not start a second instance).
4. Run `node companion/watcher.mjs`.

To link this companion to your own Discord account, run `/character link` in
Discord and put the one-time code in `pairingCode` in `companion.config.json`.
Start the watcher once; it exchanges the code, clears it, and stores the
companion credential in that config. Future uploads link the exporter's own
character immediately; the rest of the guild import still waits for an officer
unless auto-import is enabled. Personal uploads contain only owned character data and auto-apply. The desktop app has the same flow in Settings.

The watcher can read the addon's Lua SavedVariables directly. It also accepts
a normalized JSON export matching the bot import contract:

```json
{
  "source": "Guilded",
  "exportedAt": "2026-09-24T00:00:00.000Z",
  "transactions": [
    {
      "character": "Player",
      "realm": "Realm",
      "amount": 10,
      "type": "AWARD",
      "reason": "Raid attendance"
    }
  ]
}
```

For a Lua file, the watcher converts the addon's append-only DKP ledger into
normalized transactions. Set `realm` in the companion config because the WoW
SavedVariables file does not reliably contain a realm identifier.

## EPGP standings written into the addon

On start the watcher also asks the bot for EPGP standings
(`GET /api/v1/standings`, same token) and writes them to
`Interface\AddOns\Guilded\Standings.lua`. The path is worked out from
`watchFile` (the folder that contains `WTF`); if your install is laid out
differently, add `"standingsFile": "<full path to Standings.lua>"` to
`companion.config.json`. The game reads it on login or `/reload`, and the
officer's client then shares it with online guildmates.

With a bot that supports it (the bot lists `long-poll` in `features`), the companion then
waits for changes instead of asking on a timer: the bot answers as soon as something changes
(an award, an import, a core edit), or with "nothing new" after 12 seconds. Otherwise it asks
every `standingsIntervalMinutes` (default 2). Set `"liveStandings": false` to always use the
timer.

The same file is also written to `Interface\AddOns\GuildedData\Standings.lua`, a small addon
of its own (with a TOC matching Guilded's interface) that addon updates do not replace. It
only takes effect when it is newer than Guilded's own `Standings.lua`. Set
`"dataAddon": false` to skip it.

Uploads are gzip-compressed and leave out ledger and loot entries the bot already stored,
when the bot supports it (`gzip-upload`, `ledger-delta`). See
[the sync speed-ups](../docs/SYNC_SPEEDUPS_2026-10-15.md).

## Personal mode: public dungeon leaderboards (7.0)

No guild needed. In Connection & setup choose **Sign in with Discord**, then **Public dungeon
leaderboards only** on the page that opens, after typing the code shown by your companion. Companions older than 7.2 are no
longer supported: update the companion. Choose
`GuildedDungeons.lua` or `Guilded.lua` as the saved-data file (online: the SavedVariables folder):
the companion reads both from that folder, because with both addons installed Guilded records
the runs and Guilded Dungeons stays quiet. It sends your finished dungeon runs to
https://guilded.kcaron.top/leaderboards/ (each run once) and writes
`Interface/AddOns/GuildedDungeons/Accepted.lua` so the addon marks them as sent. No standings are
fetched in this mode.

## Guilded Duels (the standalone duel addon)

A PC with Guilded Duels (alone, or beside Guilded or Guilded Dungeons) needs nothing more: the guild and zero-setup uploads read
`GuildedDuels.lua` from the same SavedVariables folder as `Guilded.lua` and `GuildedDungeons.lua`, and send its guild duels (with a
Discord sign-in) and its duels with other players (with or without one) to the duel ladders. The companion writes
`Interface/AddOns/GuildedDuels/Companion.lua` (its alive marker) and `Carry.lua` (carried-record receipts). Design:
`docs/plans/GUILDED_DUELS_ADDON.md`.

## Export to spreadsheet

On the World of Warcraft page, **Export to spreadsheet** turns Guilded.lua into CSV files for
Excel or Google Sheets, one per table (or one table picked from the list): standings (EP, GP,
PR), loot history, attendance, raids and dungeon scores, with the same columns as
`/guilded sheet` in game (`companion/sheet-export.mjs`). The desktop app asks for a folder and
saves `guilded-<table>-<date>.csv` files there. Files are UTF-8 with a byte-order mark so Excel shows
accents, quoted as RFC 4180 says. Nothing is uploaded. `/reload` in WoW first so the file holds
the latest data. Officers get Discord's own copy (standings, ledger, loot, attendance, roster)
with `/officer export`.

## Wishlist, prices and cores

Once linked, the **Wishlist** page edits your own characters' wishlists (the same list as
`/wishlist`). **Cores & prices** shows each raid core's item prices, rules and roster; Raid
Leaders, officers and Guild Masters can change them there instead of with `/core items`,
`/core rules`, `/core add` and `/core character`. The bot checks your Discord roles on every
change, so a companion cannot grant itself more than Discord does. Schedules, the point pool and
creating or deleting a core stay in Discord.

## GoldCandle prices filled in (GoldCandle addon)

When the GoldCandle addon is installed in the same game folder, the companion downloads the
GoldCandle app's latest auction house prices (lowest, market, listed and 7-day average per item,
from the public files at `https://data.kcaron.top/`) about every 30 minutes and writes them to
`Interface\AddOns\GoldCandleData\Prices.lua`, one table per faction. GoldCandle reads them at
login or `/reload` and uses them for items its own scans have no fresh price for, so a posting
price is ready before the first scan. Nothing is posted for you: you still press Post.

The house is the region and ruleset saved with `/gc market pvp|normal|rp|rppvp [us|eu|kr|tw]` in
game, else the ruleset in this PC's realm names, else US PvP (marked as a guess, and `/gc market`
says so). Only the factions GoldCandle saw on this PC are written, both when none is known.
`/gc market off` makes the addon ignore them; `"goldCandlePrices": false` in the companion
settings stops the download (`goldCandleDataUrl` points it elsewhere for testing).

## Optional Path of Exile 2 mapping

The desktop app can track PoE2 independently or alongside WoW. Enable it in
Settings, select your PoE2 `logs/Client.txt`, declare your character/league/mode
and keep your existing Discord pairing (or get a code with `/poe pair`). An
officer must enable `/poe setup enabled:true` after updating the bot. For a
PoE2-only setup, turn off WoW tracking. `/poe runs` and `/poe summary` show map
observations; clears, deaths and loot are not inferred. Chat stays local.
On an English client, a level-up line (`: Name (Class) is now level N`) for the
character you declared is sent after tracking is on. Earlier lines and other
players' level-ups stay on this PC. A current-patch log has not confirmed that
wording yet.

The CLI uses `poeEnabled`, `poeLogFile`, `poeCharacter`, `poeLeague`, `poeMode`
and `wowEnabled` in its config. See [the mapping guide](../docs/POE2_MAPPING.md)
for consent, queue recovery, limitations and the real-client checklist.

## Branded Windows companion

The redesigned companion uses the owner's Guilded logo, individual WoW and
PoE2 pages, guided setup, light/dark themes, personal map history and searchable
activity. `npm run companion:build` builds the app's interface bundle.

The companion is Windows only (Microsoft Store first, unsigned direct download from the website as a
fallback); there is no browser version, and `/companion/` on the website is its
download page. The WoW addon is still needed. Personal pairing preserves existing device links. Manage and revoke individual devices at `/me/connections`.
See [install, privacy and build steps](../docs/COMPANION_EXPERIENCE.md).

## Support Guilded

Guilded is free. A coffee helps pay for hosting and new features: [ko-fi.com/wowguilded](https://ko-fi.com/wowguilded).
