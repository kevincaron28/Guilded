# Every dungeon, checked (27 December 2026)

Kevin, 26 December 2026: "make sure every single dungeon is working and functional and counted".

35 dungeons, wings and gates. Each was followed through six steps with the real code (`tests/every-dungeon.test.ts`): the addon starts the timer on the first pull, records each boss and stops on the last one; the companion exports the run; the bot accepts it; the website puts it on its own dungeon or wing; Season 2 scores it and lets it hold a record; the role grades count it once. The boss ids are the client's own (`data/dungeons/encounters.csv`). The same 35 were then stored in a local PostgreSQL copy of the bot's database: sent, stored for the guild, and shown on the website, the numbers match for every dungeon.

"Real runs" are the public website's own counts, read on 27 December 2026 at 04:10 UTC (Season 1, Season 2 so far). Only runs guilds share are in them. "-" means the season's page lists none.

| Dungeon | Addon | Bot | Website | Season 2 score and record | Role grades | Real runs S1 | Real runs S2 | Result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Ragefire Chasm | yes | yes | yes | yes | yes | 53 | 19 | Works |
| The Hall of Thanes | yes | yes | yes | yes | yes | 1 | 5 | Works |
| Ruins of Lordaeron | yes | yes | yes | yes | yes | 43 | 23 | Works |
| Wailing Caverns | yes | yes | yes | yes | yes | 30 | 15 | Works |
| The Deadmines | yes | yes | yes | yes | yes | 6 | 6 | Works |
| Shadowfang Keep | yes | yes | yes | yes | yes | 35 | 27 | Works |
| Blackfathom Deeps | yes | yes | yes | yes | yes | 26 | 20 | Works |
| The Stockade | yes | yes | yes | yes | yes | 0 | 0 | Test only |
| Excavation Site: Wetlands | yes | yes | yes | yes | yes | 20 | 4 | Works |
| City of Dalaran | yes | yes | yes | yes | yes | 23 | 7 | Works |
| Gnomeregan | yes | yes | yes | yes | yes | 17 | 9 | Works |
| Razorfen Kraul | yes | yes | yes | yes | yes | 26 | 10 | Works |
| Scarlet Monastery: Graveyard | yes | yes | yes | yes | yes | 126 on the map | 45 on the map | Works alone; next wing without leaving: fixed here |
| Scarlet Monastery: Library | yes | yes | yes | yes | yes | same map | same map | Works alone; next wing without leaving: fixed here |
| Scarlet Monastery: Armory | yes | yes | yes | yes | yes | same map | same map | Works alone; next wing without leaving: fixed here |
| Scarlet Monastery: Cathedral | yes | yes | yes | yes | yes | same map | same map | Works alone; next wing without leaving: fixed here |
| Razorfen Downs | yes | yes | yes | yes | yes | 17 | 4 | Works |
| Uldaman | yes | yes | yes | yes | yes | 15 | 6 | Works |
| The Drowned City | yes | yes | yes | yes | yes | 23 | 8 | Works |
| Krol'dok Stronghold | yes | yes | yes | yes | yes | - | 6 | Works |
| Zul'Farrak | yes | yes | yes | yes | yes | 17 | 17 | Works |
| Maraudon | yes | yes | yes | yes | yes | 23 | 15 | Works |
| Alcaz Prison | yes | yes | yes | yes | yes | - | 11 | Works |
| Sunken Temple | yes | yes | yes | yes | yes | 18 | 24 | Works |
| Blackrock Depths | yes | yes | yes | yes | yes | 27 | 2 ranked | Works; parties with anyone under level 58 are not ranked, so few runs are |
| Lower Blackrock Spire | yes | yes | yes | yes | yes | 65 on the map | 83 on the map | Works alone; next wing without leaving: fixed here |
| Upper Blackrock Spire | yes | yes | yes | yes | yes | same map | same map | Works alone; next wing without leaving: fixed here |
| Dire Maul: East | yes | yes | yes | yes | yes | 15 on the map | 32 on the map | Works alone; next wing without leaving: fixed here |
| Dire Maul: West | yes | yes | yes | yes | yes | same map | same map | Works alone; next wing without leaving: fixed here |
| Dire Maul: North | yes | yes | yes | yes | yes | same map | same map | Works alone; next wing without leaving: fixed here |
| Scholomance | yes | yes | yes | yes | yes | 29 | 63 | Works |
| Stratholme: Main Gate | yes | yes | yes | yes | yes | 51 on the map | 184 on the map | Works alone; next wing without leaving: fixed here |
| Stratholme: Service Gate | yes | yes | yes | yes | yes | same map | same map | Works alone; next wing without leaving: fixed here |
| Blackmaw Hold | yes | yes | yes | from Season 3 | yes | - | 3 with the meter | Works; ranked from Season 3 |
| Shaper's Terrace | yes | yes | yes | from Season 3 | yes | - | 2 with the meter | Works; ranked from Season 3 |

All eleven wings of the shared maps were seen in real Season 2 runs (each has metered runs in the website's role list). The Stockade is the only one never seen: it passes the test, nothing more is known.

## Problems found, and what this change does

1. **The next wing was never timed.** In Stratholme, Blackrock Spire and Dire Maul a group can finish one wing and walk on to the next. The addon treated the whole map as finished, so the second wing was not recorded. Now the next pull is the next wing's own run. Trash on the way out makes no run. (Addon: reaches players with the next addon version.)
2. **A run started within two minutes of the last one was thrown away.** The bot took it for a copy of the first. The Scarlet Monastery wings are a few steps apart, so this happened there most easily. Copies now have to overlap or finish together, and two different wings are never one run. (Bot.)
3. **Wings were told apart only by English and French boss names.** A run from a client in another language was stored without its wing, so it was never ranked, and the Scarlet Monastery timer did not stop at all. The boss id now decides. Runs already stored find their wing too. (Bot and addon.)
4. **A run page could show the grade of another wing.** Grades were looked up within ten minutes on the same map. Now only the run that finished at the same moment counts. (Website.)

## Not changed here

- Blackrock Depths is a level 60 route in Season 2 and a run is ranked down to two levels under it, so a party with anyone under 58 shows "Below the level range": most real runs there. That is a scoring rule, with the target times and boss skips.
- Blackmaw Hold and Shaper's Terrace cannot join a running season; they are ranked from Season 3 (27 January 2027).
