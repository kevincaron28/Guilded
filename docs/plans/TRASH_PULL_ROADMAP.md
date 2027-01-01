# Trash Pull release roadmap (23 December 2026)

The release plan for Trash Pull's phone game, written down on 23 December 2026 from the 22 December roadmap check, and checked against the merged pull requests on main. Older design plans: [TRASH_PULL_CAMPAIGN.md](TRASH_PULL_CAMPAIGN.md), [TRASH_PULL_COOP.md](TRASH_PULL_COOP.md), [TRASH_PULL_ONLINE.md](TRASH_PULL_ONLINE.md), [TRASH_PULL_PLAY_GAMES.md](TRASH_PULL_PLAY_GAMES.md). Store texts: `mobile/store/trash-pull/`.

| Version | Date | What | State |
| --- | --- | --- | --- |
| 1.0.0 | Now | First public release on Google Play (version and release drafts #1792, true production answers #1796) | Replaced by 1.3.5 below: production access is open |
| 1.2.0, the launch | 7 January 2027 at the latest | The Great Pull launch event (18 days), 1.1 and 1.2 below, and everything after them already inside, opening on its own date | Merged (#1914); inside 1.3.5 |
| 1.1 Second Wind | With the launch | Crypt reminder, streak rewards and return calendar (#1793); anonymous play counts (#1795) | Merged 22 December 2026 |
| 1.2 Full Party | With the launch | AI allies fill empty co-op dungeon and raid seats (#1844); weekly crypt (#1845); Endless Horde (#1846) | Merged 22 December 2026 |
| 1.3 One-minute fights (the redesign) | Before the launch, if Kevin says yes | One-minute campaign fights with a crowd from the first second, the PULL, level-up cards in slow motion, the new home and result screens (branch `trash-pull-redesign`), and a balance patch (`TRASH_PULL_BALANCE.md`) | Merged; inside 1.3.5 |
| 1.3.5, the first public version | 7 January 2027 | 1.3 plus the calmer menus, the Dragonfire sign-up reward, class powers and the movement stick fix (#2005, #2017, #2031, #2034, #2049) | Approved by Google (seen 31 December 2026) and held back. Going public is one press on Publish, on Kevin's own yes. Send nothing else to Google before that. New art for the weak spots and the real ads went to the testers over the air on 31 December, without Google (#2097, #2098, #2100) |
| 1.3.6 | After 7 January 2027 | The store's goblin icons and look-alike foes in colours of their own (#2096), the right ghosts in the daily crypt (#2074, merged), and a first open that does not stay dark on very slow internet | #2096 is a draft; the slow first open is being built. Sending it to Google waits for 1.3.5 to be public and for Kevin's yes |
| Horde Weeks, Obsidra's Roost | 25 January 2027 | Second raid and a two-week Endless Horde and weekly crypt event | Built, opens by date |
| Season of Frost | 9 February 2027 | Free season track, codex, four new weapons, Frostfall | Built, opens by date |
| The Hollow Crown, the Frost Crypt | 23 February 2027 | Third raid and a two-week event | Built, opens by date |
| The Sunken Court, Tidebreak | 9 March 2027 | Fourth raid, keyed dungeons, co-op event to 23 March | Built, opens by date; boss art painted (24 December) |
| The Key Cup | 23 March 2027 | Keyed dungeon event to 5 April | Built, opens by date |
| Season of Embers | 6 April 2027 | Second free season to 3 May, with Ember Night from 20 April | Built, opens by date |
| Screen polish, sign-in gifts | With the launch, if Kevin says yes | Every screen gone over in English and French; seven launch gifts and sign-in streak rewards (`mobile/src/game/dailyGifts.ts`, `events.ts` `gifts`) | Built 24 December 2026, waits for Kevin's yes on the amounts |

Dates live in `mobile/src/game/events.ts`, `mobile/src/game/unlocks.ts` and `site/trash-pull-calendar.json`; the website file can move a date
without a Play upload. Release text: `mobile/store/trash-pull/release-1.3.2.md`, and [release-1.3.3.md](../../mobile/store/trash-pull/release-1.3.3.md) for the next version (out to the testers since 27 December 2026), then [release-1.3.4.md](../../mobile/store/trash-pull/release-1.3.4.md): AI allies who spread out, the Fights page redone and class cards in a party (prepared 28 December; merging, building and sending each wait for Kevin's yes).

Waiting for Kevin's pick (docs/AI_HANDOFF.md "Researched"): Trash Pull cosmetics (monetization leftovers) and the next friends phase (Play Games friends).

Trash Pull stays out of Guilded's Discord posts until it is released.

**What is left before the launch, in order, and what could move the date: [TRASH_PULL_LAUNCH.md](TRASH_PULL_LAUNCH.md)** (checked 26 December 2026).

## Purchases and rewards (plan of 25 December 2026)

The rule: sell looks and thanks, never strength. Embers, gold and gear are never for sale, nothing paid is random, and no ad or offer pops up by itself.

1. **The price beside the bonuses** (Kevin, 26 December 2026: "Build both"): one line under "Double the gold" and the "Ember cache", CA$3.99 once (`mobile/src/ads/RewardOffers.tsx`). Before the launch if a build fits, else with the 2 February update. Owed: a test purchase on a real phone, and the `remove_ads` product active for Trash Pull in Play Console.
2. **Supporter pack** (the same "Build both"): looks only, CA$4.99 once, for the 2 February update. A title, a nameplate frame that breathes violet and gold, and a violet starburst for the PULL (the usual blast is already gold). Product `supporter_pack` (`mobile/src/ads/supporterPack.ts`), offered in Settings and on the season page, never on an event's page. It shows nothing until that product is active in Play Console, which waits for Kevin's yes, as does the store text's line on purchases (draft in `mobile/store/trash-pull/listing.md`).
3. **Style shop**, free: frames, titles and looks for embers, so embers keep a use once the Hall is full. After the launch, not picked yet.
4. **Painted hero looks**, about CA$1.99 each: the art first, then showing looks in co-op. March at the earliest, not picked yet.
5. **Sign-up reward** (Kevin, 26 December 2026: "Vanguard looks set"; 27 December: the Dragonfire look and name), free: a title, a painted dragon nameplate and dragon armor for all nine heroes for players who sign up on Google Play before the launch. Built in `mobile/src/ads/signupReward.ts` for 1.3.3; the names, the Play Console steps and the phone test are in `mobile/store/trash-pull/signup-reward.md`. Owed: the merge, the product and the reward in Play Console, a promo code test on a real phone, each on Kevin's yes.
5. **A paid row of looks on the season track**, about CA$4.99 a season: not before 6 April, and only with enough players. Not picked yet.
6. **The shop** (Kevin, 27 December 2026: "start researching and creating cosmetics and shop items"): the shop page, three painted outfits, wings, a raccoon companion, a boss finisher and three pieces for embers. Takes over points 3 and 4. Plan, prices and what is left: [TRASH_PULL_SHOP.md](TRASH_PULL_SHOP.md). Branch `claude/trash-pull-shop`, opening with the first update after January 7; the sale waits for Kevin's yes.
7. **A second currency and a much bigger collection** (Kevin, 27 December 2026: "alot more items for sell and have a second currencly that is also obtainable from dailies"): Shinies, bought or earned, for looks only; all 64 pieces are built and hidden on the branch `claude/trash-pull-shop`, and the prices are settled (27 December 2026). The weakest 26 were redrawn on 28 December. **It opens with purchases on hold in 1.4.0, the first update after the January 7 launch** (Kevin, 28 December: "Plan it for then"): built on the branch, with the days in the plan; the merge, the testers and the public release are each his yes. The Google Play products and the sale each wait for his yes. Embers, gold and gear stay out of the store. Plan and progress: [TRASH_PULL_SHOP.md](TRASH_PULL_SHOP.md).

## Weekly crypt race (built as drafts on 1 January 2027, off until Kevin's yes)

Kevin, 26 December 2026: "Plan it for Feb 2". The rules, the order to open it and the words for the privacy page: [TRASH_PULL_RACE.md](TRASH_PULL_RACE.md).
Why this one: the crypt is the same fight for everyone and reads no gear, and better play wins it. The measurements are in his document "Can Trash Pull be a competitive game?" (26 December 2026).

- [x] One crypt a week from Monday, one class for everyone, ten tries with the best three added up, every player can enter, one world board with friends marked, the prize is a title (#2152 the bot, #2154 the game).
- [x] The bot replays each run with the weekly numbers and keeps its own score. A run counts only for the player who played it, and its length has to fit the real time since it started. The daily crypt gets the same two checks (#2149).
- [x] A player's name can be reported, from the race board and from "Played with". The second player to report it has it taken off (`src/services/trash-pull-hub.ts`).
- [ ] The privacy page and Play Console's Data safety form say that names and scores are on a public board: before it opens, on Kevin's yes.
- [ ] A look on a real phone: the race page, a try, a lost connection in the middle of one.
- [ ] `TRASH_PULL_RACE=on` on the bot, before Monday 8 February, the first race.

A program that plays by itself can't be fully stopped, which is why prizes are looks only.

**With the War Banner pack (#2102):** both fit in the 2 February update. That draft is behind the shop branch and has to be brought up to date first. If the race is late, the pack goes out without it.

**Decide after two races:** how many players came back for the second week. If enough did, a season ladder that adds the weeks together comes next. Group races need fixed heroes and a server that checks party runs. Live player fights are not planned.

- [x] Fixed 31 December 2026, in the app after the first public version: ghosts in the daily crypt (`mobile/src/play/ghosts.ts`) replayed one-minute runs with the old six-minute rules, so their Health and path were wrong. They now play in the crypt their run was made in. Scores were never affected.

## Powers that belong to one class (asked 27 December 2026)

Kevin, after his test: "the power ups all seem similar and everything happens wuickly, should we have powerups specefic to each class, so not every class seems the same?"
Measured: two classes are offered 79% the same cards. Design, numbers, what other games do and a measured prototype: [TRASH_PULL_CLASS_POWERS.md](TRASH_PULL_CLASS_POWERS.md).

- [x] One signature power and one PULL ending for each class, a class card in every hand, 3.5 s to read ("Build them", then "make the new classes for 1.3.4", 28 December 2026). Built; merging and the release are their own yes.
- [x] The fault with held class cards in dungeons: fixed.
- [ ] The second wave: about twenty more class cards, after the first has been played (his yes).

## Kevin's yes to five drafts (1 January 2027)

Asked whether "the five Trash Pull parts merge after January 7", Kevin answered "Yes, all of that" on 1 January 2027 at 12:20 PM (Toronto).

- **Covers:** merging #2149, #2152, #2154, #2155 and #2158, after 1.3.5 is public. Nothing merges before that.
- **Does not cover, each needs its own yes:** merging the shop (#2146), 1.3.6 (#2096, #2121) or the War Banner (#2102), the bot update that carries these changes, sending any version to Google, the privacy page and Data safety form, and opening the race (`TRASH_PULL_RACE=on`).
- **Order:** #2149 first, on its own. Then the shop (#2146), on its own yes, because the rest is built on it. Then #2152, #2154, #2155, #2158, one after the other: each is built on the one before.
- **Before each merge:** bring the branch up to date with its base, point it at main once its base is merged, and wait for every check to pass.

## What is left in the five older plans (sorted 1 January 2027)

Read against main: the roadmap, the online plan, the polish review, "Can Trash Pull be a competitive game?" and the standalone plan. Nearly all of them is in 1.3.5.

- [x] **Hardcore heroes**: a second set who live once, opening with the Season of Embers on 6 April ([TRASH_PULL_HARDCORE.md](TRASH_PULL_HARDCORE.md), draft #2155). Owed: a look on a phone.
- [x] **Co-op answers the thumb sooner**: the bot sends 30 times a second instead of 15 ([TRASH_PULL_SMOOTH.md](TRASH_PULL_SMOOTH.md), draft #2149).
- [ ] **About twenty more class cards**: after real players have played the first ones. Each needs the balance run for nine classes and an icon.
- [ ] **Race against a recorded run of a friend**: about a week of work with its bot side. Decide after two weekly races.
- [ ] **A season ladder**: after two weekly races, if players come back.
- [ ] **Deleting an account without the app**: in the app it works, and the privacy page offers it on request by contact, but guildedwow.com's "Delete my data" page does not name Trash Pull yet.
- [ ] Small, not picked: a five-minute wait after leaving a co-op fight, and ready-made lines to tap in co-op.
- Live fights between players are not planned. A guild raid boss fought over several days and an iPhone version are not decided.

## Google Play Games: Sidekick and sign-in (asked 26 December 2026)

Kevin: "we should add this and use play games to login by default?" Details in [TRASH_PULL_PLAY_GAMES.md](TRASH_PULL_PLAY_GAMES.md).

- [x] Sidekick prepared: Google's button starts on the right edge, clear of the game's own buttons, and stays away for a new player's first 15 minutes (branch `trash-pull-sidekick`).
- [x] The automatic sign-in starts with the app itself, as Google asks (same branch).
- [ ] Turn Sidekick on in Play Console with the next version, after 1.3.2 is approved. Waits for Kevin's yes.
- [x] Confirm the Play Games sign-in on a real phone, from a Google Play install. Kevin's phone, 28 December 2026: sign-in and achievements work.
- Idea, not picked (Kevin chose "Merge all" without it, 26 December 2026): a small sign-in card after the first won fight for players who are not signed in.

## Art still to paint (updated 24 December 2026)

The Sunken Court bosses and their faces, the Sunken Court banner, the Hoarfrost Warden and his face, the Frost Crypt's floor, wall, pillar and grave, both season tiles, the codex tile, the seven event pictures and the three new weapons in the fight were painted and wired in on 24 December 2026 (#1930). What is left from that list:

| What it should show | File | Size and kind | Today it borrows | Wired in already? |
| --- | --- | --- | --- | --- |
| Painted hero looks: each class wearing each look (Frostbite, Aurora, Snowblind, Golden, Embercoat, Cinder, Magma, Phoenix) | `mobile/assets/play/painted/hero-<class>-look-<look id>.png` (9 classes x 8 looks) | 256 x 256 PNG, clear background, the same pose as `hero-<class>.png` | a colour wash over the plain hero | No: looks are colour washes in `mobile/src/game/cosmetics.ts` and `mobile/src/play/looks.ts`; using pictures needs a code change |

Original art only, in the game's own hand-painted style, with no text in the picture; a clear background means real transparency, with no white or checkerboard patches. The chests, shrines, circles, raid arenas, icons and banners were painted the same day (#1952).

## Screen polish, left over from 24 December 2026

- [x] White patches inside painted monsters and heroes: cleared on 26 December 2026 by `mobile/scripts/clean-paper-pockets.py` (the ten on the list and 25 more with the same fault), the warrior's blown-out blades and the paladin's grey swing by hand; then `mobile/scripts/gen-play-art.mjs`, `gen-home-art.py` and the boss pictures of the events. New painted monsters: run the script on them first. Snow, ice and crystal monsters are white on purpose.
- ~~The gift box, streak flame and title scroll are emoji~~ Done 24 December 2026: painted icons (`mobile/src/play/Glyph.tsx`).
- The 1.3 "What's new" card should name the sign-in gifts if they ship after 1.2.0.

## How menus move (Kevin, 27 December 2026: "the zoom in and out type shake is very intense")

Every page and every word over a fight, the shop included, takes its motion from `mobile/src/game/motion.ts`:

| Moment | Motion |
| --- | --- |
| Something comes in | `appear()`: a 0.2 s fade. Rows and cards: `rise(delay)`, the fade with a rise of 8 points |
| A hero or boss stands on a scene | `useBreath()`: floats 3 points, 2.2 s each way, same size |
| A button stands | Still |
| A button is pressed | `PRESS`: 98% of its size |
| A word over a fight (the count, GO!, a chest, a new power) | `pop()`: one 0.17 s pop from 75% of its size, with a fade. "Calm them a bit" (Kevin) |
| Never | A zoom, a spring, a bounce, a loop that changes a size |

The shake was a library change: the springs in the code were written for reanimated 3, and version 4's are far stronger, so things grew to 1.7 times
their size and swung for two seconds. The test phones have animations off, so no check saw it; `calmMenus.test.ts` now refuses it.

## Launch numbers

Kevin, 25 December 2026: "Start all five" (new players and how many come back, on his dashboard). The counts of #1795 already
answer it, because each phone reports its own first day, "back the day after" and "back a week after"; 1.3.2 needs no change.

- [x] The bot sends the daily totals to the private dashboard once an hour (`src/services/trash-pull-dashboard.ts`). Connected and live since 26 December 2026, 4:36 AM; the numbers fill in from the launch.
- [x] The Android test phone stays off the live game (`.github/workflows/android-emulator-smoke.yml`), merged 26 December 2026 (#1963). A branch made before it still reaches the live game when its tests run: merge main into it first.
- [x] The launch day on the dashboard is 7 January 2027, the same as the Great Pull's first day. Google decides the real day, so the dashboard gets a field to change it (owner-dashboard, 26 December 2026).
- [ ] Empty accounts from past test runs: nothing is deleted without Kevin's yes. They don't touch these numbers, which never read the accounts.
- [x] **Where players lose**: merged and on the live bot and dashboard, 26 December 2026; it fills from the first game version after 1.3.2. One count per zone for normal fights won and lost (`camp_win_z1` to `camp_loss_z8`), and `camp_first_win` counts only a phone's very first win.

## Running smoothly

Kevin, 26 December 2026: "The game needs to run very smoothly". What was found and built (branch `claude/trash-pull-smooth`), the numbers and how
to take them again: [TRASH_PULL_SMOOTH.md](TRASH_PULL_SMOOTH.md).

- [x] The freeze at the start of a fight: pictures and sounds are loaded once, before the first fight, and kept.
- [x] Less work for each picture of a big fight, and the darkness of the dungeons costs the phone's graphics far less.
- [x] Online: the phone keeps more steps in hand when its line is uneven, and fewer again when it settles.
- [ ] **On real phones**: play a fight on Kevin's phone with the frame meter on (in the pause menu), then an older one. Emulator numbers are not a phone's.
- [ ] The bot's co-op timer at 33 ms instead of 66: the hero answers the thumb a little sooner online. A small bot change with its own redeploy; after the launch.

## The redesign: what is left for after the launch

Kevin, 24 December 2026: "Build 1, 2 and 3" (the fight; the PULL and the cards; the home and result screens). Piece 4 (the other pages) came forward on 25 December 2026, but for six.
After playing it, "Build all six" (24 December 2026): twice the horde, a PULL from the first second, shorter cards, the boss's moment,
more danger (the ring) and loot that bursts out. The first three below are what was left for after the launch:

- ~~**The last six pages in the home's look**~~ Built 26 December 2026 (branch `trash-pull-polish-last-pages`; Kevin, 25 December: "Add both, redo the 8"): the world board (the day's best three stand on a podium), the settings, the guild sign-in, the season, the codex, Frostfall and Frost Crypt, and with them the Fights page and the "Now open" and news cards on the home. Their pictures come from `mobile/scripts/gen-event-art.py`. The Remove ads line and the supporter pack in the settings keep their own look.
- ~~**A clip-worthy win screen**~~ Built 26 December 2026 (branch `trash-pull-polish-fight-feel`): the hero large in its strike pose over the zone it won in, with light, coins, stars and the loot in one line. A painted victory pose per class (Kevin's ChatGPT) would only replace a file in `mobile/assets/game/win`.
- ~~**Heavier hits**~~ Built 26 December 2026 (same branch): each hero's own weapon has its own swing, sound and push (`mobile/src/play/heft.ts`). Drawing and sound only; the rules are unchanged.
- ~~**A simpler top bar**~~ Built 26 December 2026 (same branch): two lines in a one-minute fight, Health over experience with the clock, then the fuse, or the boss while one is up.
- **Sound and vibration**: judged on a real phone with the sound on (the PULL, the ring, the boss's landing and the loot), then tuned.
- ~~**Co-op with the live cards**~~ Built 26 December 2026 (#1982). With AI allies the fight slows while the cards are up (`mobile/src/coop/cardPace.ts`), as in a solo fight.
- **Co-op cards behind a shield** Built 26 December 2026 (branch `claude/trash-pull-smooth`; Kevin: "when more players it will not feel okay with the slow down", then "yes i like the fixes"). In a party of real players nothing slows down any more: each hero chooses inside a bubble (`CARD_SHIELD` in the engine). Three rules keep it from being used as armour: it lasts two seconds and then the middle card is taken, it holds 15% of the hero's Health, and a new one needs three seconds. Only when every phone in the party has the new version; before that, full speed with the new cards. The slowdown never reached a player: it was not in 1.3.2.
- **The daily crypt** keeps its pause and its one-minute rules on purpose: a run is played again on the server and must give the same score everywhere.

Pictures for it (each replaces a file or adds one; until then the game uses pictures made from the art it already has, `mobile/scripts/gen-home-art.py`):

| Picture | File | Size |
| --- | --- | --- |
| The home's scene, one a zone (8): dusk behind, the zone's horde in the middle, a clear floor for the hero | `mobile/assets/game/home/home-<zone>.webp` | 1080x2340 |
| Hero standing, full body, clear background (9) | `mobile/assets/game/hub/hero-<class>.webp` | 1024x1024 (today 256x256, soft on a large phone) |
| Hero cheering, full body, clear background (9) | `mobile/assets/game/home/win-<class>.webp` | 1024x1024 |
| The road, three pieces that join (3) | `mobile/assets/game/home/road-1..3.webp` | 1080x2340 |
| Bar icons: Heroes, Road, Fights, Hall, Friends (5) | `mobile/assets/game/home/nav-<name>.webp` | 192x192 |
| The PULL button's mark: a hook and chain (1) | `mobile/assets/play/ui/pull.webp` | 384x384 |

## Store pictures

- [x] The Great Pull without its days left, in English and French (26 December 2026): `mobile/store/trash-pull/screens/launch/great-pull-en.jpg` and `-fr.jpg`.
- [x] The fight pictures with 1.3.3's top bar and shield: taken 27 December 2026 in both languages, ten to choose from, for the sign-ups page. The branch `trash-pull-store-shots-2` (never merge it) takes them all again, offline, in about 30 minutes: merge the finished code into it and push.

## Uploads to Google Play without picking a file

Kevin, 25 December 2026: "Automate next uploads". How it works and the setup: [TRASH_PULL_PLAY_UPLOAD.md](TRASH_PULL_PLAY_UPLOAD.md).

- [x] The workflow "Trash Pull to Google Play", its script and tests against a stand-in for Google.
- [x] Merged 25 December 2026 (#1962), on Kevin's "Merge and set it up".
- [x] The one-time Google setup, done by a PC session the same night. Google's new permission worked at once.
- [x] First run in `check` mode, 26 December 2026: Google accepted 1.3.2 (29), 194 MB in about 75 seconds.
- [x] First real send, 26 December 2026: 1.3.2 (29) to Alpha, on Kevin's "Send 1.3.2 to testers". In Google's review that day.
- Later, only if Kevin asks: the same for the Guilded app (this repository), GoldCandle (Trading-Wow) and Cardstead (pokeflip-studio). Each needs its own workflow and its own line in Google's trust rule, and the upload account invited to that app.
- Not planned: automatic production releases. Promoting a tested version to everyone needs no file, only a click in Play Console after Kevin's yes.
