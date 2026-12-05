# Audit, track 2: leaderboards and scoring (3 December 2026)

Read-only audit. No code, data, git or deploy change; no production data read; the bot was not started and no test was run.
Sources: the repository, the live public pages of guildedwow.com (fetched 3 December) and public competitor pages.

Note on code versions: this checkout (`claude/expo-58-1-1`, 89a8e661) is behind `origin/main` by #1340. `public-levels.ts`,
`armory-outside.ts` and the duel proof rules were read from `origin/main`; line numbers for `public-levels.ts` are `origin/main`'s.
The live site already shows #1340's outside guilds. Not checked: whether Season 2 is activated, and the production settings
(`DUEL_INTEGRITY_CONFIG`, `DUEL_PAIR_WEIGHTS`, `RUN_INTEGRITY_CONFIG`).

## 1. What exists today

### Live numbers (3 December)

| Board | Seen live |
| --- | --- |
| Dungeons, Season 1 | 714 ranked players, 547 runs this season (30 rated this week), 115 guilds |
| Race to 60 | "5000 characters, 3712 at level 60, 161 guilds" |
| Duels | 6 counted duels, 6 ranked players |
| World PvP | 2 kills, 3 deaths this week; no battleground yet |
| Raids | Empty, "Raids open 9 December" |

Dungeons are the board that works. The top rows are mostly one guild (Quebec Gold, #1 in all four brackets).

### Boards and files

| Board | Page (`/forever/leaderboards/…`) | Main code |
| --- | --- | --- |
| Overview, characters, guilds, runs, dungeon pages, scoring | `/`, `dungeons/`, `characters/`, `guilds/`, `run/<id>`, `scoring/` | `src/services/public-leaderboard.ts` (2173 lines), `public-score.ts`, `dungeon-rating.ts`, `leaderboard-highlights.ts`, `guild-public-stats.ts` |
| Duel ladder (rating from 1000, level handicap, ranked from 1 duel) | `duels/` | `duel-global.ts`, `duel-rating.ts`, `duel-integrity.ts`, `duel-rules.ts` |
| PvP (world kills, battlegrounds, hot zones) | `pvp/` | `leaderboard-pvp.ts`, `world-pvp.ts` |
| Race to 60 | `levels/`; Discord board and Hall of Fame | `public-levels.ts`, `armory-outside.ts`, `race-board.ts` |
| Raid progress | `raids/` | `raid-progress.ts` |
| JSON feeds | `boards.json`, `guilds.json`, `summary.json`, `duels.json`, `levels.json` | same files |

Pages exist in English and French, with sitemaps, run cards, character cards and a player search at `/forever/players/`.

### Scoring and proof rules

- **Run score:** `200 × target / time`, 50 to 400; best N routes per bracket; boss skips are capped (`dungeon-boss-scoring.ts`).
- **Seasons:** Season 1 on current-v1 with leniency. Season 2 (9 December 23:00 UTC): owner decisions of 30 November (current-v1, scoring
  model 2 with 2 levels under and 3 over, party of 3 or more, boss lists for the endgame, 45-59 best 3, Season 3 on 27 January).
- **Run trust:** one report is enough, carried runs included; device runs are limited to 20 a day per PC (`run-trust.ts`). Impossible times
  are refused (`public-runs.ts` `checkPublicRun`); further checks run only if configured (`run-plausibility.ts`, `run-integrity-config.ts`).
- **Duels:** a device's own report needs the challenge and chain; carried duels count at once for members and proven devices (#1340).
- **Raids:** member uploads only, 40 % guild group, owner-approved bosses, voids (#1332).
- **Corrections:** `/setup boards` (officers), `/guilded-boards` (owner), `/lead raid-kills`, `/guilded-raidkills`.

## 2. Weaknesses, ranked by harm and effort

Effort: S = hours, M = a day or two, L = a week or more. The scoring and proof decisions of 30 November and 2 December are not reopened.
The 2 December findings on raid forgery and device duels are fixed (#1332, #1340) and are not repeated.

| # | Weakness | Harm | Effort | Evidence |
| --- | --- | --- | --- | --- |
| 1 | **Race to 60 shows almost no Guilded player.** Rows are sorted by level then name, cut at 5,000, and the HTML shows the first 500. Live: 497 of those 500 are "Armory" rows from guilds not on Guilded, 2 "reported", 1 confirmed. The Quebec Gold filter shows 27 characters (lowest level 55) of about 140 members, because the filter runs after the cut. No paging, no search, no links on names. The header counts are the capped numbers. `levels.json`: 2,000 rows, all level 60, 1,990 Armory. | High: the home guild and every leveller are missing from the board meant to attract them | S-M | `public-levels.ts:31`, `:83`, `:152`, `:159` |
| 2 | **The "How scores work" page will be wrong from 9 December.** It is built from the running season's rules but only knows the flat penalty and the boss rule. It never reads `rules.scoring`, so under model 2 it would say "costs 10% per level" and omit the party of 3, the under-level allowance and the shorter or longer target. | High on launch night: players are told rules that are not applied | S | `public-leaderboard.ts:2070-2096` (`:2084`); `dungeon-rating.ts:198-205` |
| 3 | **Season 2 is invisible on the public dungeon pages.** The overview says "Season 1 → ongoing"; neither it, the dungeon board nor the scoring page mentions 9 December, the new targets or the new brackets. Only the duel page does. The 6 November plan wanted targets public a week ahead (about 2 December). | High: no reason to return on 9 December; surprise "unranked" runs | S-M | live `/`, `dungeons/`, `scoring/`; `docs/DUNGEON_SEASON_2_PLAN.md` section 4 |
| 4 | **Guild "records" count runs that do not score, and boss-skip runs.** The scoring page says a time record needs a scoring run. The guild page and guild list take the shortest duration of any public run. Live: Quebec Gold's Blackrock Depths "Record" is 15:54 with 2 of 5 bosses (score 80, target 70:00). Dungeon-page records and "records broken" filter by score, but a skip run still scores, so it can hold those too. | Medium-high: the fastest time rewards skipping, which the boss rule was made to stop | S | `guild-public-stats.ts:81-95`; `public-leaderboard.ts:178-188`; `leaderboard-highlights.ts:41`, `:65` |
| 5 | **The raid board's empty state promises something that will not happen.** It says kills "appear here by themselves once your guild shares its runs". In fact nothing shows until the owner approves each boss (`RAID_CATALOG` is empty) and the upload comes from a signed-in member. | High on 9 December: guilds will think it is broken | S | `raid-progress.ts:36`, `:282`, `:412` |
| 6 | **One raid table for three very different raids.** 9 December opens Barrow Deeps (10), Hyjal Summit (20) and Onyxia's Lair (40). Guilds are ranked by distinct bosses across all of them; there is no per-raid view and no kill duration. | Medium: a 40-player guild and a 10-player group are not comparable | M | `raid-progress.ts:225` |
| 7 | **Raw ids and mixed languages on the guild page.** Live: "Monastère écarlate difficulty 0", "Scarlet Monastery 189:armory", two "189:cathedral" rows, "Blackrock Spire 229:lower"; PvP zones show "Map 2548". The page uses the uploader's dungeon name and the route key instead of `localDungeonName`. | Medium: looks broken on the most shared page | S | `guild-public-stats.ts:93`; `public-leaderboard.ts:1656`; `leaderboard-pvp.ts:41`, `:95` |
| 8 | **Duel and PvP boards are nearly empty and show leftovers.** 6 duels in 3 weeks; rows show a raw realm string ("CAMWOWUS2Realm2PvP") and test-looking names; the rules text reads "Counted duels are re-rated in date order: No rewards." (also in French). | Medium: empty, odd boards lower trust in the good one | S (text, realm); M (filling) | live `duels/`, `pvp/`; `duel-rules.ts:69`, `:76` |
| 9 | **Season 2 endgame boss lists are unverified.** Classic names, no Forever ids; a wrong required boss caps real full clears, and a later list change rescores runs. | Medium; known, needs a week-one check | S | `dungeon-bosses.ts:225` onward (`unverified: true`) |
| 10 | **Armory reads will be truncated silently.** The level board takes at most 20,000 server and 40,000 outside Armory rows with no order, and up to 1,500 outside guilds are tracked. | Medium later: whole guilds could drop out at random | S | `public-levels.ts:101`, `:103`; `armory-outside.ts` `OUTSIDE_LIMITS` |
| 11 | **Public pages are `no-store` and heavy.** Every view reaches the origin through the Worker, which was at 90 % of its free quota on 24 November (audit 2 December, web/ops #3). The level page is 223 KB (2.2 s on first load), the Quebec Gold guild page 169 KB. | Medium: a popular raid-week link can use up the quota that sync also needs | S | `web-layout.ts:59`; response headers |
| 12 | **A single modified addon can still set a time record.** This follows from the one-report rule (owner decision). The 400 cap bounds score; nothing bounds a record. Plausibility checks are off unless configured, and the pages carry no "single report" mark on records. | Low today, higher if the boards get popular | M | `run-trust.ts` `SINGLE_WITNESS`; `run-integrity-config.ts` `DEFAULT_CONFIG` (`limits: null`) |

## 3. Competitors

| Who | What they offer for WoW Forever | Better than us | We do better |
| --- | --- | --- | --- |
| [Raider.IO Forever](https://forever.raiderio.com/) | Character board by level then item level, class boards, population census (about 8.6 million characters), death map, character and guild pages, API, premium. It [announced](https://raiderio.com/news/759-new-raiderio-forever-features) **no dungeon or raid scores or rankings** for Forever, and added a duel tracker, journeys and clips in its desktop app | Scale and brand; level board with item level, region and ruleset filters and paging; duel tracker in a widely installed app | Dungeon scores, records, guild dungeon ranks, rules page, French |
| Warcraft Logs ([post on X](https://x.com/WarcraftLogs/status/2117767961482318221), seen in search only; its site refused the fetch) | Logs for Forever dungeons, **no dungeon rankings**; build and talent statistics | Fight-level detail; the place raiders will go for parses | Ranked dungeon seasons without combat logging; guild and Discord integration. Raid rankings for Forever: not confirmed either way |
| [RollForMe](https://rollforme.com/leaderboards) | Guild raid boards (kill time, success, mortality), loot tools, sign-ups; 6 Forever guilds listed | Per-raid speed and success measures, ready before 9 December | Far more Forever guilds and players; dungeons and PvP |
| [AOTC.gg](https://www.aotc.gg/forever/leaderboards) (search snippet; page returned 429) | Gear score, achievements, honorable kills, battleground K/D | Gear and honor boards from character data | Run-level history and parties |
| [forever-guilds](https://forever-guilds.web.app/) | Player and guild scores from Blizzard's API with published formulas, addon showing scores in game, Battle.net sign-in | Works with no addon; scores visible in game | Timed runs and duels, which the API does not give |
| [outof.games](https://outof.games/realms/forever/guilds/), [Realms Forever](https://realmsforever.com/guilds) | Guild census (members, average level, level 60s); Realms Forever publishes its [method](https://realmsforever.com/methodology) | Paging, sorting, whole-population coverage, stated method | Activity-based ranks |
| [pvpforeverwow](http://pvpforeverwow.com/guilds) (data did not load) | PvP ladder, battlegrounds, tournaments, own addon | PvP focus | Not comparable |
| [WoW Eternity](https://woweternity.com/forever/progress) | Raid race page, showing simulated data | Presentation ready for raid day | Real data only |
| [Hardcore](https://www.curseforge.com/wow/addons/hardcore), [Deathlog](https://www.curseforge.com/wow/addons/deathlog) | Addon-verified Hardcore boards (2.7 million downloads for Hardcore), peer-reported deaths | The addon is the proof and players accept it; verification status is part of the identity | Season scoring |

Not read: WoWProgress (403), ironforge.pro (empty page), Archon and the Warcraft Logs Forever site (403), classichc.net.

**Main conclusion:** the two large sites say they will not rank Forever dungeons. A trusted, readable dungeon season is Guilded's open ground.
Level and population boards are already covered by much larger sites, so Race to 60 should be about *our* players, not a second census.

## 4. Improvements proposed

### Before 9 December

| Size | Improvement | Why |
| --- | --- | --- |
| S | Scoring page: render model 2 (party size, under and over levels, adjusted target) from `rules.scoring`, with a test | Otherwise it states the wrong rules from 9 December (#2) |
| S | Add a "Season 2 starts 9 December" banner and a "what changes" section with the targets to the overview, dungeon and scoring pages, EN/FR | Gives a reason to return and avoids surprises (#3) |
| S | Race to 60: rank Guilded and linked guilds first (or default to them, with an "all guilds" tab), filter by guild before the cap, add paging and name search, link names | Turns an alphabetical Armory dump into our players' board (#1) |
| S | Records only from scoring runs with a full clear, on every page | Matches the published rule and stops skip records (#4) |
| S | Correct the raid empty state; on launch night approve bosses as soon as `/guilded-raidkills unknown` lists them | Prevents "the board is broken" (#5) |
| S | Canonical dungeon names and route labels on the guild page, name unknown zones, fix the duel sentence, hide raw realm strings | Cheap credibility (#7, #8) |

### December

| Size | Improvement | Why |
| --- | --- | --- |
| S | Week one of Season 2: check boss names with `season-rules-change.ts --kill-shares` and record the ids | Unverified lists can cap honest clears (#9) |
| M | Raid board per raid, with each guild's kill dates and fight length | The three raids differ in size; this is what RollForMe already shows (#6) |
| S | Cache public pages for 60 s at the Worker for visitors who are not signed in | Protects the quota that sync needs (#11) |
| S | Page the Armory reads, or build the level board from a stored summary | Avoids silent drop-outs (#10) |
| M | Mark records as "1 report" or "confirmed by N", and send implausibly fast records to officer review without dropping them | Keeps the one-report rule while showing its strength (#12) |
| M | Race to 60 with "reached 60 on" dates for Guilded characters (the Discord Hall of Fame already stores them) | A race needs an order of arrival |
| S | Hide or fold the PvP and duel cards on the overview until they have a minimum of activity | Leads with what is full |

### Q1 2027

| Size | Improvement | Why |
| --- | --- | --- |
| M | Season 3 (27 January) targets from Season 2 data, with a public page showing sample size per route | Moves targets from guesses to measured, openly |
| M | "My next improvement" on public character pages for Season 2 routes and a weekly "your guild moved" Discord card | Turns visits into a habit; the pieces exist (`public-guidance.ts`, the character page) |
| M | Embeddable guild widget or badge and a documented public API over the existing JSON feeds | Guild sites and streamers become the way in |
| L | Combine evidence: link a Warcraft Logs report to a run or kill as optional proof | Adds a "verified" tier without requiring it |
| L | Weekly dungeon featured route or affix-style challenge with its own board | Something no listed Forever competitor offers |

### Decisions for the owner

1. Race to 60 default: Guilded guilds first, or keep every guild mixed with a filter fixed?
2. Should a time record require a full clear (recommended)?
3. Raid board: one combined ranking, or one per raid (recommended)?
