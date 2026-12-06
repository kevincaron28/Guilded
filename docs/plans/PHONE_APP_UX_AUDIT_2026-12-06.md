# Phone app UX audit (6 December 2026)

Owner request (6 Dec): use the Guilded phone app like a guildmate would, list what is missing, badly placed, too long to scroll or
not polished, fix what is clearly better, and recommend a small game for 5-minute mornings and raid-night breaks.

How it was checked: the app in `mobile/` (0.8.0 code on main `ad265508`) run as Expo web at 375 x 812 in the built-in browser,
signed out, then the sample guild (Northwind), in English and French. The live public data (Stats, News) came from guildedwow.com.
Not checked: a real Android phone, a real sign-in with a guild, push delivery, the ad banner (web shows none), large font sizes.
Screenshots: [phone-ux-2026-12-06/](phone-ux-2026-12-06/) (`before-*` on main, `after-*` with the fixes of this round).

## Findings, ranked by impact

| # | Where | What a guildmate sees | Fix | Status |
|---|---|---|---|---|
| 1 | Guild tab | Opens on "Roster", which is only **my own characters** (six lines each), the same list as the Me tab. Raids, the reason most members open the app, is the fifth part and sits alone on a second row of pills. In French "Roster" was "Membres", which promises the guild's member list. | Open on **Raids**. Parts on one line: Raids, Loot, Map, Crafting, Activity. "Roster" becomes **Loot** (reserves first, then my characters and raid teams, three lines each). | Fixed (this PR) |
| 2 | Guild > Raids | The next raid is drawn in full, then **listed again** at the top of "Upcoming". Role and answer buttons wrap: "Can't come" alone on a third line; "Open in Discord" squeezes the row. EP/GP numbers have no column names ("1400 / 220 · 6.36"). | Upcoming lists the other raids only; role and answer rows are three equal buttons each; "Open in Discord" sits beside the title; a "Character / EP / GP · PR" header row. | Fixed |
| 3 | Guild > Map | A help push lands here, but the **call for help** is below the map, the heat note and the intro, a screen down. | When a call is active, the Calls for help card comes first. | Fixed |
| 4 | Stats | The leaderboard starts **1.5 screens down**: weekly card, then the Dungeons/Duels/Raids pills, a banner, "SEASON 1", a 30 pt "Leaderboards" title, an intro, season pills, two rows of level pills. Switching to Duels moves the pills from mid-page to the top. | Pills fixed at the top of all three sections; the duplicate "Season 1 / Leaderboards" heading removed (banner and one line kept); the level ranges on one line ("15–29", "30–44", "45–59", "60"). The board now starts about one screen down. | Fixed |
| 5 | Me and Alerts, signed out | The sign-in card's painting is **540 px tall** (it ignored its aspect ratio), so the only button is below the fold and the page looks like an empty picture. | A fixed 140 px banner: picture, title and button on one screen. | Fixed |
| 6 | Alerts | "Remind me before each raid" is a big card that reads "Off" and does not look tappable (no switch), above a long paragraph. The push card below uses real switches, so the page has two styles. | A real switch on the title row, the explanation under it, the same card style as push. | Fixed |
| 7 | Guild > Loot | "Where to reserve" label had a stray top margin inside its card. | Margin removed. | Fixed |
| 8 | Intro step 4 | Steps 2 to 4 have no painting (step 1 does); step 4 shows a lone small bell glyph floating under the title. | Paint three intro pictures in the same style as step 1 (five tabs, sign-in code, reminders). Art is pre-approved, but this session had no image tool that does not bill the owner's accounts, so it is left for the art worker. | Open: art |
| 9 | Me | About four screens: profile, a badge album with a sample set, wishlist with an always-open add form, a line about the map, then nine settings rows and Delete my data. | Move Settings (language, help, privacy, report, rate, share, ad choices, delete) behind one "Settings" row that opens its own page; fold the wishlist's add form behind "Add an item". Saves about two screens. | Proposed (next PR) |
| 10 | Alerts | Two systems explained twice (on-device reminders, then push "replaces" them), five switches, about 120 words before the first switch. Most members want one decision: "Tell me about raids and help calls". | One "Turn on alerts" button that turns push on (and the on-device reminders as its fallback), the five switches under "Choose which", the explanations in Help & FAQ. | Proposed |
| 11 | Tab bar | Alerts is a settings page that most members visit once; News is a list of links out of the app. Neither earns a bottom tab, while raids (the daily use) is one level down and the coming game has no home. | Five tabs: **Guild** (opens on Raids), **Stats**, **Play** (the daily game, see below), **News**, **Me** (with Alerts as "Notifications" inside Me). Needs the owner's yes because it moves a tab members know. | Needs decision |
| 12 | Stats | Character rows on the leaderboards cannot be tapped (guild rows can). | Tap a character to open its public profile (the website `/players/` page, or the in-app character page used by Me). | Proposed |
| 13 | News | Every headline leaves the app for the browser. | Open in an in-app browser tab (`expo-web-browser`, a native module: next store build). | Proposed (store build) |
| 14 | Header | The status dot and "World of Warcraft" (signed out) or the guild name fill the top bar on every tab, and the sample banner repeats under it. | Signed out: show nothing there; in the sample, keep only the header's "Sample guild" and drop the gold banner on each page. | Proposed |
| 15 | French | Mostly right and in tu. "Battle.net: Lié" mixes languages in one line, dungeon names in the weekly card stay English (server side, by design), the sample guild's raid team is called "Thursday" in French too. | Translate the "Battle.net" line's label; sample core names in French. Minor. | Proposed |

## Missing features worth adding

Compared with what Québec Gold members already use (Discord with Raid-Helper sign-ups, the Raider.IO app and site, Wowhead,
the Battle.net app's guild list):

1. **The guild's member list** (high). Who is in the guild, class, level, rank, main/alt, last seen, linked or not, with search. The
   bot has it (Armory roster, rank roles, last-seen from the companion); the app shows only my own characters. This is the first
   thing a new guildmate looks for, and "Membres" in French promised it. Needs a member-only route (`/api/v1/me/guild-roster`).
2. **A "Today" card at the top of Raids** (high). One glance: tonight's raid and my answer, a help call happening now, my
   reserves for tonight, my streak in the daily game. Everything exists; it is a summary card.
3. **"Running late" and "On my way"** on a raid (medium). Raid-Helper's Late is used every raid night; one tap from the push that
   says "Raid starts in 60 minutes" would post it to the raid's Discord thread.
4. **Tap a player anywhere** (medium): leaderboards, standings, the map's last-seen list, the activity feed, all open the same
   character page.
5. **Loot during the raid** (medium): the reserves of tonight's raid with who reserved what, and the wishlist items that dropped,
   on the Raids part while a raid is running.
6. **Week strip of raids** (low): seven days across the top of Raids with a dot on raid days, instead of a list.

## The 5-minute game

What the owner wants: something to play in the morning in five minutes or in short breaks on raid nights, inside the app, tied to
the guild.

What already exists: **Guilded Clash** is built and hidden, not deleted. The rules engine, the AI (easy, normal, hard), the
five-boss PvE gauntlet, matches, guild duels, ranked, trading and 98 card paintings plus 27 champion paintings are in the bot
(`src/services/tcg-*.ts`, `/api/v1/companion/cards` and `/clash/*`) and in the app (`mobile/src/clash/`, behind
`EXPO_PUBLIC_GUILDED_CLASH=1`, which `metro.config.js` uses to leave it out of store bundles). A normal Clash match takes 5 to 7
minutes and needs a deck and the 16 keywords, which is a lot for a first morning.

### Options

| | A. Clash Daily (reuse Clash) | B. Daily Dungeon Run (new, WoW-flavoured roguelite) | C. "Guildle" daily guess (new, tiny) |
|---|---|---|---|
| What you do | Every day, the same two short challenges for the whole guild: a **puzzle** ("win this turn": a set board, find the lethal line, 1 to 3 minutes) and a **daily boss** (one match vs the AI with a fixed deck and seed, Champion at 10 Health, starts at 3 mana, about 4 minutes). | Five rooms, pick 1 of 3 cards or blessings after each, auto-resolving fights, a boss in room 5. Different every day, same seed for the guild. | Guess today's WoW Forever dungeon, boss or zone from clues in six tries; share a spoiler-free grid to Discord. |
| Session length | 2 to 5 minutes; the match pauses itself (the server keeps the state), so a raid pull can interrupt it. | 4 to 6 minutes. | 1 to 2 minutes. |
| Effort | **Small to medium, about one week.** Engine, AI, match screen, art and API exist. New: a daily seed and puzzle list, a "Daily" screen as the door, one table for daily results, a guild daily board and streaks, a 60-second tutorial. | Large, three to four weeks: a new engine, balance, new art for rooms and relics. | Small, three to four days: clue data from `data/` (dungeons, bosses, zones), a board, the share text. |
| Fun | High for players who like card games; the puzzle is fun for everyone and teaches the rules. | High, the most "one more run" of the three, but only once it is balanced. | Medium, social; little to do after the guess. |
| Retention | Daily streak, guild board of the day (fewest turns, most Health left), a weekly winner on the Discord recap card; the full Clash (gauntlet, duels, collection) is there for those who want more. | Daily seed and streak; replay value comes from the card pool. | Wordle-style streaks; strong at first, fades without new clue types. |
| Guild tie | Guild daily board, guild duels already exist, cards earned from real achievements (the Standards), Discord card for the day's winner. | Guild daily board. | Grid shared in guild chat. |
| Risk | Clash's rule weight; mitigated by puzzles first and a pre-built deck for the daily boss. The owner put Clash on hold until the app shipped; it has shipped. | Time; it competes with raid launch work. | Game names are Blizzard's; trivia about them is common, but no Blizzard art or logos. |

### Recommendation: A, Clash Daily

It reuses almost everything that is already built and painted, it fits both moments (a puzzle with the morning coffee, a paused
boss match between pulls), and it is the gentle way into the full Clash that already exists. Shape of it:

- A **Play** tab (finding 11) that opens on today's two challenges, my streak and the guild's board of the day, then the full
  Clash below for those who want it.
- **Puzzle of the day**: hand-made boards (`MatchSetup` already supports a set Zone and Health), one solution checked by the
  engine; three tries; result = solved or not and in how many actions.
- **Boss of the day**: fixed seed and decks for everyone, normal AI, Champion Health 10, 3 starting mana; score = won, turns,
  Health left. One scored attempt a day, free practice after.
- **Guild ties**: the guild's daily board in the app, a weekly "Clash Daily champion" line on the existing weekly recap card,
  and (owner's choice) a small number of community points for a 7-day streak. No gold, no EP/GP, nothing to buy.
- **Release**: JavaScript and assets only, so it can reach 0.8.0 phones as an update once the store bundle carries Clash
  (`EXPO_PUBLIC_GUILDED_CLASH=1` in the production profile), plus a bot deploy for the daily table and routes.

If the owner prefers something with no card rules at all, C is the cheap first step (a few days) and A can follow.

## What the owner must decide

1. **The game**: A (Clash Daily, recommended), B or C, or none for now.
2. **Tab bar** (finding 11): replace Alerts with Play and move Alerts into Me as Notifications? Yes / keep five tabs as today.
3. **Community points for the daily streak**: on (a small fixed amount per 7-day streak) or off.
4. **Member list** (missing feature 1): build it next (it shows every member's last seen to signed-in guildmates only).

## Roadmap phone items (owner, 6 December night: "make sure all roadmap items are completed")

The phone items of `docs/plans/AUDIT_2026-12-03_MOBILE.md`, one small PR each, with tests. All app parts are JavaScript only
(they reach 0.8.0 phones with an over-the-air update, owner's OK); none bumps the version.

| Item | State |
|---|---|
| Home "today" card (tonight's raid and my answer, next reset, open help calls) | #1437, at the top of Guild > Raids (the Guild tab opens there since #1433); the help line opens the Map. No bot change. |
| Raid recap after the night (kills, attendance, loot) | #1438: new member route `GET /api/v1/me/raid-recap` (bot deploy + Worker redeploy), "Last raid" card for 48 h. The per-night EP/GP change is not in it (needs the EP ledger; later). |
| Weekly reset and raid unlock countdowns | #1435: "This week" card on the News tab, no sign-in; Tuesday 15:00 UTC (Europe-zone phones: Wednesday 04:00 UTC) and the raid unlock from `raids.json`. |
| Add a raid to the phone calendar | #1436: "Add to calendar" on every raid, a filled-in Google Calendar event link; no native module, no calendar permission. |
| Supporter removes ads | #1434: new member route `GET /api/v1/me/supporter` (the #1376 mark, active and until when only), the banner hides while it lasts. Never a close X. Bot deploy + Worker redeploy. |
| French by default on French phones | Already on main: `mobile/src/phoneLang.ts`, `readLang` falls back to the phone's language. |
| Pin one eas-cli version | Already on main: `eas-cli@27.11.0` in `package.json` scripts, `mobile-store-build.yml` and `mobile-update.yml`. |
| Android assetlinks | **Needs Kevin.** `scripts/mobile-associations.mjs` writes `/.well-known/assetlinks.json` for `top.kcaron.guilded` at site build time, but only from `MOBILE_ANDROID_SHA256_FINGERPRINTS`, which is not in the repo (it must not be guessed). Steps: Play Console > Guilded > Test and release > App integrity > App signing: copy the **app signing key** SHA-256 (and the upload key's, if direct APK installs should verify too); set them comma-separated as `MOBILE_ANDROID_SHA256_FINGERPRINTS` in the website build's environment; rebuild the site; check `https://guildedwow.com/.well-known/assetlinks.json`. |
| Signed over-the-air updates | **Needs Kevin.** Expo's end-to-end code signing for EAS Update needs a paid EAS plan (Production or Enterprise), a code-signing certificate and key (private key kept outside the repo, certificate in `mobile/` with `updates.codeSigningCertificate` and `codeSigningMetadata` in `app.json`), and a **new store build**: phones only check signatures from the build that carries the certificate. Decide the plan first; then the code side is a small PR plus the store build. |
| Two guilds and switching | **Not built; design below.** |

### Two guilds and switching (design, not built)

Today the app keeps one `Session` (`mobile/src/storage.ts`, key `guilded.mobile.session`): one companion credential issued
for one server at sign-in, and every route is called with that server's id. Switching therefore touches more than a picker:

1. **Storage**: a list of sessions (one per server, each with its own credential) plus the current one; `clearSession` signs
   out of the current server only; a one-time move of the old single key into the list.
2. **Sign-in**: "Add a server" runs the same Discord sign-in and appends a session; the server picker on the website already
   lists the member's servers.
3. **Pushes and reminders**: the device is registered per server (`device()` takes the server id), so each session registers
   and unregisters on its own; raid reminders are scheduled per server and tagged, so a switch does not cancel the other
   server's reminders; a tapped push names its server and switches to it first.
4. **Caches**: cached guild data keyed by server id (most keys already include the origin; add the server).
5. **UI**: the guild name in the Guild header becomes a switcher (two or more sessions only), with Add a server and Sign out
   of this server.

About two to three days with tests and a phone check of pushes. It changes stored data on the phone and push registration, so
it should be its own PR, tried on a real phone before an over-the-air update.
