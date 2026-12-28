# Raid cores are private

Owner, 27 December 2026: a raid core's raids stay with the core. They reach the guild's public sign-up channel only when
an officer asks to recruit outside the core. This holds on every server, for new and existing cores.

## Where a core's raid shows

- Its sign-up post goes in the core's own sign-up channel; with none, in the core's private chat; with neither, nowhere
  (never in public instead). A channel the guild uses for everyone never counts as the core's own.
- "Members only" (`/core edit`) is on by default and was switched on for every existing core, so the guild does not read those channels.
- Start and end announcements, reminders, the day-before message, `/lead fill`, the Discord event, the weekly recap's next raid,
  schedule answers, vacancy alerts, phone alerts and the phone's raid list all follow the same rule (`src/services/core-privacy.ts`).
- Boss kills are not announced for it either. Its raid report and Warcraft Logs go to the core's own reports channel; with none, nowhere.
- Outside the core, only a player down for the raid (signed up, maybe, waitlist) still sees it. "Can't come" does not count: the phone's
  absence planner and an officer's removal write that answer too. An absence is not written on a private raid of a core the member is not in;
  it is when an officer recruits for that raid.
- Raids with no core are open to the guild as before.

## Recruiting

Officer > **Recruit** on the raid's post, or **Recruit for a core** on `/officer panel`. The screen says who will see the raid first:

- **Only our Discord**: a second post in the guild's sign-up channel.
- **Also outside (PUG)**: the same, plus a request on the PUG board of other guilds.
- **Stop recruiting** deletes the public post, closes the PUG request, ends public sharing and takes the raid off the alliance (copies and
  sign-ups of the other guilds are removed). Deleting the public post by hand does the same. An event already in the game's guild calendar
  stays there until someone deletes it in game.
- `/raid alliance share` and `/raid pug share` refuse a private core raid: press Recruit first.

Each week of a repeating raid starts private again, whichever way it repeats.

## Bringing a cancelled raid back

The core card's Officer menu > **Cancelled raids** lists them for two weeks. **Every week** reopens one as a weekly raid, also when the
repeat was ended or its date has passed (it then returns on the next week of the same day and hour).

## In game

Every addon turns each raid of the feed's `raids` into a guild event, so a private core raid is never in that list, whatever the addon's
version. It is sent apart as `coreRaids`, to the core, those who answered, officers and raid leaders only. Addons from 10.4.0 show it on
their Signups page, and the addon of whoever made the raid adds one player event that only the invited core sees.
A guild event made before this change stays until someone deletes it in game; it is no longer added again.

Migration `20270515130000_core_raids_private`: `Raid.recruitingAt`, `Raid.recruitingBy`, `RaidCore.recruitPostChannelId`,
`RaidCore.recruitPostMessageId`; `RaidCore.membersOnly` defaults to on.
