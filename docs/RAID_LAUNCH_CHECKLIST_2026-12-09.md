# Raid launch night: owner checklist (9 December 2026)

Season 2 and WoW Forever's first raids (Barrow Deeps 10, Hyjal Summit 20, Onyxia's Lair 40) both start **9 December 2026 at 15:00
Pacific = 23:00 UTC (18:00 Québec)**. Every `/guilded-...` command below is for the bot's owner, in the owner's own server (K Caron Projects; since 4 December 2026 no owner command is registered in Québec Gold).

Nothing here was checked against the live bot. Whether Season 2 is already scheduled in production is unknown until step 1.

## Before 9 December

### 1. Is Season 2 scheduled?

`/guilded-season status`

- A line **"Next: Season 2 starts ..."** for 9 December means it is scheduled. Go to step 3.
- **"No next season scheduled"** means do step 2 now. The bot also sends you a reminder DM once a day from 2 December until it is
  scheduled.

### 2. Schedule it

1. `/guilded-season season2-review`: a preview, nothing is scheduled. Read the targets and keep the attached `season2-rules.json`.
2. `/guilded-season season2-activate`: with no options it schedules 9 December at 15:00 Pacific, evidence `current-v1`, scoring
   model 2 and boss scoring on (owner decisions of 30 November 2026), and stores the targets computed at that moment.
3. `/guilded-season status`: confirm the date.

Running `season2-activate` again recomputes the targets and **replaces** the stored rules (also any file you uploaded) unless you set
`keep_rules: true`. `/guilded-season cancel` removes the scheduled season.

Once it is scheduled, open <https://guildedwow.com/leaderboards/scoring/>: it should show the Season 2 rules and targets. It reads
them from what the bot stored, so if they are missing there, they are not stored.

### 3. Endgame map ids

The proposal already carries these routes (`src/services/dungeon-endgame-routes.ts`):

| Level | Dungeon | Map id |
|---|---|---|
| 30-44 | The Drowned City | 2970 |
| 30-44 | Krol'dok Stronghold | 3039 |
| 45-59 | Zul'Farrak | 209 |
| 45-59 | Maraudon | 349 |
| 45-59 | Alcaz Prison | 2994 |
| 45-59 | Sunken Temple | 109 |
| 60 | Blackrock Depths | 230 |
| 60 | Lower and Upper Blackrock Spire (wings) | 229 |
| 60 | Dire Maul East, West, North (wings) | 429 |
| 60 | Scholomance | 289 |
| 60 | Stratholme main and service (wings) | 329 |

**Blackmaw Hold and Shaper's Terrace have no known map id, so they have no route. Never guess one.**

1. `/guilded-season observations`: runs under **"Cleared but not rated"** show the real map id of any dungeon without a route. Check
   there too that the ids above match what real clients report.
2. If a new id shows up, add its route to `season2-rules.json` and upload it with `/guilded-season rules` **after**
   `season2-activate` (the upload replaces the stored rules; do not run `season2-activate` again without `keep_rules: true`).
3. Do this before 9 December. If you ever use `current-v2` evidence, routes cannot be added once the season has started.

Without a route, a dungeon's runs are kept but not ranked.

### 4. Check the public pages

- <https://guildedwow.com/leaderboards/raids/> shows the launch page with the days left.
- The home page and the leaderboards say Season 2 starts 9 December.
- In the guilds you know will raid, officers have run `/mod leaderboard` (a guild that does not share its runs never shows on the
  public raid board).

## 9 December, from 23:00 UTC

### 5. Season check

`/guilded-season status` should now say **Current: Season 2**. The rotation happens by itself within a few minutes.

### 6. Approve each raid boss

**No raid boss appears on the public board until you approve it.** The bot does not know the raid or boss ids in advance; they come
with the first kills.

1. `/guilded-raidkills unknown`: bosses that members killed and the public board does not know, as `[instance:boss]` with the number
   of guilds. Only kills from 23:00 UTC on, uploaded by a signed-in member, are listed. It shows 25 at most: run it again after
   approving.
2. Check each one is a real raid boss (a boss several guilds killed is a good sign). `/guilded-raidkills list` shows the latest kills
   with their guild and code.
3. `/guilded-raidkills approve instance:<id> boss:<id> raid-name:<name> boss-name:<name>` with the two numbers from the list and the
   names as players should read them (the same names show in English and French). Its kills are on the public board within a minute.
4. Repeat through the evening and again the next morning: each new boss needs one approval.

If a name was wrong, approve the same ids again with the right names. To take a boss off, use the same command with `remove: true`.

### If a guild says its kill is missing

All of these must be true:

- the kill happened at or after 23:00 UTC on 9 December and is less than 45 days old;
- it was uploaded by a Guilded companion signed in with Discord (a companion with no sign-in only counts inside the guild);
- at least 40 % of the raid, and at least 3 players, are guild members, and at least one of their characters is on the guild's roster
  or linked;
- the guild shares its runs (`/mod leaderboard`) and is not a test server;
- you have approved the boss.

`/guilded-raidkills list` shows each recent kill and why it is not public ("device only", "boss not confirmed yet", "voided").

### A fake or wrong kill

`/guilded-raidkills void code:<code> reason:<why>` removes it from every board (officers can do the same for their own guild with
`/lead raid-kills`). `/guilded-raidkills restore code:<code>` brings it back.
