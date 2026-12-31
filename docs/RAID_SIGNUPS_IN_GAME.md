# Raid sign-ups in the game

Kevin, 31 December 2026: "we should have a better in game UI for the calendar to see people that signed up on Discord". He chose both
screens, the raid page first. For the version after 10.4.0.

## The raid page (Raids > Raid sign-up)

- Three cards show the next raids; a click opens one. Arrows appear with more than three.
- Everyone who signed up on Discord stands under Tanks, Healers, Melee or Ranged in their class color, with their item level where a guildmate's
  Guilded shared it, and "late" for who will be late. A damage dealer whose class and spec do not tell melee from ranged is marked "DPS".
- Open spots and "Still needed" show when the officer set a size for the raid.
- Waitlist, Maybe and Can't come are listed below; pointing at a line names everyone. A core's own raid also lists who gave no answer yet.
- The player's own answer is always at the bottom: Coming, Maybe, Can't, I'll be late, and the role. Changing the role changes an answer
  already given.
- "Discord list: 4 min ago" says how old the list is. The game reads it when it loads or on /reload.
- An event that is only in the game's calendar shows the answers given there.

`addon/Guilded/Modules/RaidSignup.lua` (`M.board`, `M.buildPage`). Pictures of the page: `node scripts/guilded-preview/dump.mjs OUT "page-signups*"`,
then `python3 scripts/guilded-preview/render.py OUT OUT`.

## Beside the game's calendar

Opening a guild event in the game's calendar shows the same list in a panel beside it, with the role, Coming, Maybe, Can't and I'll be late, and a
button to the raid page. The line under its title gives the raid's core, and the hours when it has an end. The player who made the event gets the list too.
Guilded's own choices (core, loot, leader) show only while Discord has no raid for the event: afterwards they are set on Discord, and the panel used
to say "Core: none (open raid)" beside a core's raid. A new event that is still being written shows no list. An event Discord does not know keeps the small panel with the answer only (`M.refreshPanel`). Pictures: scenes `calendar-signups*`.

## What the bot sends

`upcomingRaidsForAddon` (`src/services/calendar-sync.ts`), written by `companion/standings-format.mjs`. Older addons ignore the new parts.

| Field | What |
| --- | --- |
| `signups[n][7] = "L"` | this player said they will be late |
| `endAt` | the planned end, only when the raid has one (`Raid.plannedEndAt`, [RAID_TIMES.md](RAID_TIMES.md)) |
| `seats = { t, h, d, m, r }` | tanks, healers, all DPS, melee, ranged; only those an officer set |
| `crew = { ... }` | private core raids only: the core's players, the only ones besides the sign-ups the addon may tell that raid to |
| `silent = { ... }` | private core raids only: the core's players, the bench apart, with no answer yet |

With `endAt` the raid page, its card, the panel beside the calendar and `/guilded signups` read "20:00 to 23:00"; without it they show the start as
before. The game's own calendar only takes a start, and Guilded does not write the end into the event's description, where a later change would
leave it wrong.

`silent` and `crew` are made only for a private core raid and taken off any raid that goes to the whole guild, also when an officer presses Recruit
between the two reads of one answer (`src/companion-api.ts`, `withoutCoreNames`).

"I'll be late" pressed in game travels as `late` on the answer (`signupAnswers`). It changes only the mark, so a player keeps their place in the
waitlist, and a click older than a day no longer changes what Discord says.

## Answers between guildmates

`addon/Guilded/Modules/SignupSync.lua`. No player needs the companion for this.

- A click goes to the guildmates who are online, so their lists show it at once. An officer's addon keeps it, and that officer's companion
  sends it to Discord after the officer's next /reload or logout (`relayedAnswers`).
- A guild raid is told to the guild in one short message. A core's own raid is whispered, one player at a time, to the online players on that raid's
  list. Nothing about it, not even its id, is ever sent to the guild.
- An answer nobody took to Discord yet is given again at the player's next login and when an officer with the app comes online.
- A core player without the app gets their core's raids from a core mate who has it. They ask the guild "does anyone hold raids for me?", which names
  no raid and no core. Only a list that names them is sent, straight from what Discord gave that core mate, never passed on a second time,
  and it is dropped after two days without a new one. It never makes an event in anyone's calendar.
- Nobody can answer for somebody else: a message says only "I", and the game says who sent it.

The bot takes `relayedAnswers` from an officer's upload only (`personalSnapshot`), for linked characters. The latest change per member wins. For a
private core raid, an answer from a member's own companion or passed on by an officer counts only for the core and who is already down for it.
A member's own companion now also delivers that member's clicks: before, the bot dropped them. "Can't come" from a core player who never signed up is
kept, so the core stops waiting for them.

## The group finder goes the same way

Clicks (Tank, Healer, DPS, Leave) and new posts on the addon's Groups page, `addon/Guilded/Modules/GroupFinder.lua`.

- Before, the bot left them out of every upload but an officer's (`personalSnapshot`), so a regular member's click or post never reached Discord.
  Now a member's own companion delivers that member's, and only that member's.
- A player without the app: the click or post goes to the online officers, and an officer's companion takes it to Discord
  (`relayedGroupAnswers`, `relayedGroupPosts`, taken from an officer's upload only). The list of open groups reaches that player with the raids an
  officer shares in game (`OfficerBridge.lua`).
- Nobody can press or post for somebody else: the name is the one the game gives with the message, and it must be a linked character. A post keeps
  the rules of Discord and the phone (levels, at most three open groups).
- No doubles: one group per post, and each click is applied once however many uploads bring it (`enqueueGroupAnswers`). A Join that arrives after a
  later Leave is dropped, also when the seat itself is gone.
- The page and the chat line say it is not on Discord yet, and what it waits for. Without the app no refusal comes back; after six hours the page
  says to look on Discord before posting again. "Forget it" takes a waiting post back from the officers too.

## Two-player check

Needs the new addon on both PCs: PC 1 on an officer with the Guilded app, PC 2 on a guildmate with their own WoW account, outside the core and not signed up
for its raid. Another character of the officer proves nothing: the app's raid list belongs to the person, not to the character. Steps 1 to 6 need nothing
else; open spots and "late" show once the bot and the app are updated too.

1. **Raid page, both PCs:** Raids, then Raid sign-up. The names and roles match Discord.
2. **A click:** PC 2 presses Coming on a guild raid. PC 1 shows the name within seconds, without /reload.
3. **Core raid, the one that matters most:** PC 1 answers the core's raid. PC 2 shows nothing of it: not on the raid page, not in the calendar, not in chat.
   Then Recruit on Discord, PC 1 does /reload and walks a few steps: within ten minutes PC 2 has the raid in the calendar and on the raid page. Then Stop
   recruiting, and the same on PC 1: PC 2's calendar only says "CANCELLED - recruiting closed", and the raid page no longer has it.
4. **Core player without the app:** PC 2 on a core character, with no Guilded app on that PC for two weeks. The core's raid appears within two minutes of login.
5. **Calendar, both PCs:** open the raid's event. The sign-up list stands beside the game's window, also for the player who made the event.
6. **Group finder:** PC 2 joins an open group and posts one. Both say "Not on Discord yet".
7. **After the bot and the Guilded app on PC 1 are updated:** PC 1 does /reload. Discord shows PC 2's raid answer, the seat and one new group. A second /reload adds nothing.

## Still to see in the game

- The two-player check above.
- Reading a newer list without /reload, from small addon folders the companion rewrites (load on demand). Other addons disagree on whether WoW Forever
  allows it, so nothing here depends on it.
- The page itself on WoW Forever: long names, French, a 40-player raid, window scales 80% to 120%.
- The panel beside the game's own event window, on WoW Forever's calendar: its place beside the window, a 40-player raid on a small screen, and
  the event's maker seeing it beside Guilded's choices.
