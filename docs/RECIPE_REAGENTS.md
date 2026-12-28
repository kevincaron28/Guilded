# Recipe reagents (shipped with the addon)

The Crafting tab shows what every recipe needs (have/need from your bags) as soon as you pick it, with no need to open the
profession window first. The list is code, not saved data: `addon/Guilded/Data/Reagents.lua`, generated from files you can edit.

## How it works in game
- `ns.recipes.matsFor(key)` (Modules/Recipes.lua) answers for a recipe key: an item id, or minus the spell id for an enchant (the
  key Recipes.lua already stores).
- **Your own profession scan wins.** When you open a profession window, what the game lists for a recipe is saved and used from then
  on. WoW Forever may change a recipe, and the game is the truth.
- A scan that **differs** from the shipped list, or a recipe the list lacks, is noted once per recipe and session in `/guilded diag`
  (kind `RECIPES`, never printed in chat). Send those lines to whoever maintains `data/recipes/` and they become one CSV line.
- An empty reading never replaces known reagents.
- Names: `GetItemInfo(id)` in the player's language, the English name from the data only while the game has not cached the item.
- Used by the Crafting tab detail pane and shopping list, and by `/guilded recipes mats`.
- Not done: relaying learned reagents between guildmates. The shipped list plus each member's own scan already cover it.

## Where the data comes from
`scripts/extract-recipes.mjs` reads the WoW Forever client's own tables (SkillLineAbility, SpellEffect, SpellReagents, SpellName,
ItemSparse) from the DB2 exports wago.tools publishes per build (product `wowf`, the 1.60.x client). Ids, counts and names are facts
about the game, derived from the game's data; nothing is copied from a third-party recipe database. The first extraction
(build 1.60.1.71037, 22 Nov 2026) gave 2502 recipes: Alchemy 192, Blacksmithing 506, Cooking 132, Enchanting 261, Engineering 274,
First Aid 32, Leatherworking 590, Mining (smelting) 18, Poisons 26, Tailoring 471. 139 profession abilities were skipped because
they make no item and enchant nothing (skill and tool spells). When two spells make the same item the older spell is kept.
The extraction of 11 Dec 2026 (build 1.60.1.71346) gives 2512 recipes: WoW Forever added three crafts to each gathering skill
(Fishing: Fish Bowl, Fishing Rack, Fishing Hut; Herbalism: Incense Candle, Greenhouse, Seed Hybridizer; Skinning: Camp Chair,
Field Guide, Trapper's Workbench), Centaur Hoofwarmers (Leatherworking) is new, and four recipes changed reagents (Pincer Bites,
Skywall Souffle, SAF-T Tabs, SAF-T Copper Bomb). `recipes.csv` also has `yellow` and `grey`, the skill where a recipe turns yellow
and grey. The skill that learns a recipe is not in the client tables (trainers are server data), so it is not there.

**Hotfixes.** Blizzard also changes recipes between builds, and a build's own tables don't show it. On 8 December 2026 191 recipes
changed, most of them sold for reputation and nearly all cheaper (Tailoring 101, Leatherworking 35, Blacksmithing 32, Enchanting 18,
Engineering 5), and on 11 December 26 Alchemy recipes. The extractor now asks wago.tools for the tables with hotfixes applied
(`useHotfixes=1`). On 26 December the 217 recipes were corrected without a new extraction: 207 from the hotfixed tables that
Trading-Wow keeps in `src/data/recipes.json` (build 1.60.1.71427; every other recipe that file has already matched), and 10 enchants
it leaves out from the list of changes wow.gg published. Blizzard's notes give the amounts of the Alchemy recipes. Only reagents
changed: how many a craft makes and the yellow and grey skills stay. Not checked against the hotfixed tables: the other 170
enchants, 26 Poisons and 3 Engineering tinkers, which that file leaves out (no published change names them). Build 71427 also has six recipes this list lacks (they make items 266144 to 266147, 266149
and 266150): the next extraction adds them.

Dungeons: `npm run dungeons:extract` writes `data/dungeons/encounters.csv` (every dungeon and raid of the client with its boss
encounter ids, from Map and DungeonEncounter). `tests/dungeon-encounters-data.test.ts` fails when a boss list in
`src/services/dungeon-bosses.ts` misses a boss or id the client has, or when an addon final-boss id is not a list's final boss.
Loot tables are server data and are not in the client; The Barrow Deeps and Hyjal Summit encounters are hidden in this build.

## Files in `data/recipes/`
| File | What it is |
| --- | --- |
| `recipes.csv` | One line per recipe: `key,profession,spell,count,name,reagents,reagent_names`. Written by the extractor. |
| `overrides.csv` | Your own lines, same columns. Survives a re-extraction. |
| `items.csv` | `id,name`: English reagent names (fallback only). Written by the extractor. |
| `items-extra.csv` | Optional `id,name` for reagents only your overrides use. |
| `SOURCE.txt` | Build and counts of the last extraction. |

`reagents` is `itemId:count;itemId:count` (1 to 8). `count` is how many one craft makes. `reagent_names` is only for reading and is
ignored. Lines starting with `#` in overrides.csv are comments.

## Add or fix a recipe (one line)
1. Open `data/recipes/overrides.csv` and add a line. A line with the **same key** replaces that recipe, a **new key** adds one:
   `key,profession,spell,count,name,reagents,reagent_names`
   `2454,Alchemy,2329,1,Elixir of Minor Strength,2449:2;765:1;3371:1,` (an example: makes the recipe need 2 Earthroot)
2. To remove a recipe, write its key with profession `-`: `2454,-,,,,`.
3. `npm run reagents:build` writes `addon/Guilded/Data/Reagents.lua` (it refuses a malformed line and names the file and line).
4. `npx vitest run tests/reagents-data.test.ts tests/lua/recipe-reagents.test.ts`, then commit the CSV and the generated file.
   `tests/reagents-data.test.ts` fails when `Reagents.lua` is not what the CSV files give.

## After a WoW Forever update
1. `npm run reagents:extract` (latest `wowf` build) or `node scripts/extract-recipes.mjs --build <version>`. Needs network.
2. `git diff data/recipes/` shows exactly which recipes changed. Fix anything wrong with a line in `overrides.csv`.
3. `npm run reagents:build`, run the tests, open a PR. A new reagent without a name gets "item <id>" until the game caches it:
   add it to `items-extra.csv` if you want a fallback.

## Full extraction, ready to run (GL6, waiting since 27 December 2026)
Needs a computer that reaches wago.tools, Node 22 and a clean checkout of main. On Kevin's PC: only on Kevin's yes and while Kevin isn't playing.
It reads six public tables and changes files in the checkout only, nothing in the game. Run from the repository folder, one at a time:

```
git switch -c claude/recipes-full-extraction origin/main
npm ci
npm run reagents:extract
npm run reagents:catalog
git diff --stat data/recipes/
npm run reagents:build
npm run goldcandle:recipes
npx vitest run tests/reagents-data.test.ts tests/lua/recipe-reagents.test.ts tests/lua/goldcandle.test.ts
```

Look at `git diff data/recipes/recipes.csv` before going on:
- the six new recipes are there (they make items 266144 to 266147, 266149 and 266150);
- no recipe of 26 December goes back to its old amounts. If many of those 217 do, the hotfixes were not applied: stop, keep nothing;
- any change among the 170 enchants, 26 Poisons and 3 tinkers is what this run is for: list them in the pull request;
- `data/recipes/SOURCE.txt` names the build that was read. If it is a 1.60.2 build, say so in the pull request, because players
  on 1.60.1 get those amounts too.

Then commit `data/recipes/`, `addon/Guilded/Data/Reagents.lua` and `addon/GoldCandle/Data/Recipes.lua`, and open a pull request. Merging it is
Kevin's call.

## Checks owed in game
Open Crafting, pick a recipe you have never opened a window for (the reagents appear with have/need). Open its profession window,
pick the same recipe again: the reagents stay or update. `/guilded diag` lists any `RECIPES` difference.
