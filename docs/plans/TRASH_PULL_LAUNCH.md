# Trash Pull: getting to 7 January 2027

Readiness check of 26 December 2026, by reading only; nothing was changed in Play Console. Launch day is 7 January 2027 at the latest (Kevin,
23 December 2026). Every step in Play Console waits for Kevin's yes. Where things stand on sign-ups: the pre-registration files in the project folder.

## The three facts that decide the date

1. **The first public release goes live by itself.** Google's managed publishing, the switch that holds an approved change until we press
   Publish, can't be used "when publishing an app for the first time" ([Google](https://support.google.com/googleplay/android-developer/answer/9859654)).
   We pick the day we send it, not the day it appears.
2. **Google can take "up to seven days or longer in exceptional cases"** ([Google](https://support.google.com/googleplay/android-developer/answer/9859751)).
   Test versions have been quicker: 1.3.0 was sent on 24 December and live for testers by the evening of the 25th.
3. **Another change sent during a review can put the game at the back of the queue** (the first page above). So the steps go one after the other.

Together: the public release goes to Google by **Wednesday 30 December**. Every day after that comes off the margin.

## What is left, in order

| By | What | Who | Holds up the launch? |
| --- | --- | --- | --- |
| Now | Google approves 1.3.2 for the testers (sent 26 December, 3:41 AM) | Google | Yes |
| The same day | The new age rating form: it must say the game sells something (Remove ads) | Kevin reads and submits; the answers are ready | Yes |
| The same day | On a real phone, from Google Play: Play Games sign-in, Remove ads, the sound | Kevin, about 5 minutes | Yes: nobody has tried them yet |
| 28 December | Store page and sign-ups sent to Google (both saved as drafts) | A PC session | The page does, the sign-ups don't |
| 28 December | Build 1.3.3, `check`, then `testers` | On Kevin's yes | Only with a sign-up reward |
| **30 December** | The public release sent to Google | A click in Play Console, on Kevin's yes | **Yes** |
| The day it is live | The four steps below | A session, on Kevin's yes | No |

**Which version goes public:** 1.3.3 if the testers have it by 29 December and it has been tried on a real phone. If not, 1.3.2 goes, and 1.3.3
follows as the first update. Without a sign-up reward, the date never waits for 1.3.3.

**The sign-up reward** (Kevin asked for one on 26 December, being prepared) changes that. The game itself hands it out, so the version that goes
public must hold that code: 1.3.2 doesn't, so 1.3.3 becomes the launch version and has to be with Google by 30 December. A reward also can't be
changed or deleted once it is made ([Google](https://support.google.com/googleplay/android-developer/answer/9859047)). Make it in Play Console only once the
game's side is merged and works on a phone.

**Sign-ups** close when the game comes out, so they would be open a few days at most. If Google hasn't approved them by 30 December, the public
release goes first: waiting for them costs more than they bring.

## What could move the date

- 1.3.2 isn't approved by 29 December. Nothing else can be sent before.
- Something is refused: the age rating, the store page or a policy question. Each new review can take days, so the form goes first.
- The phone check finds that Remove ads or the sign-in fails. That needs a new version, and a review of it.
- The account's trader status, which Google asks for since November 2026. Play Console says if it is missing; a PC session can look.
- Google's own longer reviews around the holidays. We can't see or shorten them.

## The day it is live (it may be before 7 January)

1. **The Great Pull** starts on 7 January in the game. If the game is out earlier, move its first day to that day and lengthen it so it still ends on
   24 January, in both `site/trash-pull-calendar.json` and `mobile/src/game/events.ts` (a test keeps them equal). Phones read the website's file, so no
   upload is needed. Live on 4 January: `"start": "2027-01-04", "days": 21`. If the game is later than the 7th, the same two numbers move it the other way.
2. **The dashboard:** Trash Pull tab, Launch day. Players from before that day are left out as testers. 7 January is set today.
3. **The store page:** put the Great Pull picture in (`great-pull-en.jpg` and `great-pull-fr.jpg` in `mobile/store/trash-pull/screens/launch/`). It shows no days left, so it
   stays right until the event ends.
4. **Look at the game from Google Play on a phone**, and at the first counts on the dashboard an hour later.

## Later dates to remember

- 25 January: the Great Pull's paragraph and picture come off the store page.
- 15 February 2027: Google starts measuring memory. A game may use up to 2.25 GB on a 4 GB phone, and pictures up to 200 MB in the background
  ([Google](https://support.google.com/googleplay/android-developer/answer/18852573)). Look at Android vitals in the last week of January, once real phones have reported.
  The emulator test prints what the game uses after a fight and once it is in the background, and warns above those limits.
  The rule on optimized code is only for games with more than 50 MB of it.
