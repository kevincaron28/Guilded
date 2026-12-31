# Community hall of fame

Recognition on top of the public Discord community seasons (the 🏆 podium's
points). Code: `src/services/community-honors.ts`.

## What members see

- **Weekly MVP.** When a week ends, the `⭐ MVP of the week` role moves to the
  member who earned the most community points that week (ties share it; a
  silent week frees it). Spending lottery points never lowers the score.
- **Rookie of the week.** The member with the most points that week whose
  first community point ever came within the last 28 days. The MVP is never
  also the rookie. Mentioned in the post; no role.
- **Monthly podium.** When a monthly season ends, its top 3 get
  `🥇 Champion`, `🥈 Runner-up` and `🥉 Third of the month` until the next
  month ends. Ties share a place, as on the leaderboard.
- **The `🏅・hall-of-fame` channel** (`🏅・palmares` in French) in the Community
  category, read-only for members: the weekly post (MVP with "2nd time!" for
  repeat winners, the week's top 3, the rookie, and a recap of the guild's
  week: points, messages, voice hours, activities, raids, dungeons, new
  members) and the month-end top 3. Posts show names, never bare mentions.
- **`/community honors`:** recent weekly winners, the most MVP titles and the
  last monthly podium.

## Officers

- `/organize honors-preview`: privately, what the weekly post would say if
  the week ended now. Nothing is saved or posted.
- `/organize honors-settings`:
  - `weekly`: turn the weekly MVP and post off or on. Off frees the role and
    announces nothing.
  - `week-start`: Monday to Sunday in server time (default), or from one WoW
    weekly reset to the next (Tuesday 15:00 UTC). Switching marks the last
    complete week of the new kind as done, so no week is announced twice.
  - `ping`: notify the MVP. Only that member is notified; every other bot
    message still notifies nobody.
  - `posts-channel`: where the weekly post and the month-end top 3 go, for
    example the leaderboard channel (28 December 2026). By default the
    hall-of-fame channel; pick that channel again to go back. Only new posts
    move, and everyday cards stay in the hall of fame.

## Keeping the channel tidy

Off by default, per server (`src/services/honors-cleanup.ts`, 28 December 2026):

- `/automation honors-cleanup action:preview`: how many posts of each kind would
  go right now. Nothing is removed.
- `/automation honors-cleanup action:on days:2`: every 6 hours the bot removes
  its own old cards, at most 50 per pass, oldest first. `action:off` stops it.

| Post | Stays |
|---|---|
| Achievement, points badge, promotion and bank donor cards | `days` (2 by default, 1 to 14) |
| Raid boss kills, Hardcore deaths, the server's anniversary | 7 days |
| Weekly MVP | Until the next weekly MVP is posted |
| Pinned posts, monthly podium, posts with a thread, anyone else's posts, anything not recognised | Always |

When the weekly MVP and the monthly top 3 have their own channel
(`posts-channel` above), the cleanup removes only replaced weekly MVPs there.

A post is recognised by its stored delivery (kept 30 days), never by its words,
so a card more than 30 days old when the switch is turned on stays. Only the
posts go: achievements, ranks, badges and MVP titles stay stored.

Promotion cards go to the WoW chat unless an officer picks a channel:
`/officer promotion rule congrats_channel:#hall-of-fame`.

## Setup

`/setup start` → **Set up community** creates the channel and the four roles
(reused if they exist, even renamed) and shows a "Hall of fame" line on the
checklist. Servers whose community section existed before this feature got
them once at bot startup. The bot needs **Manage Roles** and its own role
above the four honor roles; a failed role move is retried every 15 minutes.

## Data

`CommunityHonors` holds the channel, roles, settings, the last week and season
handled and the current holders. `CommunityHonorAward` keeps every MVP
(`WEEK`), rookie (`ROOKIE`) and podium place (`MONTH`). Each week and each
season is decided once, in one transaction with its post (a `DiscordJob`).
