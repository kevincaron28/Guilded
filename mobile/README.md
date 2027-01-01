# Guilded Mobile

Android and iOS share this Expo SDK 58 project. Mobile version **1.3.1**
(the Android versionCode is kept and raised by EAS on each store build) is separate from the bot,
addon and Windows companion version. Both store identifiers are
`top.kcaron.guilded`; the Expo slug is `guilded-mobile`.

The phone app for Guilded. Android and iOS share one Expo project. It does not
change the shared product version (`package.json` at the repo root stays the
bot, addon and Windows companion version). Store identifiers are
`top.kcaron.guilded` (Android package and iOS bundle id) and the Expo slug
`guilded-mobile`.

## What you can do

**Five tabs** (redesign slice 3, `docs/plans/APP_REDESIGN.md`):

- **Guild**: sign-in when signed out; then Raids (the part it opens on; "Running late" on a sign-up, also from the
  2-hour reminder's button; officers and raid leaders get Create raid from a template, Start and attendance), Members
  (`GET /api/v1/me/guild-roster`, search, class filter, last seen, main/alt), Loot (tonight's loot and wishlist matches
  from `GET /api/v1/me/raid-loot`, reserves, my characters and raid teams), Map and More (Crafting, Bank from
  `GET /api/v1/me/guild-bank` with item requests, Activity). The app opens here when signed in (UX audit,
  `docs/plans/PHONE_APP_UX_AUDIT_2026-12-06.md`).
- **Stats**: the website's five leaderboard tabs (31 December 2026). Overview (the first three players and guilds, "My week" checklist:
  raids.json instances plus your own lines, stored on the phone, no guild needed, and this week's summary from
  `GET /leaderboards/summary.json`), Dungeons (`/leaderboards/dungeon-runs.json`: records, then a dungeon's runs, each once; a tap says what
  the score means), Players, Guilds (`/leaderboards/boards.json`), and More: Raids, PvP, Duels, Race to 60, Role grades. Every ranking
  starts under one row of pickers. "Find and follow" on Players searches `/players/search.json` and follows up to 20 players with rank moves.
  "How scores work" reads `/leaderboards/scoring.json`. Public; the app opens here when signed out.
- **Home-screen widget (Android)**: "Next raid" shows the guild's next raid, a countdown, my answer (or "Not answered")
  and the raid after it; tap opens the app. The app saves a small copy after each guild refresh (`src/widget/`), and the widget
  redraws from it every 30 minutes. Needs a store build (native module `react-native-android-widget`); not in the game variant.
- **Me**: my characters (with Make main and Unlink), what I still need to be promoted, badges (album), wishlist, language and sign-out.
- **Alerts**: raid reminders on this phone (24 hours, 2 hours and 60 minutes before), and push for help calls and raid spots.
- **News**: Wowhead headlines and the Blizzard news link. Public.

**1.1.0** (10 December 2026): an opt-in "No ads for 24 h" rewarded video beside the banner (one video = 24 hours without the banner on this phone; never offered to Remove ads owners), a "Remove ads · price" link above the banner, and the listing's in-app purchase line.

**1.0.0** (December 2026, owner: "do all 8 and a polish run and we are officially at version 1.0"; a store build, so a new runtime
version): Guild > More gets Groups (dungeon, PvP and PUG groups: join, leave, post), Announcements (officers write, members get a push on the
new "Guild news" channel), Polls (vote like in Discord; officers create) and, for officers, Applications (accept or refuse); Guild > Raids
gets Raid prep (attunements and world buffs), I'm away (the absence planner: every raid in those days says Can't come) and My raid record
(attendance, habits, loot received, EPGP); Me gets My raids; a public guild page gets Apply; raid reminders and new-raid pushes get
Coming / Late / Can't come buttons; raids and characters can be shared as links. Bot routes in `src/mobile-v1/` (deploy the bot with
migrations `20270418100000_member_absences` and `20270418140000_guild_announcements` before the phone build).

**0.12.3** (8 December 2026, owner OK "Merge, build both, send"; a store build): every fight on Android drew a grey screen since 0.12.2, because the darkness shader's uniforms were a Float32Array that native Skia refuses; they are a plain array on the phone now (#1540).

**0.12.2** (8 December 2026, owner OK "build guilded app too"; a store build): the Play tab game gets painted dungeon art (#1530), lighter frames and a frame meter (#1531) and motion for heroes, monsters and bosses (#1532).

**0.12.1** (7 December 2026, owner OK "both"; a store build): smoother Play tab frames (#1526), raid sign-ups "Remove my reply" (#1525), Settings tabs (#1518).

**0.12.0** (7 December 2026, owner OK "you have my okay"; a store build, so a new runtime version): Me > Settings >
Remove ads, a one-time Google Play purchase (`remove_ads`, expo-iap, #1503). Ko-fi tips no longer remove ads.

**0.11.0** (7 December 2026, owner OK "do the next phone build so everything is updated and live"; a store build, so a new
runtime version): Daily Dungeon Run engine 3 (slower pacing, 9 classes, MMO screen, guild ghosts, #1492), the badge album by
category and grouped Settings (#1496), members, Running late, tonight's loot, officer raid tools, players, PvP, My week, the
guild bank and the Android "Next raid" widget (#1499, native module `react-native-android-widget`), and the real guild map
(#1500). The bot serves one engine version: deploy it (engine 3) only after 0.11.0 is live on Play; 0.10.0 then asks to update.

**0.10.0** (6 December 2026): the Daily Dungeon Run game (#1480; Skia, Reanimated, expo-audio).

**0.9.0** (6 December 2026, owner OK "ship the phone app update to Google Play now"; a store build, so a new runtime version):
everything below that was waiting for 0.8.0 as an update ships in one Play release instead: the audit follow-up (two Android
channels, pull-to-refresh, tappable rows), role counts on every raid and ads tagged under the age of consent, supporters see no
ad banner (`GET /api/v1/me/supporter`; the app sells nothing and links to no payment page), weekly reset and raid unlock
countdowns, add a raid to the phone's calendar, the Today card and the raid recap on Guild > Raids, and the UX audit polish
(#1441-#1446: French, calmer header, tap a character on the public boards, Me settings on their own page, two guild servers,
one Turn on alerts button). No native module changed since 0.8.0. After this build, over-the-air updates target 0.9.0 only.

**Audit follow-up** (3 December audit; JavaScript only; shipped in the 0.9.0 store build):

- **Two Android channels**: "Raids & reminders" (`raids`, unchanged id) and the louder "Calls for help" (`help`). The app says
  `helpChannel: true` when it registers for push; the bot (migration `20270404090000_mobile_help_channel`, deploy it first or after,
  either order works) sends help calls on `help` only to those phones. A phone that already had push on registers again by itself,
  without a permission prompt.
- **Pull-to-refresh fetches what is on screen**: Activity, Map, Crafting, My characters, promotion, badges and a character's page,
  not only the guild hub. A tapped help push reloads a map that is already open.
- **Tappable rows**: a guild on the raid board opens its raids (x of y bosses, kill dates, fight lengths) and its public roster;
  a call for help on the Map shows its pin. Boss names stay English.

**0.8.0 update on Play** (4 December 2026, over the air, no store build): the raid alerts below, the first-run fixes, the 320x50
banner with its 16 dp gap and the phone privacy text about supporters (the app does not read the supporter mark yet, so supporters
still see the banner in the app; nothing in the app sells anything). EAS update group `ea1c9edf-afa9-4ded-bcc9-c3b4450626fc`
(Android update `01a24216`), channel `production`, runtime 0.8.0, code of main `5d6e3dd5` with the store build's `package.json`
and lock file (`ef74060f`). Play still serves versionCode 18 (0.8.0, EAS build `5f997011`). `version` stays **0.8.0**: with the
`appVersion` runtime policy a 0.8.1 would reach no installed app until a new store build.

**Raid alerts** (4 December 2026, owner's four tracks; JavaScript only, so it can reach 0.8.0 as an update; the bot parts deploy with the bot,
migration `20270403090000_mobile_raid_alerts`):

- **New raid**: when a raid is posted for my guild (a bot raid or a Discord event I can see), phones with push on get "A new raid was posted"
  (`mobileRaidChanges` kind `new` in `src/services/mobile-alerts.ts`). Only raids made after the phone's last check (or its enrollment) and in
  the last 48 hours; not to the member who made it or already answered.
- **One nudge a day before**: the 24-hour reminder of a bot raid I have not answered says "You have not answered this raid yet". One per raid and
  phone, ever (`MobileRaidNudge`, shared with the officer's reminder). Without push, the on-device 24-hour reminder says the same.
- **Tap opens that raid**: the push carries the raid id; the Raids part shows it first under "From your notification", with its answer buttons.
- **Officer view**: on each bot raid, officers and raid leaders (the same Discord role check as the companion's officer pages) open
  **Who's coming**: sign-ups by role with caps, Maybe, waiting list, Can't come, and who has not answered (the raid's core, else every raid core's
  members, else members who answered a raid in the last 60 days), with **Send a reminder**: one push to each of them with push on, never twice per
  raid. Routes `GET /api/v1/mobile/raid-roster?guild=&raid=` and `POST /api/v1/mobile/raid-reminder` (`src/services/mobile-raid-officer.ts`),
  allow-listed in `worker/index.mjs`.
- **Switches** (Alerts, under push, on by default): "A new raid is posted" (`newRaids`) and "One reminder a day before a raid I haven't answered"
  (`raidNudges`), optional fields of `POST /api/v1/mobile/device` and its `GET` answer (additive).
- **Raid notification settings** (22 December 2026, owner: "too many notifications. Only alert if i signed up for that raid and when
  one is posted"): the bot sends raid reminders (24 hours, 2 hours, 1 hour) and raid changes and cancellations only to members signed
  up for that raid (in, waiting list or maybe; Interested for a Discord event). Two switches, on by default: "Reminders before raids
  I signed up for" (`raidReminders`) and "Time changes and cancellations of raids I signed up for" (`raidChanges`), optional fields of
  the same route (additive; the rule itself is the bot's, so older apps get fewer pushes too once the bot is updated). A member with
  no answer gets only the new-raid push and the one "not answered" push. Without push, the on-device reminders follow the same rule.

**0.8.0, first over-the-air update** (3 December 2026 audit; JavaScript only, same version and runtime; published on `production`
on 4 December 2026 with the raid alerts, see "0.8.0 update on Play" above):

- **Sign-in keeps waiting** through lost network, timeouts and server errors (`src/signInPoll.ts`): only expiry or a definite
  refusal ends it. It asks again as soon as the app comes back from the browser.
- **The phone's language** is the starting language (`src/phoneLang.ts`: French for any French locale, else English) until the
  member picks EN or FR.
- **16 dp between the ad banner and the tab bar** (`BANNER_GAP` in `src/ads/policy.ts`).
- **Reminders offered after the first "I'm in"** (`src/guild/ReminderOffer.tsx`), once, when neither reminders nor push is on.
  Android asks for the notification permission only after the member says yes.

**0.8.0** (1 December 2026, owner decision: banner ads only; a new native module, so a store build):

- **One AdMob banner** (`react-native-google-mobile-ads`, standard 320x50 `BANNER` since 4 December 2026, was anchored adaptive) between the screen and the tab bar on Stats, News
  and the Guild tab once a guild is open, from the second launch. None on the walkthrough, sign-in or pairing, Me (settings,
  privacy policy, Delete my data, Report a problem) or Alerts. Rules in `src/ads/policy.ts`.
- **Consent first**: Google UMP runs before the first ad request (`src/ads/consent.ts`); ads are non-personalized unless the
  member says yes in that form; max content rating T; Me → Settings → **Ad privacy choices** where Google asks for it.
- **Test ads outside the store**: the real unit only when the binary's update channel is a store one
  (`production`, or `game` for Trash Pull) and not `__DEV__`;
  development and preview builds use Google's sample unit.
- **OTA safety**: the library is required lazily by `src/ads/native.android.ts` only when its native modules exist, so an
  `eas update` reaching 0.7.0 or older never touches it. Two switches: `app.json` `extra.ads.android` and the website's
  `site/releases.json` `mobile.ads.android` (`"off"` stops the banner on every phone at the next launch).
- `app-ads.txt` on guildedwow.com (the Play listing's website), served by the site build and the Worker.
- Store texts: `store/play-data-safety.md` "0.8.0: Google Mobile Ads", `store/play-listing.md`, `docs/PRIVACY.md`.

**0.7.0** (27 November 2026, from the Testers Community report before the production application; a new runtime version and a new
native module, so it ships as a store build, version code 16 from EAS):

- **Sign-in keyboard**: the pairing code, server ID and server address fields scroll above the keyboard (`src/useKeyboardScroll.ts`:
  since Android 15 apps draw edge to edge and the window no longer shrinks for the keyboard), with Next/Done keys and **Hide keyboard**.
- **Privacy policy inside the app** (Me > Settings), with a contents list that jumps to each section. The text is generated from
  `docs/PRIVACY.md` by `node mobile/scripts/gen-privacy.mjs` (`src/privacyText.ts`); `tests/mobile-privacy-text.test.ts` fails when they drift.
- **Help & FAQ** (Me > Settings): sign-in and pairing, sync, alerts, raids and crafting, common problems, in English and Québec French (`src/helpText.ts`).
- **Report a problem** (Me > Settings): a problem or an idea, filed through the existing `POST /api/v1/mobile/report` (like `/report bug`, a
  reference back; version, platform and screen only), plus the Guilded support community link. There is no support e-mail address.
- **Rate this app** opens the Play listing (Google asks apps not to start the in-app review sheet from a button). The **in-app review sheet**
  (`expo-store-review`, Google Play In-App Review API) is asked for once, ever, after a raid sign-up or a guild refresh, from the third
  session and never in the first minute of a launch (`src/review.ts`). **Share this app** opens the system share sheet with the Play link.
- **First-run walkthrough** in four swipeable steps: the app, the five tabs, how to sign in, reminders and the sample guild.
- **Android Back on the home screen** asks for a second press ("Press Back again to exit") instead of closing the app
  (`src/useBack.ts`: one Back stack for every layer, with that as the last step).

**0.6.0** (24 November 2026, owner's list; the bot parts deploy with the bot):

- **Push for help calls and raid spots.** A guildmate's call for help in game reaches every other member's phone that has push on
  (title "Call for help", "<name> needs help in <zone>"; a tap opens the guild map). A member moved off a raid's waiting list gets
  "A spot opened up: you are in the raid" (a tap opens Raids). Each has its own switch under the push switch in Alerts, on by default.
  Server: `MobileDevice.helpCalls` / `raidSpots` (migration `20270315090000_mobile_alert_kinds`), optional `helpCalls` and `raidSpots`
  on `POST /api/v1/mobile/device` and in its `GET` answer (additive: older apps send and read only `enabled`), queued by
  `src/services/mobile-notices.ts` (from `onHelpCallStored` in `src/main.ts` and `tellPromoted` in `src/commands/raid.ts`) and sent by
  `runMobileAlerts`. Calls older than 20 minutes are not pushed, at most one help push per phone every 5 minutes, and a call cleared
  in game before the send is dropped. Both go on the existing Android channel `raids` (now named "Raids & guild calls").
- **Guild activity** (Guild tab, Activity part): the last 14 days of joins, departures, removals, promotions and demotions (the in-game
  guild log the addon reads), guild bank gifts and raid boss kills, newest first and grouped by day. `GET /api/v1/me/guild-feed?guild=<id>`
  (`src/services/mobile-guild-feed.ts`, active members of that server only, allow-listed in `worker/index.mjs`). Offline copy, erased on sign-out.
- **Crafting from the phone** (Guild tab, Crafting part): search an item (2+ letters) to see who in the guild can make it (the recipes their
  addons scanned), pick a quantity and optionally the crafter, add a note, **Ask for it**; my open requests below. `GET /api/v1/me/crafting?guild=&q=`
  and `POST /api/v1/me/craft-request` (`src/services/mobile-crafting.ts`): the same request as `/craft request` (craft.ts limits), only for a recipe
  somebody knows, then posted like the others (`postCraftRequest`). Both allow-listed in the Worker.
- **My character page** (Me tab, My characters, **Details**): the character's dungeon rank in each level bracket (#4 of 120, points), its 10 newest
  runs of the season (rated or not), its duel record (rating, W-L, rank, best streak) and a pointer to the badge album. Public numbers from
  `/leaderboards/boards.json?player=<name>` and `/leaderboards/duels.json?player=<name>` (additive `player` part; a hidden profile never matches). Offline copy.

**0.5.2** (24 November 2026, tester update; JavaScript-only, nothing built or submitted): polish found walking the app at 390 x 800.

- Class names read like the game and in French ("PALADIN" -> Paladin, "WARLOCK" -> Démoniste) on the boards, the duel ladder, the roster, Me and the map; roles read Tank / Healer (Soigneur) / DPS.
- "WoW Forever" / "forever" is no longer printed on every row and header (Guilded is Forever only); guild rows lose the repeated "No public page".
- Duel rows say "Level 14" instead of a bare 14; two links under the ladder open the website's duel stats and the World PvP page (no public JSON for those yet).
- The English Raids intro no longer says signing up happens only in Discord (the French one was already right).
- Alerts: the three alerts the server does not send yet are a plain "Coming later" list, not switches that can never turn on.
- The first-launch picture has a fixed height (at most a quarter of the screen): on small phones it pushed the title below the fold.
- The sample guild's characters are level 60 and 58 (WoW Forever's cap), not 80.

Version 0.5.2 is a new runtime (`appVersion` policy), so it reaches testers as a store build (`production` profile), not as an update to 0.5.1.

**0.5.1** (22 November 2026, owner decisions; JavaScript-only, so it can ship as an update or a store build; version fields only, nothing built or submitted):

- **Raid sign-up from the phone**: on the Raids part of the Guild tab, each raid made by the bot has a role (Tank, Healer, DPS) and **I'm in / Maybe /
  Can't come**. The server applies the Discord post's own rules (role caps, melee/ranged seats, waitlist, core priority, the deadline), refreshes the
  signup post and tells a promoted or bumped player, as the post's buttons do. Routes, under the companion sign-in: `GET /api/v1/me/raid-signups?guild=<discord id>`
  (my answer on each upcoming raid) and `POST /api/v1/me/raid-signup` (body `{ guildDiscordId, raidId, choice: YES|MAYBE|NO, role? }`), served by
  `src/services/mobile-raid-signup.ts` and allow-listed in `worker/index.mjs`. A Discord scheduled event (id `discord:...`) has no sign-up list: no buttons.
  The sample guild answers on the phone only. 409 `closed` is the deadline.
- **Reminders a day, two hours and an hour before** each raid (local notifications, identifiers `guilded-raid-<id>` for the hour and `... 24h` / `... 2h`), none for a
  raid answered "Can't come". The bot's push sends the same three (`mobileRaidChanges`, `lead` on the early ones) once push is on; push replaces the local ones.
- French copy now uses **tu** (owner decision, 22 November 2026).
- Fixes from the audit: 401 on any screen signs the app out at once (`onSessionCleared`), the duel ladder note no longer names a date, the roster rank line is not repeated,
  one Android channel name ("Raids"). Remote notifications are **on** in `app.json` (`enableRemoteNotifications: true`): an iOS build needs the APNs key in EAS; see
  "Push setup" below.

**0.5.0** (19 November 2026, owner: "finish the applications and website"; a new runtime version, so it ships as a store build, not an update): the app catches up with the 9.4 website and bot.

- **My characters** (Me tab, signed in): every character linked to you with its Discord server, in-game guild rank, level, main or alt and
  confirmed or reported, plus **Make main** and **Unlink** (Unlink asks first: the character leaves your list, its history stays, a
  BLOCKED claim stops it linking back and the officers see a log line; link it back with `/character list` in Discord). Routes, under the
  companion sign-in: `GET /api/v1/me/characters`, `POST /api/v1/me/characters/main` and `/unlink` (body `{ character }`; the server re-reads
  the id and refuses another member's or an unknown one with the same 403 and no name), served by `src/services/me-api.ts` and allow-listed in
  `worker/index.mjs`. The sample guild keeps the older hub list.
- **What I still need to be promoted** (Me tab): `GET /api/v1/me/promotion`, one card per server: linked, days at the starting rank, level
  and voice minutes over 7 days against the server's rule (the numbers `/promotion status` uses), or "already <rank>" / "switched off".
- **Raids** (Stats tab, third section): the public `GET /leaderboards/raids.json` (guilds by bosses killed, first kills on Guilded), with the
  "Raids open 9 December" note until the first kill. Boss and raid names are English: the JSON carries no French names.
- **World PvP is not in the app yet**: the website's PvP leaderboard has no public JSON, so there is nothing to read (a `pvp.json` is the missing piece).
- Everything new is in French as well, and the new lists keep the offline snapshot (`useCachedResource`; the member's own two are
  erased on sign-out with the other guild snapshots). `versionCode` is untouched: EAS raises it.

**0.4.1** (18 November 2026, owner decision "Yes, build it"; uploaded to testers only after 0.4.0 passes review): the polish round (#1104: safe areas, Android Back on every layer, retry cards and pull to refresh, 44 dp touch targets, empty-state art, simpler sign-in) and the portrait screen made optional for Play device reach (#1103).

**0.4.0** (18 November 2026, owner decision "build 0.4.0"; a new runtime version, so it ships as a store build):

- **Push alerts on** in store builds: the production profile needs the Firebase `GOOGLE_SERVICES_JSON` EAS file variable
  (`app.config.js` refuses a production Android build without it; `production-no-push` is the opt-out). The Alerts switch asks
  for the Android 13+ notification permission (after creating the `raids` channel), registers the Expo token with
  `POST /api/v1/mobile/device` and unregisters it when switched off; when Android will not ask again it offers "Open phone settings".
  The bot schedules the reminders (`runMobileAlerts`, every 60 s from `src/main.ts`).
- **Timeouts**: every request goes through `fetchBounded` (15 s, `getJsonBounded` for public JSON).
- **Offline snapshots** (`src/cache.ts`, `@react-native-async-storage/async-storage`): the last good boards, news, summary,
  duels and the signed-in guild views show at once with "Last updated", then refresh. Guild snapshots are erased on sign-out and
  on Delete my data. The sign-in credential stays in SecureStore.
- **Stats**: Dungeons | Duels sections and a season picker. `GET /leaderboards/boards.json?season=<id>` lists `seasons` and
  `seasonId`; `GET /leaderboards/duels.json?when=<id>` lists `seasons` (404 until the ladder opens on 1 December 2026).
  There is no world PvP JSON yet.
- **First-launch intro** (3 screens, Skip) and visible sign-in steps; **roster** search, class and role filters and sorting
  (name, level; EP/GP lists by priority, EP, name; the server sends no "last seen").
- **Error boundary** with Try again and a manual "Send error report" (`POST /api/v1/mobile/report`, no sign-in, five per
  network per hour, filed like `/report bug`).

- **Guilded Clash is hidden** (on hold since 14 November 2026, not deleted). It appears only in a build made with
  `EXPO_PUBLIC_GUILDED_CLASH=1`: without it `metro.config.js` swaps `src/clash/entry` for an empty module, so the
  bundle carries neither the game nor its card art, and the Me tab shows no teaser. What follows describes the game
  when the flag is on (Me tab, under the badges; `src/clash/`): the collection, free
  packs with crafting, matches against the AI and the PvE gauntlet, from
  `/api/v1/companion/cards` and `/api/v1/companion/clash/*`. Signed out, in the
  sample guild, or on a server without the game, a local sample game runs
  instead (`src/clash/mock.ts`, not the rules engine). Card text comes from
  `src/clash/set1.ts`, generated with `npx tsx mobile/scripts/gen-clash-cards.ts`.
  Art shows a placeholder until each card gets an `artUrl`.
  **Play** has three parts: **Solo** (AI and gauntlet), **Guild** (challenge a guildmate from the roster,
  accept or decline challenges with their expiry, your matches with "Your turn" badges on a 24-hour turn
  clock or live 60-second turns, and the weekly guild board) and **Ranked** (the waiting room, your rank
  and stars this season, the season end, ranked matches in progress, the global and server ladders).
  These use the player-vs-player routes of #644 under `/api/v1/companion/clash/` (`challenge`, `accept`,
  `decline`, `challenge/partners`, `duels`, `duel`, `duel/intent`, `duel/concede`, `ranked`,
  `ranked/join`, `ranked/leave`, `leaderboard`); a duel opens on the same match screen, with
  "Waiting for <name>" on the opponent's turn. The hidden matchmaking rating is never sent to the phone:
  the rank and stars are the visible band.

Signed out, Me and Alerts show a sign-in card. The sample guild fills every tab.
Shared pieces live in `src/ui/`; the signed-in state is `src/useGuild.ts`.

**What each part does**

- **Guild** signs in with the same companion flow as the Windows app. The phone
  calls `POST /api/v1/companion/sign-in` and opens `/me/companion` in the
  browser. You choose the server there and press Connect. On Android (0.12.0)
  the start sends `appReturn: true`, so the page asks for no code: it sends the
  browser back to `guilded://sign-in?proof=...` (an intent naming the app's
  package) and the poll carries that proof, like the Windows app's local port.
  The web build, and servers that do not answer `appReturnAccepted`, still show
  the short code to type. The phone polls `POST /api/v1/companion/sign-in/poll`. A
  `/character link` code still works through `POST /api/v1/addon-pairings`.
  The credential is stored in the device keychain (on the web preview it stays
  in local storage on that browser). The app does not copy the website's
  session cookie.
- **Characters** come from `GET /api/v1/hub`: name, realm, class, spec, level,
  guild rank, and raid-core role.
- **Reserves** are the same hub list. The phone does not write them. Soft
  reserves stay in the game addon; the next officer upload replaces the list.
- **Wishlist** uses `GET` and `POST /api/v1/manage` (`wishlist.set` and
  `wishlist.remove`) for your own characters.
- **Raids** uses `GET /api/v1/standings` (upcoming raids, the next raid's
  roster, EP/GP) and the core boards on `/api/v1/manage`. Members answer a raid
  made by the bot from the phone (see 0.5.1). Item prices and roster edits stay
  on the Windows companion.
- **Alerts** are off until you turn them on. The phone schedules local reminders
  24 hours, 2 hours and 60 minutes before each upcoming raid it already
  downloaded (none for a raid answered "Can't come"); once push is on, the bot
  sends them instead, with the help-call and raid-spot alerts (0.6.0). A raid
  that starts too soon for a reminder is shown and not scheduled.
- **Map** (Track M) uses `GET` and `POST /api/v1/companion/guild-map`: where
  guildmates were last seen outdoors (dots on a plain grid with zone names, no
  game map art), a 28-day heat map of where the guild plays, and calls for help
  from the last six hours with time and attackers. Signed-in members of the
  same guild only, never public. Positions arrive with companion uploads, so
  they are last seen, not live. **Share my position** is on by default; turning
  it off deletes the member's stored positions. Officers: `/officer roster map`.
  Calls for help also reach the other members' phones by push (0.6.0).
- **Look at a sample guild** fills those screens with fictional names. It does
  not sign in and does not call the bot.

Desktop-only work stays on the Windows companion: WoW SavedVariables, writing
standings back into the game, and PoE2 `Client.txt`.

The default server is `https://guildedwow.com`. A guild that runs its own
bot can change **Server address** on the sign-in screen, or set
`EXPO_PUBLIC_GUILDED_WEB_URL` before starting Expo. Use https. http is accepted
only for localhost.

## Run it

```sh
cd mobile
npm ci
npm start
npm run typecheck
npx expo install --check
npx expo-doctor
```

`npm run web` provides a browser preview. Use a native development/store build
for device credentials, remote push and verified links; Expo Go does not prove
release notification, app-link, signing or OTA behavior. The default API is
`https://guildedwow.com`; self-hosted guilds can choose an HTTPS server.
HTTP is accepted only for localhost development.

Guild sign-in uses the existing companion approval page and polling API, not
the website cookie. Credentials use SecureStore on native devices. The web
preview stores credentials in that browser, so sign out on shared machines.
Sample mode uses fictional data and must not register devices or send writes.
SavedVariables and PoE2 Client.txt remain Windows companion responsibilities.

## Existing account and project setup

On 4 November 2026, `eas whoami --non-interactive` returned **Not logged in**.
No verified Expo project UUID, Android signing fingerprint or Apple team ID
was available. No account/project was created and no build was submitted.
These are release inputs, not values to guess.

After signing into the owner's actual Expo account, inspect the existing
project with `npx eas-cli@27.11.0 project:info`. Use the verified UUID as
`EAS_PROJECT_ID`, and the actual account slug as `EAS_OWNER` if required. Keep
these public identifiers consistent in local build/update and EAS environments.
Set `GOOGLE_SERVICES_JSON` as an EAS **file** environment variable containing
the actual Android Firebase configuration. The config consumes its local path;
Android EAS builds fail if it is missing. Configure FCM V1 service credentials
separately through EAS; never commit either file.

`app.config.js` adds `extra.eas.projectId` and the Expo update URL only when the
UUID is present; native EAS builds fail clearly if it is missing. Local Expo
preview remains usable without it. Never put signing keys, service account
JSON, APNs keys or access tokens in the repository or EXPO_PUBLIC variables.

Discord OAuth still finishes on the existing website callback. The phone is
not a new OAuth client. Configure notification credentials through the actual
EAS project: Android FCM V1 and iOS APNs. The native notifications plugin enables
remote notifications, but that alone does not provide delivery credentials,
backend deployment or end-to-end acceptance. Notifications require explicit
member opt-in.

## Build profiles and versions

| Profile | Android | iOS | OTA channel |
| --- | --- | --- | --- |
| preview | Internal APK | Simulator build | preview |
| device | Internal APK | Physical-device ad hoc build | preview |
| production | Store AAB | App Store build | production |
| store | Alias of production | Alias of production | production |

```sh
npx eas-cli@27.11.0 build --platform android --profile preview
npx eas-cli@27.11.0 build --platform ios --profile preview
npx eas-cli@27.11.0 build --platform ios --profile device
npx eas-cli@27.11.0 build --platform android --profile production
npx eas-cli@27.11.0 build --platform ios --profile production
```

Production requires Google Play/App Store accounts and signing. iOS ad hoc
requires registered devices; simulator output cannot install on an iPhone.
There is no automatic submit configuration. Build/submission commands are for
the owner to run after release review; they were not run during preparation.
EAS raises the Android versionCode (and the iOS buildNumber) by itself on each store build;
update mobile/package.json and expo.version together for a new user
version. Do not bump the repository root version for a mobile-only release.

## OTA updates

The `appVersion` runtime policy accepts updates for the same mobile app version.
A native dependency/config change needs a new native build **and a new app
version** so incompatible updates cannot target old installs. Preview and
production use separate channels. On launch, before interactive screens,
`prepareLaunchUpdate()` checks and fetches a compatible update and reloads only
if the fetched result is new. It runs once per launch, skips development and
web, and disables the duplicate automatic native check.
Network failure keeps the embedded/latest successful update. Without a real
project UUID, OTA stays disabled. Use the same verified EAS project/environment
when building and publishing, and verify on a signed preview build first.

```sh
npx eas-cli@27.11.0 update --channel preview --environment preview --platform android
npx eas-cli@27.11.0 update --channel production --environment production --platform android
```

Updates must respect store rules; OTA is not a replacement for native review.

### First over-the-air update (rehearsal plan; the owner runs it)

**Published 4 December 2026:** step 6 ran from main `5d6e3dd5` with the `ef74060f` package files (update group
`ea1c9edf-afa9-4ded-bcc9-c3b4450626fc`). The preview rehearsal (steps 1, 3-5) was skipped: there is still no 0.8.0 preview
build. The phone checks of step 4 are owed on a Play install. To roll back, follow step 5 with `--channel production
--environment production`. Use this recipe again for the next update to 0.8.0 (fresh folder from the newest main).

**Checked on 3 December 2026** (read-only):

- Runtime version is the app version (`appVersion` policy): **0.8.0**. Keep `version` at 0.8.0, or the update reaches nobody.
- The Play build is EAS build `5f997011` (version code 18), made from commit **`ef74060f`**, channel `production`.
- The `production` and `preview` channels exist. No update had been published on `production` (the first one went out on 4 December).
- There is **no 0.8.0 preview build**, so the rehearsal needs one.
- The EAS `production` environment holds only `GOOGLE_SERVICES_JSON`; nothing turns Clash on (`metro.config.js` leaves it out).
- Since `ef74060f`, main moved four **native** packages by a patch (expo 58.1.1, expo-modules-core 58.2.1, expo-file-system
  58.0.16, expo-notifications 58.1.11). An update from main as it is would run their new JavaScript on the old native code.
  **So publish with the store build's `package.json` and lock file**, as below. This stays true until a new store build.
- The app checks for an update at launch, waits up to 8 seconds, and restarts itself when one arrived. A slower download
  applies at a later launch.

All commands are PowerShell. Do not commit anything in the `guilded-ota` folder.

**1. One-time folder, and the rehearsal build** (the app as members have it today, as an installable APK):

```powershell
cd "$HOMEDesktopQuebec Gold Bot"
git fetch origin
git worktree add ..guilded-ota ef74060f
cd ..guilded-otamobile
npm.cmd ci
npx.cmd eas-cli@27.11.0 build --platform android --profile preview
```

On the test phone, uninstall the Play app (the signatures differ), install the APK, and set the phone to French. It opens
in **English**: that is the old code. Close it.

**2. Put the new code in the folder, with the store build's packages:**

```powershell
cd "$HOMEDesktopguilded-ota"
git fetch origin
git switch --detach --force origin/main
git checkout ef74060f -- mobile/package.json mobile/package-lock.json
cd mobile
npm.cmd ci
npm.cmd run typecheck
```

**3. Publish to preview only:**

```powershell
npx.cmd eas-cli@27.11.0 update --channel preview --environment preview --platform android --message "0.8.0 first-run fixes (rehearsal)"
```

**4. Check on the phone.** Open the app, wait for it to restart (or close it fully and open it again).

- [ ] It is in French without touching EN/FR (this also proves the update arrived).
- [ ] Sign in with Discord: while in the browser, turn on airplane mode for 20 seconds, turn it off, approve. Back in the app
      the same code is still there ("On réessaie") or you are signed in.
- [ ] Stats, from the second launch: a test banner, with clear space above the tabs.
- [ ] Guild > Raids, "J'y vais" on a real raid: the reminder offer shows; "Activer les rappels" asks Android for permission;
      Alerts then lists the reminders.
- [ ] Me and News open, and there is no Clash card.

**5. Rehearse the way back** (still preview): publish the old code as a new update, and check that the app returns to English
after a restart or two. Then repeat steps 2 and 3 to bring the new code back.

```powershell
cd "$HOMEDesktopguilded-ota"
git switch --detach --force ef74060f
cd mobile
npm.cmd ci
npx.cmd eas-cli@27.11.0 update --channel preview --environment preview --platform android --message "back to 0.8.0 as built"
```

**6. Publish to everyone**, from the folder as step 2 left it:

```powershell
npx.cmd eas-cli@27.11.0 update --channel production --environment production --platform android --message "0.8.0 first-run fixes"
```

Reinstall the app from Play on the test phone, open it twice and repeat the checks of step 4 (the banner is a real ad there:
do not tap it).

**If production goes wrong:** run the commands of step 5 with `--channel production --environment production`. Do not rely on
`eas update:roll-back-to-embedded`: the app's own launch check (`src/updates.ts`) does not act on that answer yet.

When you are done: `git worktree remove --force ..guilded-ota` from the main folder.

## App links and website association

Native builds register `guilded://` and the narrow HTTPS path
`https://guilded.kcaron.top/app/*`. OAuth and general website navigation remain
on the website. The Worker gives `/app/raids` and `/app/alerts` a calendar
browser fallback, ranks a leaderboard fallback, and other guild screens a
signed-in profile fallback. Only EN/FR language is forwarded; arbitrary redirect
parameters are ignored.

Since 6 December 2026 the site build publishes the Play App Signing fingerprint by itself
(`PLAY_APP_SIGNING_SHA256` in `scripts/mobile-associations.mjs`, read from Play Console); no Cloudflare variable is needed for
Android. A set `MOBILE_ANDROID_SHA256_FINGERPRINTS` replaces it (for example to add a preview certificate).

For verified HTTPS links, configure the website build with public identities
from the real signing accounts:

- `MOBILE_ANDROID_SHA256_FINGERPRINTS`: comma-separated colon-delimited SHA-256
  certificate fingerprints. For Play installs, use the **Play App Signing**
  certificate from Play Console; an upload certificate alone is insufficient.
  Include the preview certificate only if preview links should also verify.
- `MOBILE_APPLE_TEAM_ID`: the actual ten-character Apple team identifier.

`scripts/mobile-associations.mjs` validates these inputs and the site build
emits `/.well-known/assetlinks.json` and/or
`/.well-known/apple-app-site-association`. Missing inputs omit that platform's
file and remove stale output. No placeholder identity is published. Deploy the
website with these inputs, then check both endpoints return HTTP 200 JSON
without authentication or redirects before testing device links. HTTPS link
verification remains pending until this is done; custom schemes need an
installed native app but no association file.

## Release checks still requiring devices/accounts

Confirm sign-in/revocation and guild isolation with real accounts; opt-in,
opt-out, Android permission denial, iOS push and notification taps on physical
devices; verified HTTPS links from another app; offline launch and cached data;
preview OTA installation/rollback; store privacy forms and screenshots; and
release signing/submission. Source/build checks do not establish these results.

Reference: [Expo updates](https://docs.expo.dev/versions/latest/sdk/updates/),
[runtime versions](https://docs.expo.dev/eas-update/runtime-versions/),
[Android app links](https://docs.expo.dev/linking/android-app-links/),
[iOS universal links](https://docs.expo.dev/linking/ios-universal-links/).

`eas.json` sets `appVersionSource` to `remote` with `autoIncrement` on the
`production` profile: EAS keeps the Android versionCode, seeded from `app.json`, and
raises it on each store build. The version name lives in `app.json`. Do not bump the repo root version for a phone-only build: that
version posts a Discord notice from the bot.

Submission (`npx eas-cli@27.11.0 submit`) needs the Apple and Google accounts. The
first iOS store build also needs a distribution certificate and a provisioning
profile; EAS can create them when the Apple account is logged in. Google Play
needs a Play App Signing key, which Play Console creates the first time you
upload.

## What the owner still has to do

- **Deploy the website worker** after this change is merged. The public site
  already forwarded sign-in, wishlist and standings. It did not forward
  `GET /api/v1/hub`, so characters, guild rank and reserves 404 until that
  deploy. A self-hosted bot already serves `/api/v1/hub` and needs no worker
  change. Localhost Expo web is also allowed to call the API from the browser
  after the deploy; phone builds do not need that header.
- **Discord OAuth.** No new redirect URI. Sign-in still finishes on
  `https://guilded.kcaron.top/auth/callback`, which is the website's existing
  Discord redirect. The phone never becomes an OAuth client. Remote push is on
  in `app.json` (`enableRemoteNotifications: true`): an iOS build needs the APNs
  key in EAS, and Android needs the FCM V1 credentials described above.
- **Store accounts and signing**, as above. The app id is `top.kcaron.guilded`
  on both stores. Create the store listings in that name before the first
  upload.
- **A real Discord account** to try the live guild screens. Sample data is
  only a preview.

## Google Play at the lowest cost (plan, 6 November 2026)

Only the owner can do these steps (accounts, payment, identity). Nothing needs Google Cloud OAuth
verification: Guilded signs in with Discord, not Google, and calls no Google API.

1. **Developer account:** play.google.com/console, personal account, one-time **USD 25**. Identity
   verification (government ID) and phone verification are free. Allow a few days.
2. **App listing:** package `top.kcaron.guilded`. Fill in Data safety (what is collected: Discord ID,
   characters, stats; everything is shared, per `docs/PRIVACY.md`), content rating and target audience,
   and link the privacy policy URL on the website.
3. **Closed test:** new personal accounts must run a closed test with **at least 12 testers for 14
   continuous days** before production. Invite Québec Gold members by email or Google Group;
   they install through the Play testing link. Ship the existing EAS build with
   `eas build -p android --profile store` (AAB), then upload it to the closed track.
4. **Production:** after the 14 days, apply for production access in the Console (a short
   questionnaire about the test), then publish. Updates go out through EAS OTA for JS changes
   and new AABs for native changes.
5. **Push notifications** (optional, free): a Firebase project for `top.kcaron.guilded`, the
   `google-services.json` as an EAS file secret, and FCM credentials in EAS. Needed only for
   remote alerts such as calls for help; on-device reminders work without it.

Total cost: USD 25 once. Until then, the free preview APK on GitHub stays available.

## Push setup (what the owner provides; nothing here is built or changed yet)

Local reminders work without any of this. Remote push (changes, cancellations and the three reminders reaching a phone with the app closed) is already coded on
both sides (`src/services/mobile-alerts.ts`, `mobile/src/notify.ts`, the Alerts tab switch). It starts working when:

1. **Firebase (Android).** console.firebase.google.com: create a project, add an Android app with package `top.kcaron.guilded`, download `google-services.json`.
   In EAS (expo.dev, project `guilded-mobile`, environment `production`): create a **file** variable `GOOGLE_SERVICES_JSON` with that file. Then, in the project's
   **Credentials** for Android, upload a Firebase service-account key for **FCM V1** (Firebase: Project settings, Service accounts, Generate new private key). Never commit either file.
2. **Apple (iOS).** With the Apple Developer account: let EAS create the push key (`npx eas-cli@27.11.0 credentials`, iOS, Push Notifications), or give it an APNs key (.p8) with its key id and team id.
3. **Expo access token.** expo.dev, Account settings, Access tokens: create one. Add it as the GitHub secret `EXPO_TOKEN` (enables the manual OTA workflow) and, if
   the bot should send with an authorised Expo account, as `EXPO_ACCESS_TOKEN` in the bot's environment (`src/config.ts`; `expoHeaders` uses it).
4. **A store build with push**: `npx eas-cli@27.11.0 build --platform android --profile production` (not `production-no-push`) and the iOS production build. The version name changes only in a reviewed PR.
5. **Check** on a real phone: Alerts tab, switch on "Remote alerts", accept the permission; the bot's next minute tick registers the token; raise a test raid a day ahead and watch
   the 24 h / 2 h / 1 h pushes (the bot sends them even when the phone's local reminders are off).
