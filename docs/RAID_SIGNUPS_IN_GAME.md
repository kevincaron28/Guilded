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

## What the bot sends

`upcomingRaidsForAddon` (`src/services/calendar-sync.ts`), written by `companion/standings-format.mjs`. Older addons ignore the new parts.

| Field | What |
| --- | --- |
| `signups[n][7] = "L"` | this player said they will be late |
| `seats = { t, h, d, m, r }` | tanks, healers, all DPS, melee, ranged; only those an officer set |
| `silent = { ... }` | private core raids only: the core's players, the bench apart, with no answer yet |

`silent` is made only for a private core raid and taken off any raid that goes to the whole guild, also when an officer presses Recruit
between the two reads of one answer (`src/companion-api.ts`, `withoutSilent`).

"I'll be late" pressed in game travels as `late` on the answer (`signupAnswers`). It changes only the mark, so a player keeps their place in the
waitlist, and a click older than a day no longer changes what Discord says.

## Still to see in the game

- The page itself on WoW Forever: long names, French, a 40-player raid, window scales 80% to 120%.
- "See who's coming" beside the game's own event window opens the page on that raid.
