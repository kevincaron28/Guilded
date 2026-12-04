# Audit, 3 December 2026: phone app (Guild Sync Companion)

Track 6 of [AUDIT_2026-12-03_PLAN.md](AUDIT_2026-12-03_PLAN.md). Read only: no commits, builds, submissions or messages.

**What was checked:** the code on branch `claude/expo-58-1-1` (89a8e661), `origin/main` (c0f8a28c) for the website files,
the public Play pages and public websites on 3 December. **Not checked:** the app on a phone or emulator, real push
delivery, a real ad impression, Play Console and AdMob (signed-in pages), and the test suite was not run.

## 1. What exists today

**Release state**
- Version 0.8.0, `top.kcaron.guilded`, Expo SDK 58, React Native 0.88, target API 36 (`mobile/app.json`, `mobile/package.json`).
- **Public on Google Play** ([listing](https://play.google.com/store/apps/details?id=top.kcaron.guilded)): name "Guild Sync
  Companion", developer KCaron, 10+ downloads, no rating shown, Everyone, "Contains ads", updated 2 December 2026,
  8 screenshots, English and French. The website points at it (`origin/main:site/releases.json`, stage `production`).
- No iOS release. The project can build it, but ads are Android only (`mobile/src/ads/native.ts`).

**Features**
| Tab | What it does | Files |
|---|---|---|
| Guild | roster and soft reserves, activity feed, crafting, guild map, raids with I'm in / Maybe / Can't come, EP/GP | `mobile/src/guild/` |
| Stats | weekly summary; public dungeon, duel and raid boards; links to the website for PvP and duel stats | `mobile/src/stats/`, `PublicBoards.tsx` |
| Me | characters (main, unlink, character page), promotion status, badge album, wishlist, help, privacy, feedback, rate, share, delete my data | `mobile/src/me/` |
| Alerts | on-phone reminders (24 h, 2 h, 1 h); push for raid reminders, changes, cancellations, help calls, raid spots | `mobile/src/alerts/`, `notify.ts`, `src/services/mobile-alerts.ts` |
| News | Wowhead headlines (https wowhead.com links only) and a Blizzard link | `news.ts`, `NewsScreen.tsx` |

Also: Discord sign-in or pairing code, a sample guild, offline copies, a manual error report. Clash is excluded from the build.

**Ads:** one AdMob anchored banner on Stats, News and an open Guild tab, from the second launch; UMP consent first,
non-personalized unless accepted, content rating T, a website off switch (`releases.json mobile.ads.android`), test unit
outside the production channel (`mobile/src/ads/`). `app-ads.txt` is served correctly on guildedwow.com and kcaron.top.

**Strengths worth keeping:** bounded network calls and offline copies; the credential in SecureStore with write-ahead
renewal; push checks guild membership and channel visibility again at send time; careful sign-out and deletion; an
over-the-air update cannot call the ads library on an older binary; CI type-checks and exports the Android bundle
(`.github/workflows/quality.yml`), and there are 17 unit test files under `mobile/src`.

## 2. Weaknesses, ranked by harm and effort

| # | Weakness | Evidence | Harm | Effort |
|---|---|---|---|---|
| 1 | **A newly posted raid notifies nobody.** Push covers reminder, changed and cancelled only. With push off, on-phone reminders exist only for raids the app saw the last time it was open. | `src/services/mobile-alerts.ts:30-42`; `mobile/src/useGuild.ts:164-172` | High from 9 Dec | S-M, bot only |
| 2 | **One failed poll kills Discord sign-in.** The phone is in the browser while it polls; any network error or timeout drops the pending code and the member starts over. Only expiry or a definite refusal should end it. | `mobile/src/guild/SignIn.tsx:41-62` (catch calls `setPending(null)`) | High (first impression); not reproduced on a device | S, JS only |
| 3 | **French speakers start in English.** Language is "en" unless a French choice was saved; the phone's language is never read. The walkthrough has a toggle, easy to miss. | `mobile/src/storage.ts:158-160` | Medium-high for a Québec guild | S, JS only |
| 4 | **The banner touches the tab bar.** Google's guidance asks for space between a banner and navigation to avoid accidental clicks; a violation can limit the AdMob account, which all three of the owner's apps share. | `mobile/App.tsx:147-148`; `mobile/src/ads/AdBanner.tsx:74`; [AdMob: discouraged banner placements](https://support.google.com/admob/answer/6275345) | Medium-high (account risk) | S, JS only |
| 5 | **Help calls use the quiet raid channel.** One Android channel at DEFAULT importance carries raid reminders, raid spots and calls for help. A help call is useless after 15 minutes, and a member cannot make it louder or mute it separately in Android. | `mobile/src/notify.ts:14,28,76`; `src/services/mobile-alerts.ts:237-238` | Medium | S-M, app and bot (old apps must keep the `raids` channel) |
| 6 | **No tested production hotfix path for launch night.** The OTA workflow publishes to `preview` only; the last note on this (24 Nov) says no production OTA was ever published. Store uploads are manual (no submit profile). | `.github/workflows/mobile-update.yml`; `mobile/package.json:20`; `mobile/eas.json` | Medium (matters only if 0.8.0 breaks) | S to rehearse |
| 7 | **App links do not verify.** `/.well-known/assetlinks.json` is 404 on guildedwow.com and guilded.kcaron.top, so `https://…/app/…` links open the browser. Play Console already warned (20 Nov). I found no bot or site code that sends such links today. | live check 3 Dec; `scripts/mobile-associations.mjs`; `mobile/app.json` intentFilters | Low-medium | S, owner gives the Play signing SHA-256 |
| 8 | **The search rewrite of the listing is not live.** Live title is "Guild Sync Companion" and the short description is the old one; the planned "for WoW" title and new short description were never applied. Competitors put "WoW Forever" in the title. | live listing; `mobile/store/play-listing.md:55-60` | Medium for discovery | S, owner (trademark risk noted in that file) |
| 9 | **A personal Gmail address is public** under "About the developer" on the listing (support email is correctly `support@guildedwow.com`). | live listing | Low-medium privacy | S, owner, Play Console |
| 10 | **A tapped notification ignores which raid and which guild.** It opens the Raids part only. | `mobile/App.tsx:90-96`; `mobile/src/routes.ts` | Low | S |
| 11 | **Reminders are off by default and hidden in Alerts.** Nothing offers them after a first "I'm in". | `mobile/src/useGuild.ts:57`; `alerts/AlertsList.tsx` | Medium for the app's main value | S, JS only (permission stays a member choice) |
| 12 | Raid board in the app: guild rows are not tappable, no "x of y bosses", boss names English in French. No Race to 60 or PvP board. | `mobile/src/stats/RaidsBoard.tsx`; `publicApi.ts:67` | Low | M |
| 13 | Records are stale: ROADMAP still describes a closed test; `play-listing.md` and `play-closed-test.md` mix "Ads: No" and "Yes". | `ROADMAP.md`, `mobile/store/` | Low | S |

**For 9 December:** after raids open, the app says "No raid kill has been recorded yet" until the owner approves each boss
with `/guilded-raidkills approve` (owner process from #1332). That is correct behaviour, but members will see it.

**Ads versus value (information, not a reopening of the decision):** at 10+ downloads the banner earns close to nothing,
while the listing now says the app may share location and activity data. Revisit with real AdMob numbers in January.
Still to do after going public: link the app to its Play listing in AdMob (not verified here).

## 2b. As a live product: what a member hits (owner's extra focus)

Effort: S = under a day, M = a few days, L = a week or more. "#n" refers to the table above. All from code reading; none reproduced on a phone.

### Weaknesses a real member would hit, worst first

| Rank | What the member sees | Why it matters | Effort |
|---|---|---|---|
| 1 | A new raid is posted and the phone stays silent (#1) | They miss the sign-up | S-M |
| 2 | Discord sign-in drops while they are in the browser (#2) | They give up at first launch | S |
| 3 | A French phone shows English (#3) | Feels not made for them | S |
| 4 | Pulling down on Activity or Map spins but does not refresh them: it only reloads the hub, wishlist and standings (`guild/GuildTab.tsx:46`, `guild/MapScreen.tsx:55-68`, `guild/FeedScreen.tsx:26`) | Old data looks current | S |
| 5 | A help call is tapped while the Map is already open: the map does not reload | The call they came for is missing | S |
| 6 | Only the next raid lists who is signed up; later raids show buttons only (`guild/GuildParts.tsx:90-111`) | They cannot see whether their role is needed | S-M |
| 7 | Reminders must be found and switched on in Alerts (#11) | No reminder, so they think it is broken | S |
| 8 | A help call sounds like any quiet notice (#5) | Seen too late | S-M |
| 9 | Tapping a notification does not open that raid (#10) | Extra searching | S |
| 10 | A member of two guild servers has one sign-in at a time (`mobile/src/storage.ts`, one session) | Alt guilds need sign-out and sign-in | M |

### Recommended updates to existing screens

| Screen | Update | Why | Effort |
|---|---|---|---|
| Sign-in | keep polling through errors; reopen the page button stays | fewer failed first runs | S |
| Walkthrough | start in the phone's language | main audience is French | S |
| Guild > Raids | roster and role counts on every raid; show my status first; "add to calendar" | answers "do they need me?" | M |
| Guild > Activity, Map, Crafting | real pull-to-refresh; reload Map when a help push arrives | trust in the data | S |
| Guild > Map | age of each position and call made prominent; "I'm coming" on a call | turns a map into action | M |
| Guild > Crafting | push when my request is accepted or done | no need to keep checking | M |
| Me > Character | gear and item level if the addon data allows it (not checked) | the main reason people open character apps | M-L |
| Stats | tappable guild rows on the raid board, x/y bosses, French boss names | raid launch interest | M |
| Alerts | one-tap "turn on reminders and push"; a test notification button | members can tell it works | S |
| All | banner spaced from the tabs (#4) | no accidental taps | S |

### New features worth building

| Feature | Why | Effort |
|---|---|---|
| "New raid" push and a nudge to non-responders | beats scrolling Discord | S-M |
| Home "today" card: next raid, my answer, help calls, my requests | one glance instead of five tabs | M |
| Soft reserves and wishlist reminder the day before a raid | fewer forgotten reserves | M |
| Raid recap after the night: bosses killed, my loot, EP/GP change | reason to open it the next morning | M |
| Resets, lockouts and raid unlock countdown, no sign-in needed | daily use; competitors have it | M |
| Character search and compare (public data only) | Raider.IO's core habit | M |
| Favourite characters and guilds with rank-change alerts | brings people back | M |
| Next-raid home-screen widget | visible without opening | L |
| Officer view: missing sign-ups, create raid, attendance | leaders recruit the other users | L |
| Guild chat on the phone | the old WoW Companion's draw; **not recommended**: addons cannot send guild chat without a click, so it would be read-only at best | L |

### Against the WoW Companion and Raider.IO apps

Both comparisons rest on thin sources. Blizzard stopped supporting the WoW Companion in July 2024
([Blizzard](https://worldofwarcraft.com/en-gb/news/24061010), from a search summary), so members cannot install it today.
No current official Raider.IO Android listing was found; its old feature list comes from a third-party mirror dated 2020
(seen in search results; the pages themselves could not be read).

| They offered | We have it? | Worth building? |
|---|---|---|
| WoW Companion: talk with guild members on the go ([PC Gamer N](https://www.pcgamesn.com/world-of-warcraft/wow-companion-app-retired)) | No (activity feed and help calls only) | No, see above |
| WoW Companion: missions, world quests, auction tracking (retail content) | No | No: not Forever guild content; auctions belong to Goblin Ledger |
| Raider.IO: search any character, favourites | Only my own characters and public top lists | Yes, M |
| Raider.IO: gear and talents per character | No | Gear if the data exists; talents later |
| Raider.IO: run history and score | Yes for my characters (ranks, recent runs, duels) | Extend to other characters with search |
| Raider.IO: ad-free with Premium | No paid tier (owner: off) | Not now |

## 3. Competitors

| Competitor | What it is (public page) | Better than us | We are better |
|---|---|---|---|
| [Guilds of WoW](https://play.google.com/store/apps/details?id=com.guildsofwow.twa) (1K+, Teen) | guild management, recruitment and raid planning for Retail, Classic and Forever | create events on the phone, attendance, team composition, recruitment and chat, notifications for posts and events, Battle.net roster sync, Warcraft Logs, boss-by-boss wishlist | data comes from the game itself (EP/GP, crafting, guild map, help calls), French, same signup rules as the Discord post, no account beyond Discord |
| [Companion for WoW Forever, Foundy Works](https://play.google.com/store/apps/details?id=works.foundy.companionforwowforever) (100+) | personal weekly planner | reset and lockout timers with alarms, raid countdown, checklists, maps; **no ads, no tracking** | anything shared by a guild |
| [Companion for WoW Forever, Galaxy](https://play.google.com/store/apps/details?id=com.phoenix.forevercompanion) (1K+, ads and purchases) | live character link and advice | gear, talents and quest guidance, player lookup | guild features, no purchases |
| [WOW Forever Companion, Metaforge](https://play.google.com/store/apps/details?id=app.metaforge.wowforever) (5K+, ads) | database, talent calculator, map | reference content people open daily | guild features |
| [Raider.IO](https://raiderio.com/app) | rankings; its current page describes a desktop app. The old Android package returns 404 on Play. [Premium](https://raiderio.com/premium) from US$5/month removes ads on site and app | character lookup, recruitment, brand | a live Forever phone app with guild data |
| [Blizzard WoW Companion](https://vaultalts.com/is-there-a-wow-app) | retired in 2024 (third-party summary); Battle.net app covers chat only | official chat in Battle.net | we fill the gap it left for guild tools |
| [Sesh](https://sesh.fyi/), [Apollo](https://apollo.fyi/) | Discord event bots, no phone app on their pages | recurring events, calendar sync; Discord already notifies phones | raid roles, loot standings and game data in one place; reminders without Discord noise |
| [Guild Manager](https://guildmanager.app/games/wow-forever) | free Forever guild manager with desktop app and addon; no phone app on its page | attendance, loot, soft reserve import | a phone app |

Raid-Helper's pages could not be read (script-only shell), and guildsofwow.com refused the fetch, so that row comes from
its Play page. No Apple App Store check.

**What this says:** nobody found combines a guild's own game data with a phone app, but the Discord app is the real
competitor for notifications. The app must beat Discord on "tell me only what concerns me" (findings 1, 5, 11).
Discovery competes with solo-player apps; a few personal features (resets, lockouts, raid countdown) would give a reason
to open it daily without a guild.

## 4. Improvements proposed

**Small (before 9 December if wanted; JS-only ones can ship by over-the-air update to 0.8.0, after rehearsing it)**
1. Keep sign-in polling through network errors until the code expires. Why: stops first-run failures.
2. Default to French when the phone is French. Why: the main audience.
3. Add space between the banner and the tab bar. Why: protects the AdMob account.
4. Offer reminders right after the first "I'm in". Why: more members get the app's main value.
5. Rehearse one production over-the-air update and write the steps down. Why: a fix path for launch night.
6. Owner: Play signing SHA-256 for app links; apply the listing rewrite; change the public developer email; link AdMob
   to the live listing. Why: four short console steps that fix findings 7 to 9.

**Medium (December)**
1. Push "new raid, sign-ups open", and one nudge to those who have not answered before the deadline (bot only, no app
   update needed for delivery). Why: the biggest gap against Discord.
2. A separate, louder channel for help calls. Why: they expire in minutes.
3. Open the exact raid (and guild) from a notification. Why: fewer taps.
4. Raid night view: my role, bench or waitlist state, my soft reserves, add to the phone's calendar. Why: one screen for
   the evening.
5. Race to 60 and raid progress detail (guild page, x/y bosses, French boss names). Why: Season 2 interest.

**Large (Q1 2027)**
1. Officer tools: create and edit a raid, see missing sign-ups, take attendance. Why: leaders are who bring a guild onto
   the app; Guilds of WoW has it.
2. A personal "my week" (resets, lockouts, raid unlocks) usable without a guild. Why: daily reason to open it and a way
   to be found on Play.
3. Android home-screen widget for the next raid. Why: visible without opening the app.
4. iOS release (needs an Apple developer account, about US$99 a year; owner decision). Why: iPhone members have nothing.
