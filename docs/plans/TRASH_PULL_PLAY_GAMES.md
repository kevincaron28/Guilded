# Google Play Games Services in Trash Pull

Owner ask (11 December 2026): add Play Games Services where it helps. Only Trash Pull gets it: the Guild Sync app,
Cardstead and GoldCandle are not listed as games on Play, and Play Games is built for games.

## What players get

- **Automatic sign-in** (Play Games v2 signs in by itself at launch; Settings shows a button only when it did not).
- **35 achievements, 1000 points** (`mobile/src/game/playGamesProgress.ts`): 7 reachable in the first two hours, one per
  campaign zone, heroes, stars and heroic, renown, the Hall and Heat, kills, elites, shrines, co-op, raids and the crypt.
  Google shows achievements on the game's Play Store page and can turn them into Play Points quests (June 2025 blog).
- **3 leaderboards**: renown and campaign stars (sent from the menu), and the daily crypt (a scored daily run's score;
  Play Games keeps daily, weekly and all-time views by itself).
- **Recall**: the guest online account (friends, cloud save, name) is linked to the player's Play Games profile, so a new
  phone gets it back with no recovery code, and a phone with no heroes takes the cloud save by itself.
- Not used: Play Games Saved Games (the game has its own cloud save) and Play Games friends (later, if asked).

## How it is built

- `mobile/modules/play-games`: a local Expo module (Kotlin, `play-services-games-v2` 21.0.0). Its `build.gradle` builds
  the real code only when `APP_VARIANT=game`; the Guilded app compiles a stub with the same names that says "not available",
  so it carries no Play Games library.
- `mobile/game-play-games.js`: the Play Games project id and the achievement and leaderboard ids (public). Empty project
  id = the game builds exactly as before. `app.config.js` adds `plugins/with-play-games.js` (string resource + `APP_ID`
  meta-data) and `extra.playGames` (the ids) when it is set. `game-store-build.yml` checks the bundle has the meta-data.
- `mobile/src/game/playGames.ts`: sends what changed each time the menu comes back (remembered per Play Games player, so
  nothing is sent twice); `Account.life` (lifetime totals) feeds the achievements.
- Recall: the phone sends a one-time session id with its hub hello (`recall`). The bot (`src/services/play-games-recall.ts`)
  stores, at Google, a token that is the account id and key sealed with `TRASH_PULL_RECALL_SECRET` (AES-256-GCM) and
  reads it back for a phone with no account. If Play Games is already linked to another live account, nothing is replaced:
  the phone shows "Switch / Keep this one" in Settings > Online account.

## Setup (once)

Status 11 December 2026: steps 1 to 4 are done (project id 741995570686, Google Cloud project `trash-pull`, Android
client for the app signing key, 35 achievements imported with French names and icons, 3 leaderboards, ids in
`mobile/game-play-games.js`; the import zip's icons were JPEG to keep it small). The OAuth consent screen needs no
extra scopes for Play Games v2 and is published (In production; no logo, so no verification). Steps 5 to 7 are still owed.

1. Play Console > Trash Pull > Grow users > Play Games Services > Setup and management > Configuration: create a new
   Play Games Services project ("No, my game doesn't use Google APIs"), display name "Trash Pull".
2. Google Cloud (the project Play Console creates or links): OAuth consent screen (external, scopes `games` and
   `games_lite`, published), then an **Android** OAuth client for `top.kcaron.trashpull` with the **App signing key
   SHA-1** from Play Console > Test and release > Setup > App signing. Add it as the credential in Play Console.
3. Achievements: `npx tsx scripts/play-games-import.ts <folder>`, zip the folder's files (no subfolder; the mapping file must be named `AchievementsIconsMappings.csv`) and import the
   zip under Achievements. Leaderboards (create by hand): "Renown", "Campaign stars", "Daily crypt" (all: numeric,
   larger is better, no limits). French names: "Renommée", "Étoiles de campagne", "Crypte du jour".
4. Copy the project id and every achievement and leaderboard id into `mobile/game-play-games.js` (keys = the `key` of
   each achievement, and `renown`, `stars`, `crypt`).
5. Testers: add the testers' Google accounts (or turn on the closed test track) under Testers, then **Publish** the Play
   Games configuration before the release that carries it.
6. Recall on the bot: give the bot's service account (`GOOGLE_SERVICE_ACCOUNT_FILE`, the raid sheet one) access to the
   Trash Pull app in Play Console (Users and permissions), set `TRASH_PULL_RECALL_SECRET` (32+ random characters, never
   changed afterwards) in the bot's `.env.local`, deploy. Without it the hub ignores Recall and nothing else changes.
   (17 December 2026) With the raid sheet account, from another Google Cloud project, Google answered every lookup
   "Passed Recall session id is invalid" (410). Use a service account made in the game's own Cloud project (`trash-pull`),
   given Trash Pull access in Play Console, and point `TRASH_PULL_RECALL_ACCOUNT_FILE` at its key (it wins over
   `GOOGLE_SERVICE_ACCOUNT_FILE` for Recall only).
7. Data safety: Play Games sign-in is Google's own; the game sends no new data of its own (the Recall token holds only the
   sealed account id and key).

## Sidekick (asked by Kevin, 26 December 2026)

Google's own button over the game (screenshots, recording, achievements, streaks). Google Play adds it to the bundle, so the
game carries no library for it ([Google's page](https://developer.android.com/games/pgs/play-games-sidekick)). It shows on
Android 13 or newer with 3 GB of memory, for a player with a Play Games profile and the game installed from Google Play.

- **Where it starts**: `mobile/plugins/with-play-games.js` writes `res/xml/play_games_sidekick.xml`: right edge, 51% down, and hidden
  for a new player's first 15 minutes. Picked on the screen pictures: under the home's Gift button and over its arrow, over the
  level-up cards and the PULL button, over "Wear it" on the win screen, clear of the top bar and the Remove ads line. The
  player can drag it. The store build stops when the entry is missing.
- **Not on yet.** With the next version, on Kevin's yes: Play Console > Test and release > Advanced settings > Play Games Sidekick,
  switch it on for new bundles, then send the bundle with "Trash Pull to Google Play" as usual (Google supports it for uploads by the API).
  Use its `draft` mode the first time: the script compares the file Google received with the one that was built, and nobody has yet seen
  what Google answers for a bundle it adds Sidekick to. If it differs, the script stops before the release and changes nothing.
- **To see it as a tester**: Play Store > Settings > About, tap the version seven times, then General > Developer options > Play Games
  Sidekick. A fresh install waits 15 minutes.
- Google's automatic text translation stays off: the game's words are not in Android's text files, and it has its own French.

## Is the player signed in by default?

Yes, by Play Games v2: it signs in at launch with no question, for a player who has a Play Games profile. On 26 December 2026 the start moved to
`Application.onCreate` (`PlayGamesPackage.kt`), where Google asks for it; until 1.3.2 it started only once the game's code had loaded.
A player without a profile, or whose sign-in failed, sees nothing outside Settings: the button is only there. Google advises
asking once at a natural moment, such as after the first fight.

- [ ] Confirm the sign-in on a real phone, from a Google Play install (an emulator has no Play Games account).
- Idea, not picked (Kevin chose "Merge all" without it, 26 December 2026): a small "Sign in to Play Games" card on the home, once, after the first won fight, only when the player is not signed in.
