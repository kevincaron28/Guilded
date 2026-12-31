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

## The strategies channel

`#<core>-strategies` (28 December 2026) holds the core's boss plans: a pinned list and one card per boss of the raid the core's size names
(10 = Barrow Deeps, 20 = Hyjal Summit, 40 = Onyxia's Lair; the WoW Forever raids only).

Every core's channel holds every raid that has a guide: the core's own raid first, on the pinned list, then each other raid with its own list and cards.

Every raid comes with a guide for every guild (Kevin, 28 December 2026: "Every guild"), in `data/raid-guides/`: his overview on the pinned list and one
picture per boss, the secret boss Umbrinoth of Barrow Deeps included (Onyxia's Lair has one picture, on Onyxia's card). The core's officers press
**Add our notes** on a card. Where the bot may not attach files the cards are text, and an officer presses **Write the plan**. To give a raid a guide, add `overview.jpg` and one picture per boss key
(1200 x 1600, under 500 KB) and set `guide` in `core-strategy-cards.ts`. The pictures show the numbers after the hotfixes of 10 to 18 December
2026: replace them when a raid changes. A channel that already exists gets new pictures from **Create channels & role** or "Update bot messages"; officers' notes stay.

- The core's role reads it; its officer role and the Guild Master write. It stays closed to the guild even with "Members only" off.
  Raids, sign-ups and recruiting posts never go there.
- It is made with a new core, or by **Create channels & role** in `/core edit` for an older one. A bot start and "Update bot messages" never make it,
  so an existing server gets no channel it did not ask for and one an officer deleted stays deleted.
- Plans are saved in the database: a card or channel deleted by mistake comes back with them through **Create channels & role**.
- A rename renames it, archiving keeps it, deleting the core deletes it with its plans. When the core's size changes, the new raid's cards are added,
  empty cards of the old raid go and written plans stay.
- It is a text channel and not a forum: Discord asks for a Community server to make a forum.

Code: `src/services/core-strategies.ts`, `src/services/core-strategy-cards.ts`, `src/commands/core-strategies.ts`. Migration `20270516130000_core_strategies`.

## Recruiting

Officer > **Recruit** on the raid's post, or **Recruit for a core** on `/officer panel`. The screen says who will see the raid first:

- **Only our Discord**: a second post in the guild's sign-up channel.
- **Also outside (PUG)**: the same, plus a request on the PUG board of other guilds.
- **Stop recruiting** deletes the public post, closes the PUG request, ends public sharing and takes the raid off the alliance (copies and
  sign-ups of the other guilds are removed). Deleting the public post by hand does the same. Its event in the game's guild calendar loses
  its name (see In game).
- `/raid alliance share` and `/raid pug share` refuse a private core raid: press Recruit first.

Each week of a repeating raid starts private again, whichever way it repeats.

## Bringing a cancelled raid back

The core card's Officer menu > **Cancelled raids** lists them for two weeks. **Every week** reopens one as a weekly raid, also when the
repeat was ended or its date has passed (it then returns on the next week of the same day and hour).

## In game

Every addon turns each raid of the feed's `raids` into a guild event, so a private core raid is never in that list, whatever the addon's
version. It is sent apart as `coreRaids`, to the core, those who answered, officers and raid leaders only. The addon version after 10.4.0 shows it on
their Signups page, and the addon of whoever made the raid adds one player event that only the invited core sees.
Between players it travels in whispers to the names on that raid's own list and nowhere else (`addon/Guilded/Modules/SignupSync.lua`, `docs/RAID_SIGNUPS_IN_GAME.md`).
An officer who picks a core for an event they make by hand in the game's calendar gets a private raid on Discord, but the event itself is a guild event
that the whole guild sees. The panel beside the window says so before the event is made (`calendar.showPanel`).
A guild event made before this change stays until someone deletes it in game; it is no longer added again. Since the version after 10.4.0 it is
cleared like one of a raid whose recruiting stopped.

### In the game's calendar (Kevin, 31 December 2026)

"make sure when recruiting the raid shows up in everybodys callendar in game not only the cores". For the version after 10.4.0:

| The raid is | In the game's calendar | On the raid page |
| --- | --- | --- |
| private | one invite-only event: the core and who signed up | the same players |
| recruiting (our Discord, or other guilds too: no difference in game) | a guild event for everybody, beside the core's own | everybody, with the open spots |
| private again | the guild event is renamed "CANCELLED - recruiting closed" and its text removed; the core and who signed up have the core's own event | the core and who signed up |

- An officer with the app adds the guild event: it appears after that officer's next login or /reload and first steps in the game world. In 10.4.0 the
  officer who made the raid did not add it when the core's own event was there already, and nothing cleared it after Stop recruiting.
- WoW lets no addon delete an event, so an empty line stays on that day until someone deletes it by hand. The game lets only the officer whose
  addon made the event rename it; another officer reads in chat whose event it is.
- An event is cleared, or made again, only by a list newer than the last time this addon saw the event (`calendarSeen`), so an officer with
  an old list undoes nothing.
- `tests/lua/core-raid-privacy.test.ts` plays the three cases with an officer, a core player and guildmates outside the core, each with the whole addon.

Migration `20270515130000_core_raids_private`: `Raid.recruitingAt`, `Raid.recruitingBy`, `RaidCore.recruitPostChannelId`,
`RaidCore.recruitPostMessageId`; `RaidCore.membersOnly` defaults to on.
