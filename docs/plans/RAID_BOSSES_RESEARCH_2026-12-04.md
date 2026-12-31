# WoW Forever raid bosses: research (4 December 2026)

Research only, nothing in the repo was changed. The raids open 9 December 2026, so **nobody has killed these bosses yet**.
No boss has a live `ENCOUNTER_END` id, and no loot table comes from a real kill. The best data is the Forever client itself.

## Sources and how to read the confidence column

- **[BLZ]** Blizzard raid overview, 20 October 2026:
  https://news.blizzard.com/en-us/article/24303009/world-of-warcraft-forever-raid-overviewlocations-raid-sizes-and-attunement
  It gives sizes, boss counts, locations, the Onyxia attunement and a weekly reset. It names no boss except Onyxia. It says Hyjal "begins with a battle against an ancient guardian".
- **[DM]** **Datamined** from the live Forever client, build `wowf` 1.60.1.71139 (the newest on wago.tools on 4 Dec 2026), through wago.tools CSV exports
  (`https://wago.tools/db2/<Table>/csv?build=1.60.1.71139`, tables `Achievement`, `CriteriaTree`, `Criteria`, `DungeonEncounter`, `Map`).
  - Criteria type `0` means "kill creature", so its asset is an **NPC id**.
  - Criteria type `165` means "defeat dungeon encounter", so its asset is a **DungeonEncounter id**. That is the id `ENCOUNTER_START`/`ENCOUNTER_END` send.
  - These ids are real client data, but Blizzard can change them in a hotfix before 9 December.
  - The new raids' rows are **not yet** in the client's `DungeonEncounter` and `Map` tables (they are probably hotfixed or encrypted). Their ids show up only as achievement criteria.
- **[WH]** Wowhead Forever achievements (they show the same client data, with NPC links):
  - "Conqueror of the Deeps": https://www.wowhead.com/forever/achievement=62035/conqueror-of-the-deeps
  - "Conqueror of the Wilds": https://www.wowhead.com/forever/achievement=64019/conqueror-of-the-wilds
- **[UM]** Umbral Market guides. They read the same build from wago.tools on 27 Nov 2026 and give spell and mechanic hints:
  - https://umbralmarket.com/forever/guides/hyjal-summit
  - https://umbralmarket.com/forever/guides/barrow-deeps/chillhowl
  - https://umbralmarket.com/forever/guides/barrow-deeps/sonya-darkhallow
- **[WT]** Warcraft Tavern raids page (lockout times, the older boss list): https://www.warcrafttavern.com/forever/guides/raids/
- **[MG]** Method raid preview, 28 Oct 2026 (the older boss list, the roadmap): https://www.method.gg/wow-forever/wow-forever-raids-a-look-at-barrow-deeps-hyjal-summit-and-onyxias-lair
- **[WW]** Warcraft Wiki, Barrow Deeps (instance). It is out of date: it still has "Deepscar Matriarch" and says both 10 and 20 players.
  https://warcraft.wiki.gg/wiki/Barrow_Deeps_(instance)

**Confidence:**
- **high**: client data, or Blizzard, with nothing contradicting it.
- **medium**: client data inferred indirectly (a hidden tracker or a statistic), or a single third-party source.
- **low**: guess, or sources disagree.

**Order:** the order below is the achievement's criteria order in the client. In earlier Forever dungeons this has often been the intended route, but it is **not** a confirmed kill order. Both new raids branch into several paths.

## Raid list

| Raid | Size | Map / instance id | Bosses | Location | Attunement | New or classic | Source |
|---|---|---|---|---|---|---|---|
| Barrow Deeps | 10 | **3052** (DM: statistic 63581 `Instance_ID`) | 8 | Inside Mount Hyjal. Entrances via Mount Hyjal, Winterspring and Blackmaw Hold | None | New to Forever | BLZ, DM, WT |
| Hyjal Summit | 20 | **2981** (DM: statistic 63580 `Instance_ID`) | 13 | Summit of Mount Hyjal, near Nordrassil | None | New to Forever. It is not the TBC Battle for Mount Hyjal: it is set after Archimonde's death | BLZ, DM, MG |
| Onyxia's Lair | 40 | **249** (DM: `Map` row 249, max players 40) | 1 | Dustwallow Marsh | Drakefire Amulet (item 16309) in your bags | Classic raid returning. The client has the Classic encounter, and Blizzard describes the same 3 phases | BLZ, DM |

**Lockout:** weekly ("all raids currently planned to reset each week", BLZ). WT gives the regional resets: NA Tuesday 7 AM PST, EU Wednesday 5 AM CET, KR/TW Thursday.

**No other raid ships on 9 December.** Planned later (MG, from Blizzard's roadmap):
- Spring 2027: two new raids, one for 10 players and one for 20, plus a legendary questline.
- Summer 2027: one more new raid and the revamp of one Classic raid, not named yet.
- WT says the developers confirmed more vanilla raids will return, and that the Scarlet Enclave is planned. The client already has a `Map` 2856 "Scarlet Enclave" with 8 encounter rows (Balnazzar, Solistrasza, Beatrix, Reborn Council, Caldoran, Lillian Voss, Beastmaster, Mason; DungeonEncounter 3185-3197). That is the Season of Discovery data carried in the client, **not confirmed** as a Forever raid.
- The client also has world bosses as `MapType` raid maps: Lord Kazzak (3026, map 2789), Azuregos (3027, map 2791), Prince Thunderaan (3079), and the four Emerald dragons (3111-3114, map 2832). These are not new raids.

## Barrow Deeps (10 players, instance 3052)

The encounter ids are the type-165 criteria of achievement 64020 (tree 234180); the NPC ids are the type-0 criteria of achievement 62035 (tree 230799). Both are in the client.

| Boss | Order (achievement) | Final? | Encounter id | NPC id(s) | Source | Confidence |
|---|---|---|---|---|---|---|
| Chillhowl (was "Deepscar Matriarch" in earlier builds) | 1 | no | 3491 | 259867 | DM, WH, UM | high (ids); name changed, see below |
| Elder Tangleclaw | 2 | no | 3486 | 259904 | DM, WH | high |
| Khalith the Dreadspinner | 3 | no | 3489 | 259902 | DM, WH | high |
| Well of Sorrow | 4 | no | 3483 | 259866 | DM, WH | high |
| Amethrax | 5 | no | 3484 | 259907 | DM, WH | high |
| Del'lynar Songwood | 6 | no | 3487 | 259911 | DM, WH | high |
| Ravus and Darlissa (two-boss encounter) | 7 | no | 3485 | 259905 (one NPC id in the achievement; the second NPC is unknown) | DM, WH | high (encounter), medium (NPCs) |
| Sonya Darkhallow | 8 | **yes (probable)** | 3490 | 259912 | DM (only Barrow Deeps boss with its own kill statistic, 63581), WH, UM, WW | high (ids), medium (final) |

**Notes:**
- **Encounter ids:** they run 3483-3491 with **3488 unused**. 3488 may be a cut boss, perhaps the old "Deepscar Matriarch", or a hidden encounter. Unconfirmed.
- **Mechanics:** none known yet. No spell in the client names a Barrow Deeps boss, and the unnamed raid spells cannot be tied to a boss yet (UM).
- **Loot:**
  - Each of five bosses drops a "Corrupted ... Shard", for example Corrupted Chillhowl Shard, item 277172: BoP, unique, "Combine all shards found within the Barrow Deeps". UM infers that the five shards combine into the **Brooch of the Wardens**.
  - Malleable Essence of Nature: raid items disenchant into it, and crafters use it for epics.
  - Tier 1 head and chest are reported to drop in raids, but no source says which boss drops them.
  - Tier 1 is split across the three raids. Source: UM.
  - Raid quest "The Darkened Glaive" (UM, citing Out of Games).
- **Lore:** an ancient prison under Hyjal (MG says it held Illidan; Druids of the Claw and prisoners per WT).

## Hyjal Summit (20 players, instance 2981)

The NPC ids are the type-0 criteria of achievement 64019 (tree 234166). The encounter ids are the type-165 criteria of achievement 62034 (tree 230811), plus hidden trackers named after the raid's wings (trees 236503-236512, for example "1.60.1 - Wild King Defeated"), which name no boss.

| Boss | Order (achievement) | Final? | Encounter id | NPC id(s) | Source | Confidence |
|---|---|---|---|---|---|---|
| Bandalar (probably the "ancient guardian" opener) | 1 | no | unknown | 249790 | DM, WH; opener: BLZ + UM | high (NPC), low (encounter) |
| Ancient of Decay | 2 | no | unknown | 250076 | DM, WH | high (NPC) |
| Time-Lost Battalion | 3 | no | 3339 | none (an encounter of several NPCs) | DM | high |
| Sylvestris Dusksong (shares health with Stormwraith per UM) | 4 | no (ends the "Verdant Labyrinth" wing) | 3340 | 257638 | DM, WH | high |
| Old Gloomlurker | 5 | no | unknown | 250070 | DM, WH | high (NPC) |
| Gharalis the Abyssal | 6 | no | 3345 | 250075 | DM, WH | high |
| Kathris the Haunted | 7 | no | unknown | 250077 | DM, WH | high (NPC) |
| Anara Chillwind | 8 | no | unknown | 249787 | DM, WH | high (NPC) |
| Elder Minderel (WT writes "Minderei") | 9 | no | 3342 | 253861 | DM, WH | high |
| Tracker Stillwind | 10 | no | unknown | 250074 | DM, WH | high (NPC) |
| Council of Thorns (several NPCs) | 11 | no | 3347 | 250082 (one NPC id; the others are unknown) | DM, WH | high (encounter), medium (NPCs) |
| Nythus the Dreambound (WT writes "Dreadbound") | 12 | no (ends the "Rootspire" wing) | 3348 | 250078 | DM, WH, UM | high |
| The Wild King (Valdrus Blackthorne, per UM) | 13 | **yes (probable)** | **3349** (inferred from the hidden tracker "Wild King Defeated") | 250079 | DM (only Hyjal boss with a kill statistic, 63580, and the "Wild King Defeated" tracker), UM, MG | high (NPC), medium (encounter id and final) |

**Wing-end trackers (DM, hidden criteria):**
- 3343: "Southern Peaks Complete", boss unknown.
- 3346: "Undergrove Complete", boss unknown.
- 3340: "Verdant Labyrinth Explored", Sylvestris.
- 3348: "Explore the Rootspire", Nythus.
- 3349: "Wild King Defeated".

So **3343 and 3346 belong to two of these seven:** Bandalar, Ancient of Decay, Old Gloomlurker, Kathris, Anara, Tracker Stillwind, Council-adjacent. Which two is unknown. The id block is probably 3337-3350.

**Mechanics hints** (UM, from spell names in the client, unconfirmed):
- **Time-Lost Battalion:** Time-Lost Arrow, physical damage at 50 yards.
- **Sylvestris Dusksong:** shares one health pool with Stormwraith.
- **Gharalis the Abyssal:** acid pools; the body decays during the fight.
- **Kathris the Haunted:** souls that reach him damage the whole raid; players ride something during the fight.
- **Anara Chillwind:** marks leave stars and voids; Starfall; a gravity well.
- **Elder Minderel:** can be frozen in ice, which makes him weak to fire.
- **Nythus the Dreambound:** the Emerald Dream drains him; he takes double damage once awake.
- **The Wild King:** a druid who broke his oath, up to a Wild God form; 7 spells.
- A raid quest sends players to kill the Wild King while Jereman guards Nythus.

**Loot** (UM):
- Raid drops disenchant into Malleable Essence of Nature.
- Tier 1 is a six-piece set per class. Shoulders, gloves, legs and boots are crafted ("Artisan's Tier", item level 61); head and chest are raid drops.
- Weapons and relics go up to item level 65.
- A developer says every boss has a rare chase item.
- Blizzard teased a legendary at Hyjal (MG).

## Onyxia's Lair (40 players, instance 249)

| Boss | Order | Final? | Encounter id | NPC id(s) | Source | Confidence |
|---|---|---|---|---|---|---|
| Onyxia | 1 | yes (only boss) | 1084 | 10184 | DM (`DungeonEncounter` row 1084 on map 249; achievements 684/64030 and statistic 1098 kill creature 10184); BLZ | high |

**Mechanics** (BLZ, the classic fight):
- Three phases. In phase 2 she flies and uses Fireball and Deep Breath, and whelps spawn from the side lairs. Phase 3 brings Bellowing Roar (fear) and lava eruptions.
- Stack fire resistance. Tank her facing away from the raid because of Flame Breath, Cleave and Tail Sweep.
- Nothing in the client or from Blizzard says the fight is reworked.

**Attunement:** the Drakefire Amulet, kept in your bags.
- Alliance chain: starts with Helendis Riverhorn in Burning Steppes, goes through BRD and Stormwind, and ends with General Drakkisath in UBRS.
- Horde chain: starts with Warlord Goretooth in Badlands, goes through LBRS, Thrall, Rexxar, Myranda the Hag and Emberstrife (Scryer, Somnus, Chronalis, Axtroz), and ends in UBRS.

**Loot:** the classic baseline only, listed in `docs/raid-loot/FOREVER_RAID_LOOT_2026-10-25.md`. Head of Onyxia (18422) starts the Rallying Cry quest. MG expects the rewards to change; check them on the first kill.

## Older boss lists that are now wrong (do not use)

- **"Deepscar Matriarch"** (WT, MG, WW, and many prep guides): the current client calls this boss **Chillhowl** (DM, UM).
- **Barrow Deeps order.** WT, MG and WW give: Deepscar, Khalith, Amethrax, Ravus and Darlissa, Tangleclaw, Well of Sorrow, Del'lynar, Sonya. The client's achievement order is: Chillhowl, Tangleclaw, Khalith, Well of Sorrow, Amethrax, Del'lynar, Ravus and Darlissa, Sonya. Neither is a confirmed kill order; both end with Sonya.
- **Hyjal final boss.**
  - WT lists Nythus last, and WW names Nythus as final.
  - The client gives the Wild King the only Hyjal kill statistic and a "Wild King Defeated" tracker, and the achievement lists him last.
  - The Wild King is the more likely final boss (MG and UM agree).
- **Name spellings:** "Elder Minderei" (WT) is "Elder Minderel" in the client; "Nythus the Dreadbound" (WT) is "Nythus the Dreambound".

## Repo differences

What the repo has today (read on 4 Dec 2026, at main f567e14a + the working tree):

1. **`src/services/raid-progress.ts:38`: `RAID_CATALOG` is `{}`.**
   - No raid, boss, encounter id or name is known to the bot.
   - Every Forever raid kill is therefore stored but kept off the public board until `/guilded-raidkills approve` (see `docs/RAID_LAUNCH_CHECKLIST_2026-12-09.md` step 6).
   - This is not wrong; it is empty. The ids above could fill it ahead of time, keyed by instance 3052 / 2981 / 249:
     - Barrow Deeps: the 8 encounter ids.
     - Hyjal Summit: at least the 6 confirmed ones (3339, 3340, 3342, 3345, 3347, 3348), plus 3349 for the Wild King.
     - Onyxia: 1084.
   - Caution: once a raid is in `RAID_CATALOG`, the bot **refuses** every encounter id of that raid that it does not list (`bossAllowed`). Filling Hyjal with only the 7 known ids would refuse kills of the other 6 bosses. Either fill Hyjal only after launch, or keep Hyjal out of the catalog and pre-approve through `RaidBossKnown` instead.
   - Onyxia (249 / 1084) and Barrow Deeps (all 8) could be listed now with fairly low risk, if a hotfix does not renumber them.
2. **`addon/Guilded/Modules/RaidProgress.lua:20`: `rp.KNOWN = {}`.** It is empty on purpose and records whatever `ENCOUNTER_END` sends, so it has no wrong data. It would also take the ids above.
3. **`src/services/raid-progress.ts:41-44` `DIFFICULTY_NAMES`** has a 20-player entry only under id 148 (the Classic ZG/AQ20 legacy difficulty). The client shows no difficulty for the new 20-player Hyjal (its `Map` row is missing). If Forever reports another id, for example 9 (40) or a new one, the board would show no difficulty name for Hyjal. Check the first real kill.
4. **`docs/plans/FOREVER_ACHIEVEMENTS.md:23`** says "Hyjal Summit (13 bosses), Barrow Deeps (8), Onyxia". This matches.
5. **`src/services/raid-presets.ts:15-17`** has sizes 10 / 20 / 40. This matches Blizzard.
6. **`addon/Guilded/Modules/Minimap.lua:36` and `Attunements.lua:18`** list all three raids as attunement presets. Per Blizzard, **only Onyxia's Lair needs an attunement** (the Drakefire Amulet); Barrow Deeps and Hyjal Summit have none. These are only presets, so this is not a bug, but "Barrow Deeps" and "Hyjal Summit" attunement entries mean nothing.
7. **`docs/raid-loot/FOREVER_RAID_LOOT_2026-10-25.md`** has no boss names for the two new raids. It still matches the current state: no loot tables until the first kills.
8. **No repo file has NPC ids, the Barrow Deeps / Hyjal instance ids (3052 / 2981), or Onyxia's encounter id 1084.** Nothing in the repo is a wrong guess; it is all missing.

## Update, 31 December 2026

- **Barrow Deeps 3488 is Umbrinoth**, the secret ninth boss (NPC 259913), first killed 15 December. Raise Sonya Darkhallow after her fight and she opens the way. The achievement counts eight bosses without him. Sources: [Wowhead](https://www.wowhead.com/forever/news/hidden-ninth-boss-discovered-in-barrow-deeps-raid-wow-forever-384247), [Warcraft Wiki](https://warcraft.wiki.gg/wiki/Barrow_Deeps_(instance)); id: Warcraft Logs links on [Talents Forever](https://talentsforever.com/raids/barrow-deeps) and the BigWigs and client ids quoted by [KwikTip](https://github.com/postblink/KwikTip/pull/15).
- **Hyjal Summit's thirteen ids run 3337 to 3349**: Bandalar 3337, Old Gloomlurker 3338, Time-Lost Battalion 3339, Sylvestris 3340, Anara Chillwind 3341, Elder Minderel 3342, Tracker Stillwind 3343, Ancient of Decay 3344, Gharalis 3345, Kathris 3346, Council of Thorns 3347, Nythus 3348, The Wild King 3349 (KwikTip; the same order as the client's list on [ForeverDB](https://foreverdb.net/dungeon/2981-hyjal-summit)).
- **Where sources disagree:** the client names four encounters otherwise: Torment of the Sayaad (Ravus and Darlissa), Sylvestris and Stormwraith (Sylvestris Dusksong), Priestess of the Eclipse (Anara Chillwind), The Restoration of Ala'ro (Elder Minderel). Guilded keeps the achievement's names, as guides and progress sites do. Krol'dok's last boss is Overseer Mugg in the client's encounter table and Overlord Mugg in its achievement; Guilded keeps Overseer.

The list below is of 4 December; the first two points are answered above.

## Still unknown

- **Encounter ids of 7 Hyjal bosses:** Bandalar, Ancient of Decay, Old Gloomlurker, Kathris, Anara Chillwind, Tracker Stillwind, and (only inferred, 3349) the Wild King. Ids 3343 and 3346 are wing-end bosses (Southern Peaks, Undergrove) with no boss name. The rest are probably in 3337-3350. Confirm from the first `ENCOUNTER_END` on 9 December.
- **Barrow Deeps encounter id 3488:** cut, hidden, or a ninth encounter?
- **Real kill order and wing layout** of both new raids; Barrow Deeps' three entrances may lead to different wings.
- **The difficulty id** each new raid reports, and whether Forever will have more than one difficulty.
- **Second and further NPC ids** of the multi-NPC encounters (Ravus and Darlissa, Council of Thorns, Time-Lost Battalion, Sylvestris with Stormwraith).
- **Mechanics:** none are confirmed for any new boss. The spell hints above come from client spell names only.
- **Loot tables:** no boss-specific loot is known for Barrow Deeps or Hyjal. Whether the Onyxia table changed from Classic is unknown.
- **Whether Blizzard renumbers or renames anything** in the 9 December hotfix (the Deepscar to Chillhowl rename shows that names still move).
- **Raids after 9 December:** spring 2027 (10 and 20 players), summer 2027 (one new raid plus one Classic revamp). Not named; the Scarlet Enclave is a candidate only.
