# Guilded Duels: the standalone duel addon

Owner request (2 December 2026): "start creating a standalone duel addon based and linked with the Guilded duel module and
leaderboard". Status: built in `addon/GuildedDuels/`, checked by the Lua harness and the companion tests; nothing is
confirmed on a real client yet (see "Still owed").

Guilded Duels is to duels what Guilded Dungeons (`addon/GuildedDungeons/`) is to dungeons: a small addon for players who want
only that part, built from Guilded's own files so there is one source, quiet when Guilded is installed, and linked to the
same bot ladders through the companion.

## What the standalone addon contains

| Part | Where | Notes |
|---|---|---|
| Duel capture | `Shared/Duels.lua` (copy of `addon/Guilded/Modules/Duels.lua`) | Reads the game's own result line in every language, both players' level and class from the roster, my duration, zone, health and damage taken/healing estimates. Guild duels go on the guild ladder and are shared on the `GuildedDuel` addon prefix (the same prefix as Guilded, so both addons hear each other). Duels with anyone else are kept in `external` for the global ladder, with the hash chain fields the bot already checks. |
| Result card and chat line | the same file | The end-of-duel card with the painting (`Media/DuelCard.blp`, copied byte for byte), and the one-line result. On by default, `/gduels card off`, `/gduels line off`. |
| Stats and leaderboard window | `Main.lua` hosts `duels.buildPage` | A movable window (`/gduels`, the addon list button): the season ladder by rating (starts at 1000 each season), wins, losses, win rate, streak, last duel, 24 h rank arrows, my pinned row, "my class only", a click on a player shows my head-to-head record. |
| Records carried for players near you | `Shared/Carry.lua` | Outside-guild duels of a player without a companion are whispered to a nearby companion (on by default, `/gduels carry off`). |
| Who this file belongs to | `Shared/Shim.lua` | The guild key, the logged-in character and every character of the account, spelled like Guilded's, so the companion finds the Discord server. |
| Slash commands | `Main.lua` | `/gduels` (or `/gduel`) `(window) | me | top | YYYY-MM | card on|off|test | line on|off | status | carry | companion | lang en|fr|auto`. |
| Translations | `Shared/Locale.lua` (copy of `addon/Guilded/Locale.lua`) | French, German and Spanish, accents as `\195\169` escapes. |

Shared code instead of copies: `scripts/build-duels-addon.mjs` copies `Util.lua`, `Transport.lua`, `Compat.lua`, `Locale.lua`,
`Modules/Carry.lua` and `Modules/Duels.lua` from Guilded, plus Guilded Dungeons' `Shim.lua`, which is now generic (it names the
saved table after the addon folder: `GuildedDungeonsDB` or `GuildedDuelsDB`). The build logic itself is shared with Guilded
Dungeons in `scripts/standalone-addon.mjs`. `npm run duels:sync` rewrites the copies; the validator fails when one differs.

The identity code (guild key, characters of the account) moved from Guilded Dungeons' `Main.lua` into the shim, unchanged, so
both addons share it.

## What stays in Guilded

Everything else, including what Guilded's duel module leans on but the standalone does not ship: milestone announcements in
guild chat (`Milestones.lua`, duel-win milestones), the guild roster's character ids (`ns.keyToId`), display names, the "sync
now" reminders, and the Guilded window. In the standalone these calls are guarded and simply do nothing.

Full Guilded also answers `/gduels` now (like `/gdg`): a bare `/gduels` opens the Duels page of the Guilded window, anything
else runs `/guilded duels ...`. New: `/guilded duels show`.

## Running beside the other addons

- **With Guilded:** Guilded records (every shared module asks `ns.moduleActive`, which says no when Guilded is loaded), so a duel
  is never counted twice. `/gduels` is handed to `/guilded duels`.
- **With Guilded Dungeons (no Guilded):** both record their own part. One PC runs one carry module: Guilded Dungeons carries,
  Guilded Duels' carry stays off, and Guilded Dungeons hands over Guilded Duels' outside duels too (`ns.otherDuelStore` in the
  shim, read by `Carry.lua`). Without that, a carrier PC with both addons would have stored and answered every whisper twice.
  Both addons share Guilded's global send budget (`GuildedCommBudget`).

## How it links to the bot's duel ladders

Nothing new on the bot. The companion reads `GuildedDuels.lua` as a third saved file beside `Guilded.lua` and
`GuildedDungeons.lua` (`companion/addon-files.mjs`):

- **Guilded Duels alone:** its table is exported like Guilded Dungeons' (guild key, characters, the `duels` table), so the
  export carries `duelResults` and `externalDuels` exactly as Guilded's does.
- **With Guilded Dungeons:** the two tables are merged into one standalone export (who logged in last comes from the newer file;
  runs from one, duels from the other).
- **With Guilded:** Guilded's export, plus any duel only Guilded Duels kept (for example from before Guilded was installed).

What counts, by companion mode (the bot's existing rules, `src/services/duels.ts` and `src/services/companion-device.ts`):

| Duel | Companion signed in with Discord | Companion not signed in (device) | No companion on this PC |
|---|---|---|---|
| Guild duel (both in the guild) | Counts: the uploader is one of the two players | Not accepted from a device (as for Guilded): counts when the opponent's signed-in companion sends it | Counts when the opponent's signed-in companion sends it (the addon shares it on the guild channel) |
| Duel with anyone else | Counts on the global ladder | **New:** counts, the device upload now sends `externalDuels` (the bot takes them since #1149; it was never sent) | Carried by a nearby player's companion (`Carry.lua`) |

The device change is additive: an older bot ignores the field, and it is the same whitelisted export the signed upload sends.

Other companion pieces: `GuildedDuels.lua` is found by WoW detection; the installed `GuildedDuels` folder is updated together with
Guilded like `GuildedDungeons` (only when it is installed); carried-record receipts are written to `GuildedDuels/Carry.lua`; and a
new generated `GuildedDuels/Companion.lua` holds only the companion's alive marker (`GuildedCompanionFeatures`), so a PC with
Guilded Duels alone knows its own companion runs. The heartbeat refreshes it with the other generated files.

### The leaderboard view and the companion's standings

The window shows the guild ladder the addon computes from the guild duels it heard: the same rating rules as the bot
(`docs/DUEL_RATING_ADDON_SPEC.md`, shared vectors in `tests/fixtures/duel-rating-vectors.json`), so it matches the bot's guild
board for the duels this client heard. The companion's standings do not carry duel data today (not for Guilded either), so the
global ladder and the bot's authoritative guild board are not shown in game yet. Proposed next step (not built): the bot adds a
small `duelLadder` block to the standings answer (my rank and the top 10, guild and global), the companion writes it to
`GuildedDuels/Ladder.lua` and to Standings.lua, and the window gets a "Discord ladder" view. That is a bot, Worker and companion
change of its own.

## SavedVariables: GuildedDuelsDB

```
GuildedDuelsDB = {
  settings = { duelCard, duelLine, duelCardPos, cardArt, language, windowPos },
  character = { name, displayName, realm, class, level, gameEdition, interface },
  guildKey = "<guild>-<home realm>", guildEdition = "forever",
  myCharacters = { [name] = { name, realm, class, level, guildKey, capturedAt, ... } },   -- at most 50
  duels = {
    results = { ["winner|loser|at"] = { winner, loser, at, reason, wlv, llv, wcl, lcl, wid, lid, dur, zone, stats } },
    external = { ["winner|loser|at"] = { winner, loser, winnerRealm, loserRealm, ..., side, seq, nonce, prev, chain, evidence } },  -- at most 200
    pending = { ... },   -- my duels waiting for the guild roster right after login (at most 5)
    extSeq, extChain, challenge, pairWeights,
  },
  carry = { records, done, sentTo, ... },   -- only when Guilded Dungeons is not loaded
  addonVersion, diagnostics,
}
```

The shape under `duels` is Guilded's own (`GuildedDB.duels`), so the companion's existing export reads it unchanged.

Migration: none needed for a new addon. A player who later installs Guilded keeps both files; Guilded records from then on and
the companion still uploads the duels only Guilded Duels kept (deduplicated by pair and time). A player who removes Guilded
and keeps Guilded Duels starts a fresh duel table in Guilded Duels (the guild ladder in the window refills from guildmates'
duels as they are heard; the bot's ladders keep everything). Copying `GuildedDB.duels` into `GuildedDuelsDB` at the first login
was considered and left out: the bot already holds those duels, and reading another addon's saved table at login is the kind of
cross-addon coupling the standalone addons avoid.

## Packaging

- `npm run duels:zip` builds `dist/GuildedDuels-v<version>.zip` (CI builds and uploads it beside Guilded Dungeons' zip).
- `npm run addon:editions` builds `dist/editions/GuildedDuels-v<version>-forever.zip` with the other two;
  `scripts/verify-edition-zips.mjs` and `scripts/verify-release-artifacts.mjs` check it (the release SHA256SUMS list it).
- Website: `site/editions.mjs` shows a third download card only once `site/downloads/GuildedDuels-v<version>-forever.zip` exists,
  so merging this changes nothing on the site. At the release, copy that zip to `site/downloads/` and add its hash to
  `site/releases.json` (`guilded.addonZips`), then update `tests/site-editions.test.mjs`'s download list.
- CurseForge: the owner creates the project (name "Guilded Duels", category PvP, the text in
  `docs/curseforge/DUELS_DESCRIPTION.md`, license PolyForm Noncommercial 1.0.0) and puts its project id in
  `scripts/curseforge-upload.mjs` (`DUELS_PROJECT_ID`). Until then the upload script skips it.
- The version is the product version (the .toc says 9.5.9 today); the coordinator bumps it with the others.

## Still owed

- Real-client checks, two players: a guild duel with Guilded Duels alone on one side and Guilded on the other (both record once,
  the card shows on both sides); an outside duel; the window, its season and class filters and head-to-head; `/gduels` with
  Guilded loaded; Guilded Dungeons and Guilded Duels together (one carrier); the addon list button.
- A companion run on a PC with Guilded Duels alone, signed in and not signed in: the duels reach the guild and global ladders,
  `GuildedDuels/Companion.lua` is written.
- The CurseForge project (owner), the first published zip, and the website card at the release.
- The "Discord ladder" view described above, if wanted.
