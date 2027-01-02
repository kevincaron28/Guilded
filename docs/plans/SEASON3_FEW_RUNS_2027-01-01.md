# Dungeons with few ranked runs: what Season 3 changes

Kevin, 1 January 2027: "analyse Blackrock Depths and other dungeons that have very few ranked runs and see if we should adapt scoring for
those". Every Season 2 clear up to that day (1,553) was replayed with the live code. Season 2 itself does not change.

## Why they have few ranked runs

| Dungeon | Runs | Ranked in Season 2 | Why the rest are not | Season 3 as approved | With this change |
|---|---:|---:|---|---:|---:|
| Blackrock Depths | 42 | 3 | 31 below level 58, 8 held as too fast | 38 | 41 |
| Blackmaw Hold | 50 | 0 | no target in Season 2 | 30 | 49 |
| Shaper's Terrace | 42 | 0 | no target in Season 2 | 40 | 42 |
| Scarlet Monastery: Graveyard | 47 | 0 | all above level 32 | 0 | 36 |
| The Stockade | 10 | 2 | 8 are level 60s alone or in pairs | 2 | 2 |
| Excavation Site: Wetlands | 16 | 7 | 9 above level 32 | 7 | 16 |
| Dire Maul: East | 16 | 7 | 9 with a player at 54 to 56 | 7 | 16 |
| Dire Maul: West | 28 | 19 | 9 with a player at 54 to 57 | 19 | 28 |
| The Hall of Thanes | 9 | 8 | hardly played | 8 | 8 |
| Uldaman | 13 | 8 | 5 above level 47 | 8 | 12 |
| The Deadmines | 15 | 10 | 5 carries | 10 | 10 |
| Krol'dok Stronghold | 21 | 11 | 9 above level 47, 1 below | 11 | 17 |
| Gnomeregan | 16 | 12 | 3 carries, 1 below | 12 | 13 |
| Razorfen Downs / Razorfen Kraul | 16 / 15 | 13 / 13 | levels | 13 / 13 | 14 / 13 |
| The Drowned City | 19 | 14 | 4 carries, 1 held | 13 | 13 |
| Alcaz Prison | 21 | 13 | 5 level 60 groups, 3 held | 16 | 16 |
| City of Dalaran | 21 | 17 | 3 below, 1 carry | 17 | 20 |
| Maraudon | 27 | 18 | 5 short Princess runs held, 4 carries | 18 | 22 |

Lower Blackrock Spire is not rare, but the same level rule leaves out a third of it: 57 of 101 ranked, 61 in Season 3, 93 with this change.

## What changes, in Season 3 only

1. **Up to 6 levels under a dungeon still counts** (`scoring.maxUnder`, 2 in Season 2). The rule for levels was there to stop carries, and a
   group below the levels is slower, never faster: in full clears of the level 60 dungeons, 2 levels under took 13% longer, 3 or 4 about 18%,
   5 about half again. Each level still gives 2% more time. These clears never set a target, so no target gets easier.
2. **Four dungeons take the levels of the groups that run them** (`SEASON3_BANDS`). In all their clears the highest player was above the band.

   | Dungeon | Season 2 levels | Highest player, middle group | Season 3 levels | Time for 400, before and after |
   |---|---|---:|---|---|
   | Scarlet Monastery: Graveyard | 26-29 | 37 | 30-38 | 9:30, 6:00 |
   | Excavation Site: Wetlands | 26-29 | 33 | 30-34 (30-44 bracket) | 18:00, 16:30 |
   | Krol'dok Stronghold | 40-44 | 47 | 45-48 (45-59 bracket) | 33:30, 31:30 |
   | Uldaman | 38-44 | 47 | 45-50 (45-59 bracket) | 32:00, 29:30 |

   Graveyard also moves to the 30-44 bracket. The times are estimates until 20 clears; 20 January measures them again. No other 400 time moves.
3. **A short route the review hold keeps almost whole gets its own time from 4 clears by 3 groups** (8 for every other one). Maraudon's
   Princess run (11 to 20 minutes) was held every time, which is a skip punished with no score. One group repeating it does not count.

Replay: 1,355 ranked clears against 1,193 with Season 3 as approved and 1,062 in Season 2. 22 reach 400 against 18, and one Krol'dok
run with a level 38 is no longer ranked.

## Blackrock Depths stays one dungeon

- It is not short of runs: 42 in three weeks. Season 2 asks for level 60 and most groups are 51 to 57. The Season 3 levels (54-59) fix that.
- It already has two times in Season 3: 83:00 for the whole dungeon and 22:40 for the run that goes to the Emperor and leaves Angerforge,
  Argelmach and Flamelash alive, each with its own time for 400 (33:30 and 14:00). Together they cover 39 of the 42 runs. Typical scores are
  the same as in busy dungeons (201 against 200).
- Splitting it by place (Arena, lava, Emperor) has no data behind it: a public run is sent only when the Emperor dies, so an Arena or quest
  run that stops earlier is not stored there. Stratholme and Dire Maul are split because each part has its own last boss. To look at it later,
  count the unfinished runs the guild bots keep; a rated Arena route would need an addon release.

## What stays as it is

- The Stockade, The Deadmines and Hall of Thanes: nothing excludes honest groups, they are just little played. More runs is the only cure.
- Alcaz Prison: taking in level 60 groups (levels 48-57) ranks 5 more, but the few clears would move its 400 time from 15:30 to 20:30. Wait.
- Dire Maul: North: 4 tribute runs are still held; the route has 6 of the 8 clears it needs for its own time.

## How others do it

Raider.IO scores a run from its key level and its dungeon's own timer, and its help page names no exception for a dungeon that is long or
little played. Very long dungeons were split in two by the game itself before they entered Mythic+ (Operation: Mechagon became the Junkyard and
the Workshop, Tazavesh two wings), each with its own last boss. The Classic dungeon speedrun board of Warcraft Tavern times Blackrock Depths
as one run that ends at the Emperor and asks for no other boss. Warcraft Logs adds time for what a speedrun leaves out instead of refusing it.
