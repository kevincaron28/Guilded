# Trash Pull: getting to 7 January 2027

Readiness check of 26 December 2026, by reading only; nothing was changed in Play Console. Launch day is 7 January 2027 at the latest (Kevin,
23 December 2026). Every step in Play Console waits for Kevin's yes. Where things stand on sign-ups: the pre-registration files in the project folder.

## The three facts that decide the date

1. **The first public release can most likely be held until 7 January.** Google's managed publishing holds an approved change until we press
   Publish. Its page says it can't be used "when publishing an app for the first time", and also to publish to a closed test first "if you want to
   use managed publishing for your product launch" ([Google](https://support.google.com/googleplay/android-developer/answer/9859654)). Trash Pull has a
   live closed test. No page says outright that it holds a first public release (read 28 December). If it goes live early, move the Great Pull (below).
2. **Google can take "up to seven days or longer in exceptional cases"** ([Google](https://support.google.com/googleplay/android-developer/answer/9859751)).
   Test versions have been quicker: 1.3.0 was sent on 24 December and live for testers by the evening of the 25th.
3. **Another change sent during a review can put the game at the back of the queue** (the first page above). So the steps go one after the other.

Together: the public release goes to Google by **Wednesday 30 December**. Every day after that comes off the margin.

## What is left, in order

Google approved 1.3.2 for the testers on 26 December, less than a day after it was sent.

| By | What | Who | Holds up the launch? |
| --- | --- | --- | --- |
| 27 December | The new age rating form, which says the game sells something (Remove ads) | Kevin reads the answers and presses Submit | Yes |
| 27 December | The sign-up reward, the Dragonfire set (#2005): his OK on the pictures, then it is made in Play Console | Kevin, then a PC session | Only the sign-ups |
| 27 December | Merge the reward's code (#2005). The rest of 1.3.3 is in, on Kevin's yes of 27 December: smoother fights, the shield, this page | On Kevin's yes | Only with a reward |
| 27 or 28 December | Store page and sign-ups sent to Google (both saved as drafts) | A PC session | The page does, the sign-ups don't |
| 28 December | Build 1.3.3, `check`, then `testers` | On Kevin's yes | Yes |
| 29 December | On a real phone, from Google Play: Play Games sign-in, Remove ads, the reward, a co-op fight, the sound | Kevin, about 10 minutes | Yes: nobody has tried them yet |
| **30 December** | The public release sent to Google | A click in Play Console, on Kevin's yes | **Yes** |
| The day it is live | The steps below | A session, on Kevin's yes | No |

**Which version goes public: 1.3.3.** The game itself hands out the sign-up reward, so the public version must hold that code, and 1.3.2 doesn't. A
reward can't be changed or deleted once it is made ([Google](https://support.google.com/googleplay/android-developer/answer/9859047)): make it only after the
game's side is merged. If 1.3.3 isn't ready by 30 December, 1.3.2 can go public only if no reward was made.

**Nothing more goes into 1.3.3 after 28 December.** Anything later waits for the first update.

**1.3.4 (28 December)** fixes what Kevin found in 1.3.3 and gives each class its own power. It holds the reward too, so either one can go public. Google
opened the sign-ups on 28 December, and Kevin said yes to sending 1.3.4 to the testers. It goes public in 1.3.3's place if it is approved and played on a
real phone by 30 December. If not, 1.3.3 goes public and 1.3.4 is the first update.

**1.3.5 (28 December)** is 1.3.4 with one control fault fixed: the movement stick went away on every PULL ([release text](../../mobile/store/trash-pull/release-1.3.5.md)).
It takes 1.3.4's place in the plan below once Kevin says yes to it, Google approves it for the testers and he has played it.

**The plan of 28 December,** each step on its own yes: 1.3.4 to the testers with managed publishing off; on 30 December turn it on, read that it is on, and
send the public release alone; on 7 January press Publish. The sign-ups can stay open for 90 days, until about 27 March 2027.

**Sign-ups** close when the game comes out, so they would be open a few days at most. If Google hasn't approved them by 30 December, the public
release goes first: waiting for them costs more than they bring.

## Art fixes on top of 1.3.5 (31 December 2026)

Kevin, 31 December: "fix the weak spots right now and lets try to push before release". Google has approved 1.3.5 and holds it ("Changes ready to
publish": version code 33, full rollout, 10 countries). **Until it is published on 7 January, nothing more is sent to Google for Trash Pull,** not even to
the closed testers. Google's help page on managed publishing says Publish is possible once "Changes in review" is empty, a new change can go to the back of
the queue with Publish switched off until the review ends, and a change taken back can still be reviewed. It doesn't say what becomes of an approved
release when a newer one is sent. Reviews can take seven days or longer; ours took 1 to 19 hours for testers and under three days for the public.

The way around it: 1.3.5 was built with the game's own update channel on (Expo project `trash-pull`, channel `game`, runtime version 1.3.5; build run
52334026690). At launch the game asks for an update, waits up to 8 seconds and restarts with it, or uses it at the next launch.

1. One branch holds the update, made from 1.3.5's own commit: `claude/trash-pull-1-3-5-update` (the art of #2097 and the ads fix of #2098, nothing else).
   `version` stays 1.3.5; the reminder's icon and the one-color launcher icon are left out. It is rehearsed on a test phone first, on the channel
   `game-rehearsal`. Merge it with a **merge commit, not a squash**, so that the rehearsed commit itself is on main.
2. Actions > "Trash Pull update without the store" with `store_version` 1.3.5, `store_commit` 8c47691312ff696a99e6eb118adc5e823c66f312 and
   `update_commit` = the rehearsed commit in full: `check` (nothing sent, gives the size).
3. On Kevin's yes: `live`. Until 7 January only the testers have 1.3.5, so it reaches them alone. Kevin looks at the new art on his phone.
4. Something wrong: `back` puts 1.3.5's own code out again.
5. 7 January, on his yes: Publish 1.3.5. New players get the art when they first open the game.
6. Right after that: 1.3.6 (raise `version`, `release-1.3.6.md`, store build, `check`) goes to Google with the native parts, on his yes.

Found in the rehearsal, fixed in 1.3.6 (#2121): a new player of 1.3.5 on slow internet sees a dark page on the very first open while the update comes
down. On a weak test phone that was 10 seconds at 10 Mbit/s and 22 to 28 seconds at 1 Mbit/s; the home page came the moment the download ended. Later opens
take about 4 seconds. An update can't mend this for 1.3.5's own first open, which still runs 1.3.5's code. Kevin can have the update paused (`back`)
before Publish. With the fix the goblin shows at once and the home page is there after about 6 seconds, also on 1.3.5's own code.

Limits: Expo's free plan counts 1,000 people a month for updates; what happens above that isn't written on its pages. After 1.3.6 is out, an update
for 1.3.5 no longer reaches phones that moved on.

## What could move the date

- 1.3.3 grows, or its phone check finds something. It is the version that must go out, and it holds the reward, the shield and new fight code.
- Something is refused: the age rating, the store page or a policy question. Each new review can take days, so the form goes first.
- Remove ads or the sign-in fails on the phone. That needs a new version, and a review of it.
- The account's trader status, which Google asks for since November 2026. Play Console says if it is missing; a PC session can look.
- Google's own longer reviews around the holidays. We can't see or shorten them.

## The day it is live (it may be before 7 January)

1. **The Great Pull** starts on 7 January in the game. If the game is out on another day, move its `start` to that day in both
   `site/trash-pull-calendar.json` and `mobile/src/game/events.ts` (a test keeps them equal) and keep its 18 days, as the store page and the release
   notes say. Phones read the website's file within an hour, so no upload is needed. Left alone, an early player sees "Starts 7 Jan" on the home for
   the last week before it, and nothing breaks.
2. **The dashboard:** Trash Pull tab, Launch day. Players from before that day are left out as testers. 7 January is set today.
3. **The store page:** put the Great Pull picture in (`great-pull-en.jpg` and `great-pull-fr.jpg` in `mobile/store/trash-pull/screens/launch/`). It shows no days left, so it
   stays right until the event ends.
4. **Look at the game from Google Play on a phone**, and at the first counts on the dashboard an hour later.
5. **Turn off test mode in AdMob, right when Publish is pressed** (Settings > Test apps > Trash Pull 1.3.5). While it is on, every phone on 1.3.5 gets test ads
   and nothing is earned. It went on on 31 December, so that testers and Kevin never tap a real ad before the launch.
6. **Kevin's own phone** has to be a test device in AdMob (Settings > Test devices) before step 5: tapping your own real ads can get the whole AdMob account
   closed. The list was empty on 31 December. It takes his phone's advertising ID (Android settings > Google > Ads). Until it is there, he watches no bonus ad.
7. **Link the game in AdMob** (Apps > Trash Pull > Add store, `top.kcaron.trashpull`). Google only links an app that anyone can install, then reviews it, usually
   in 2 to 3 days ([Google](https://support.google.com/admob/answer/10564477)). Until then few real ads come. A bonus button without an ad simply isn't shown.

## Ads: why none had come by 31 December 2026

Seen in AdMob that day: not one ad request from Trash Pull in 7 days. Two causes, both on our side:

1. **The store build asked for Google's test ads.** It is built for the update channel `game`, and only `production` counted as a store build
   (`rewardedUnitFor`). Test ads pay nothing. Fixed in `mobile/src/ads/gameRewards.ts`. It is JavaScript only, so it
   can reach 1.3.5 together with the art update, without a new version on Google Play, on Kevin's yes to that update.
2. **AdMob's European consent message covered the three other apps, not this one.** The game then most likely got no answer from Google's consent check, and asked
   for no ad. Trash Pull was added on 31 December, with https://guildedwow.com/trash-pull-privacy/ as its privacy policy; the message reads "4 apps", published.

Until the launch the game gets test ads only: Google's sample ad now, and its own ad unit in AdMob's test mode once 1 reaches the phones. A bonus button
(from renown level 2) that plays an ad marked as a test is the proof that it works.

## Later dates to remember

- 25 January: the Great Pull's paragraph and picture come off the store page.
- 15 February 2027: Google starts measuring memory. A game may use up to 2.25 GB on a 4 GB phone, and pictures up to 200 MB in the background
  ([Google](https://support.google.com/googleplay/android-developer/answer/18852573)). Look at Android vitals in the last week of January, once real phones have reported.
  Measured on the test phone on 26 December: at most 336 MB in use and 327 MB in the background, far under. The share taken by pictures alone can't be
  read there. The test prints this on every change of the game and warns above the limits.
  The rule on optimized code is only for games with more than 50 MB of it.
