# When a raid or an event is (31 December 2026)

Kevin: "Make sure we can add a end time to raids or events, and that the time/date etc selection is easy to undertand and select or input
costum date snd time if the prefilled selection doesnt cover".

## One reader, one set of questions

- `src/services/raid-time.ts` reads what was typed (`readWhen`: start and optional end; `parseRaidTime`: one moment, for polls, world buffs
  and closing times). `src/commands/when.ts` (`askWhen`) asks what is left to ask, in the person's own private answer.
- Used by: the group finder's raid form, `/raid open`, `/lead create`, `/lead edit`, the Edit form on a raid, a core's One-off raid,
  `/raid template`, gaming nights (command and form), battleground plans. A core's weekly schedule reads the same clocks
  (`core-weekly-time.ts`): `mardi/jeudi 20h à 23h`. Dungeon and PvP groups in the finder have no set time.

## What can be typed

| | English | French |
| --- | --- | --- |
| A day | `friday`, `next friday`, `tomorrow`, `jan 15`, `January 15th 2027`, `2027-01-15` | `vendredi`, `vendredi prochain`, `demain`, `15 janvier`, `le 15 janvier 2027`, `15/01` |
| A time | `8pm`, `8:30 pm`, `20:00`, `7` | `20h`, `20h30`, `20:00`, `7` |
| With an end | `8pm to 11pm`, `8pm to 12:30am`, `20:00-23:00` | `20h à 23h`, `20h à 0h30`, `20h à minuit` |

Both languages work on every server. An end is always the first one after the start, at most 12 hours later, so a raid can end past midnight.

## Never a silent guess

- `7:00` can be morning or evening: two buttons show both, each with its whole date.
- A typed date ("Other date…", or a corrected one) is shown in full, with a button to go on and one to change it, before anything is posted.
  In the commands the suggestion under the box shows the date while typing, and the answer always gives the whole date, start and end.
- `05/01` can be two days, `saturday jan 15` may not match: the answer says so and what to type. **Fix the date and time** reopens the date
  and time as they were typed; the raid, loot and note are kept.
- An hour typed alone while moving a raid keeps that raid's day. A raid that moves keeps its length unless a new end is typed. Taking the end
  out of the Edit form takes it off the raid.

## Where the end shows

`Raid.plannedEndAt` (null: no end, as for every raid made before). The sign-up post, reminders, the "not answered" post, officer lists, the
public raid cards and PUG board, the Discord event, the personal calendar file, the raid pages of the website, and the phone app from its next
version. Two raids clash when the first one's end is after the second one's start. An open raid's voice channel waits for a late end and never
closes early for a short one. `endedAt` stays the moment the raid really ended.

In game (31 December 2026): the addon's raid page and the panel beside the calendar show "20:00 to 23:00" from `endAt`, which the companion writes
into the addon's data file ([RAID_SIGNUPS_IN_GAME.md](RAID_SIGNUPS_IN_GAME.md)). The game's own calendar events only have a start.
