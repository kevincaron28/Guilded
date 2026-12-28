# Race to 60 board (8.5, track B1)

A permanent leaderboard and Hall of Fame for WoW Forever (level cap 60), in the `race-to-60` channel.

- **The board** is the channel's first message, edited in place (the duel-board pattern): the top 25 guild
  characters by default (officers set 10-30 with `/character race action:top count:N`). Each line has rank, first and
  last name, class and race, level with a progress bar and its percentage of the way to 60 (the game does not give
  XP, so the percentage is level over 60), up to two professions with skill, last seen, and the linked Discord member
  (a mention that does not ping); level 60s show the date they got there. Below: the five biggest level gains this week
  and the count of 60s. The class-coloured bar image (`score-card.ts`, `race` layout) shows the top 14; the message
  text carries the full list.
- **The Hall of Fame** is one permanent message per character that reaches 60 ("#7 to reach 60": name, class, race,
  date, days since first seen in the guild, professions, linked member). Never edited or deleted.
  Each entry is a `RaceHallEntry` row (unique per character and per number), so history survives channel resets and a
  restart or re-sync never posts twice; a post that failed is retried on the next refresh. Characters already at 60
  when the Hall starts are stored in order of the member's recorded level-60 milestone date and announced in ONE summary
  message, not one each.
- **Hall of Fame mode:** `/character race action:end` (officers; `resume` undoes it), or every tracked character
  (at least three) reaching 60, switches the board message to a list of all 60s in arrival order. New 60s are still added.

## On by default, off switch for officers

Owner decision (6 November 2026): the board is on in every server. It posts only once its channel
exists: `/setup` "Create missing channels" adopts a channel already named `race-to-60` / `course-au-60` or creates
one. `/character race action:board-off` stops it (`board-on` turns it back on, optionally with `channel:`).
Without a channel the bot creates
`race-to-60` (`course-au-60` in French), visible only to the server's member role and read-only;
if it cannot do that safely (no Manage Channels or no member role) it asks for a channel.
`board-off` stops updates and leaves the message.

## What counts

Every guild character with a reported level: linked characters (`Character.level`) and guildmates
nobody linked (`UnclaimedCharacter.level`, from an officer's addon upload). A linked character wins
over an unclaimed copy of the same name. There is no hide option (8.5: everything is shared); every guild character is on the board.

## Finish order and weekly gains

`LevelRaceEntry` (migration `20261219000000_race_board_pvp_channels`) remembers, per character name,
when the board first saw it at 60 (`reachedMaxAt`) and its level at the start of the current week
(Monday 00:00 UTC). Honest limit: levels arrive with uploads, so "reached 60" is the first
sync that showed 60, and characters already at 60 when the board is first switched on all get that
first sync's time. A level that goes down means the name was re-rolled and its history restarts.

## Updates

The board refreshes after every roster import (`followUpImport`), on the 30-minute board refresh and
at startup, through the `RACE_BOARD` Discord job. A restart never duplicates it: the saved message id
is reused, or an existing bot message with the footer marker `Guilded race board` in the channel is
adopted.

## One recap channel (28 December 2026)

Off by default, per server (`src/services/recap-channel.ts`). Kevin asked for the best way to combine Québec Gold's
`course-au-60` and `bilan-hebdo-wow`, and picked one channel:

- `/character race action:recap-preview`: what would leave the channel, and how many members can read the race today but
  not the weekly report channel. Changes nothing.
- `/character race action:recap-on`: the race moves into the weekly report channel. `recap-off` puts the usual board back
  in its old channel and message.

| Post in the recap channel | Stays |
|---|---|
| Race post: newest level 60s, who is closest, link to the full list on the website (when the guild shares its pages) | Pinned, edited in place |
| Weekly recap, records of the week, pins, anything not recognised | Always |
| Daily recap | 7 days |
| New level 60 card (the picture and one line, no text box) | 7 days |

The race post replaces the top 50 there because the top 50 ranks level 60s by arrival: with 50 of them it never changes
again. The old race channel is not touched: every card stays in it. A corrected entry whose card has left is only
corrected, never posted again. The pass is the hall-of-fame cleanup's (`honors-cleanup.ts`, every 6 hours, 50 posts, the
bot's own posts only); a daily recap is known by its stored delivery, kept 30 days, so an older one stays. If the race or
the weekly report is moved to another channel, the usual board returns and nothing is cleared.

## Near your level

`/character race action:near` lists up to eight unfinished characters within three levels of the
caller's highest linked character (private reply). No whisper button yet.

## Needs a real check

Posting and editing in a live Discord channel, the card rendering with real class names, and a real
level-up flowing through companion upload to the board.
