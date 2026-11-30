# Season 2 scoring analysis (30 November 2026)

Owner request: "start analysing scoring for season 2", so the decisions are made before activation (~2-7 December; Season 2 starts
9 December 2026 23:00 UTC). Analysis only: this document changes no code, rules or data. It was written from the repository (code,
docs, tests); **no production numbers were read**, so the share of runs that pass the stricter evidence is unknown here
(`/guilded-season season2-review` shows it).

## 1. What scores in Season 2 (as the code stands)

Season 2 is built by `season2Proposal` (`src/services/dungeon-season2.ts`) and stored by `/guilded-season season2-activate`.
Defaults: `evidence: current-v2`, boss rule **on**, scoring model 2 **off** (`src/commands/owner-season.ts:82-84`).

**Dungeons (the only season-scored activity)**

| Part | Season 1 today (current-v1, leniency 1) | Season 2 default (current-v2) |
| --- | --- | --- |
| Points per run | `200 x target / time`, 50 to 400 | same |
| Character score | best run per route, best N routes per bracket; each character (alt) is its own row | same |
| Brackets | 15-29 best 5, 30-44 best 5 (+ 45-59 and 60 if `season1-add-routes` was applied, 17 Nov decision) | 15-29 best 5 · 30-44 best 5 (adds Drowned City, Krol'dok) · **45-59 best 4 of 4** · **60 best 8 of 9** |
| Targets | design estimates | measured / blended / carried from Season 1 data (`proposeTarget`); all 45-60 routes are guesses with no data |
| Skipped bosses | boss rule only if `season-rules-change.ts --apply` was run (14 Nov plan) | on: a run that skips is capped at `200 x bosses killed / bosses` |
| Over level | 10% per level of the highest player, up to **6** levels | 10% per level, up to **3** levels; 4+ over = "Overlevel carry", nobody in the run scores |
| Under level | up to **3** levels below the band allowed | **0**: one player below the band makes the whole run "Below level range" |
| Presence | 50% of the run | 80%, and it must be **known** presence (`knownIntervals` in the per-player integrity block) |
| Evidence | final boss detected by the addon | also an observed first-combat start, a native boss checkpoint within 5 s of the end, the season window and the 72 h upload grace (`dungeon-integrity.ts`, `nativeCompletionReason`) |
| Single report / carried runs | one report counts | one report still counts. A carried run (addon-only player, `carried-runs.ts`) ranks only if the recorder's addon sent the 9.3.8+ presence proof (`ig`, `ns`, `q1..q5`); older addons' runs are unranked |
| Routes later | can be added mid-season (`addedRules`) | **cannot**: `addedRules` returns null for current-v2. Route list and targets are fixed at activation |

Scoring model 2 (`scoring_v2:true`, off by default) replaces the flat over-level percentage with a target priced at 5% per level
(over: shorter target, under: longer, floor 0.5x), widens the window to 6 over / 2 under, and leaves parties of fewer than 3 unranked.

**Other activities on the 9 December calendar** (`season-calendar.ts`):

- **Duels**: Elo-style rating from 1000, K 40/24/16, a level handicap of 20 points per level (capped at 5), nothing counts over 10
  levels apart (`duel-rating.ts`). Resets to 1000 at the Season 2 start. A player is ranked after **one** counted duel
  (`rankedDuels: 1`, `rankedOpponents: 1`). Guild ladder: two different members, 5 counted duels per pair per day, 25 per reporter.
  The weekly pair decay comes from `DUEL_PAIR_WEIGHTS`; when it is unset there is no decay.
- **Battlegrounds**: no rating; ranked by wins, then win rate, from self-reported games; rolls over with the season.
- **World PvP**: kills (honor line or the honorable-kills statistic), defends and calls, weekly caps (300 kills), season total from
  the raid week that holds the season start (so it includes about 32 hours before 23:00 UTC on 9 December).
- **Raids**: **no raid scoring and no attendance points.** The raid progress board ranks guilds by distinct bosses killed, needs 3
  guild members and 40% of the group, is not season-windowed, and `RAID_CATALOG` is empty (any raid kill is accepted, no names).
  `RAIDS_OPEN_AT` is 9 Dec 00:00 UTC, not the 23:00 UTC season start.
- **Community points**: in-game play feeds the community board (dungeons /5 with a 500 raw weekly bound, duels /3, battlegrounds /3,
  world PvP /3). That board follows the **monthly** community season, not the 9 December calendar.

## 2. Worked examples (v1 against v2)

Route: The Deadmines, target 40:00, band 17-26, 6 required bosses (Cookie is optional). Five players, everyone present, unless
stated. Season 2's Deadmines target may move with the data; 40:00 is kept so only the rules differ. Computed by hand from
`timeRating`, `bossAdjusted`, `penalized` and `bracketedVerdict`.

| Run | Season 1 (v1) | Season 2 default (v2) | Season 2 + scoring model 2 |
| --- | ---: | ---: | ---: |
| A. Full clear, all level 22, 36:00 | 222 | 222 | 222 |
| B. Final boss + 1 other (2/6), 20:00 | 400 (67 if the boss rule was applied to S1) | 67 | 67 |
| C. One player level 28 (2 over), full clear 30:00 | 267 - 20% = 214 | 214 | target 36:00 -> 240 |
| D. One player level 31 (5 over), full clear 25:00 | 320 - 50% = 160 | **unranked for all five** (carry) | target 30:00 -> 240 |
| E. One player level 15 (2 under), full clear 40:00 | 200 | **unranked for all five** (below range) | target 44:00 -> 220 |
| F. Duo, both level 26, full clear 30:00 | 267 | 267 | **unranked** (party too small) |
| G. Player who joined late, present 60% | scores | that player gets 0, the others score | same as v2 |
| H. Run recorded by an addon older than 9.3.8 (no integrity block) | scores | **unranked** ("Current-v2 evidence required") | same as v2 |
| I. Level 60 Blackrock Depths full clear 60:00 (target 70:00) | 233 if routes were added to S1, else not rated | 233 | 233 |
| J. Level 60 BRD rush to the Emperor, 25:00 | 400 | **400** (no boss list for BRD) | 400 |

Reading: v2 is much stricter on mixed-level groups (D, E) and old addons (H) than Season 1, and the boss rule does nothing on any
45-60 route (J).

## 3. Where it can be gamed or end up unfair

1. **Boss skips on the endgame routes.** `dungeon-bosses.ts` has boss lists for the 15-44 routes, Drowned City, Krol'dok and Alcaz
   only. Zul'Farrak, Maraudon, Sunken Temple, Blackrock Depths, both Blackrock Spires, the three Dire Maul wings, Scholomance and both
   Stratholme sides have none, so `bossTally` returns null and a rush to the last boss scores up to 400. This is exactly what the boss
   rule was built against, on the routes that will matter most after 9 December.
2. **Mixed-level groups lose everything (v2 default).** One player 1 level under the band, or 4 over, unranks the whole party.
   Guild groups often bring a friend a level or two off. Season 1 tolerated this (3 under, 6 over).
3. **Carries under scoring model 2.** The 5% per level price is a default, not a measurement (the 7 November read had 8 runs; the fit
   needs 30). With 6 levels over allowed, a level-32 player carrying a 17-26 Deadmines group only has to beat 70% of the target; a real
   carry is usually much faster, so the group scores high.
4. **Guessed targets fixed for the whole season.** Every 45-60 target is a design guess with no runs, and a current-v2 season cannot
   recalibrate or add routes. A target set too loose puts everyone at 400 (board flattens); too tight puts everyone near 50. Season 2
   has no end date until Season 3 is scheduled.
5. **Single-report runs and self-reported presence.** The owner's rule (one report counts, carried included) stands. The presence proof
   and boss kills come from the recorder's own addon; a modified addon can forge a fast run. The 400 cap bounds the gain per route;
   `findOutliers` is not used for scoring.
6. **Alts.** Each character is its own row by design (dungeons). On the duel guild ladder alts of one member cannot duel each other;
   on the global duel ladder alts on other accounts can, and win-trading is limited only by the pair cap and `DUEL_PAIR_WEIGHTS`
   (unknown in production). One duel is enough to be ranked.
7. **Small against big guilds.** Dungeon scores are per character, so guild size does not matter there. It does on the raid progress
   board (distinct bosses, self-reported group share) and gives more duel opponents. Battleground wins are self-reported.
8. **45-59 "best 4 of 4".** A character must clear every route of the bracket (including the guessed Alcaz Prison) to fill the score.

## 4. Missing or provisional before 9 December

- Boss lists for the 12 endgame routes (point 1). They are code, not frozen rules: adding them after the start rescores runs mid-season.
- Endgame final bosses are matched **by name only** (`Compat.lua:234-241`, no ids), never seen on a Forever client. If a name differs,
  those runs end ABANDONED. Dire Maul West has no French name. A full Stratholme run ends at the first last boss it meets.
- Blackmaw Hold and Shaper's Terrace have no map id: they cannot join Season 2 later.
- The v2 readiness share (runs carrying the stricter evidence) has not been read.
- `season2Proposal` drops `leniency`, so even `evidence: current-v1` gives Season 2 the strict window (80% presence, 3 over, 0 under).
- Carried records hold 5 players (`p1..p5`); a 10-player Upper Blackrock Spire carried run loses players 6-10.
- Raids: empty `RAID_CATALOG`, open time 00:00 UTC against the 23:00 UTC start, no season window on the progress board, no raid scoring.
- Docs are stale in places: `DUEL_SCORING_RESEARCH.md` still describes monthly duel seasons; `DUNGEON_SEASON_2_PLAN.md` says 45-59 is best 3.

## 5. Recommended changes (ranked)

| # | Change | Effort | Risk |
| --- | --- | --- | --- |
| 1 | **Add boss lists for the 12 endgame routes** before activation (Classic names plus journal ids where known; mark anything uncertain `optional`, so a wrong name cannot cap a full clear). Re-run `--kill-shares` after the first week and only then tighten. | Medium (data file + tests) | Medium: a wrong required boss caps real full clears; mitigated by marking doubtful bosses optional |
| 2 | **Keep mixed-level groups ranked**: activate with scoring model 2 for the 2-under window, but keep the over-level limit at 3 (so carries stay unranked) until the level price is measured. Needs one small code change (the model-2 window is fixed at 6 over). | Small | Low; tested path already exists |
| 3 | **Read the v2 readiness now** (`season2-review`). If under about 70% of ranked runs pass current-v2, activate on current-v1 and carry `leniency` into the Season 2 proposal (small fix) so v1 really means Season 1's window. | Owner: minutes; fix: small | Low |
| 4 | **Plan a short Season 2**: schedule Season 3 for late January at activation time (or allow forward-only recalibration of the "provisional, no data" routes in a running v2 season). The 45-60 targets are guesses that cannot move otherwise. | Small (calendar) / medium (recalibration path) | Low / medium |
| 5 | **Duels**: rank from 5 duels against 3 opponents, and confirm `DUEL_PAIR_WEIGHTS` is set in production. | Small | Low |
| 6 | **Hold suspicious runs, don't drop them**: a run under 40% of its target goes to the officer review list (`/officer dungeon flagged` already exists) instead of scoring 400 at once. Keeps the one-report rule. | Medium | Low |
| 7 | **45-59 best 3 of 4**, so one bugged or mistargeted route does not block the bracket. | Small (rules option) | Low |
| 8 | **Raids**: keep them unscored for Season 2; fill `RAID_CATALOG` from the first nights' kills; set `RAIDS_OPEN_AT` to the real opening; window the progress board by season. | Small | Low |
| 9 | Fix the stale docs (duel seasons, 45-59 best-N). | Small | None |

Owner preferences are kept: every change ships on by default and the one-report rule stays.

## 6. Owner decisions needed

1. Evidence policy: current-v2 (strict, default) or current-v1, after reading the readiness share.
2. Level window: strict v2 (0 under / 3 over), scoring model 2 as built (2 under / 6 over), or recommendation 2 (2 under / 3 over).
3. Party minimum under scoring model 2: 3 (built), or 1 (duos and solos keep ranking).
4. Boss lists for endgame routes: add before 9 December (recommended) or accept skip runs at up to 400 there.
5. Season 2 length: open-ended (today) or a planned Season 3 date to fix the guessed targets.
6. 45-59 best-N: 4 of 4 (built) or 3.
7. Duel ranking threshold: 1 duel (today) or 5 duels / 3 opponents.
8. Community board: keep the monthly season or follow the 9 December calendar.
9. Raids: no raid score in Season 2 (recommended), or attendance points / a raid progress score.

## 7. Owner decisions (30 November 2026) and what was built

| # | Decision | Built |
| --- | --- | --- |
| 1 | Evidence: current-v1 (Season 1's rule) | `season2-review` / `season2-activate` default to current-v1, and the proposal carries `leniency: 1` on current-v1 (50% presence) |
| 2 | Level window 2 under / 3 over | Scoring model 2 is on by default with `maxOver: 3` (`SCORING_V2`); 4+ over stays "Overlevel carry" |
| 3 | Party minimum 3 | Kept (`minParty: 3`); the addon's season detail panel now accepts the "Party too small" reason |
| 4 | Boss lists for the 12 endgame routes | `dungeon-bosses.ts`, `unverified` lists with Classic names; doubtful bosses optional; unknown kill names count toward required bosses |
| 5 | Season 3 in late January | Planned for **27 January 2027, 15:00 Pacific (23:00 UTC)**; the owner reminder now covers Season 3 (one season can wait to start, so it is scheduled after 9 December) |
| 6 | 45-59 best 3 of 4 | `SEASON2_BEST_COUNT` |
| 7 | Duels: keep 1 duel | No change; the stale duel docs are corrected |
| 8 | Community board: monthly | No change |
| 9 | Raids: no raid score | `RAIDS_OPEN_AT` moved to 23:00 UTC. `RAID_CATALOG` stays an empty placeholder until real ids are seen. The raid board is **not** windowed by season: raid progress is per raid tier, and Season 3 would reset it in the middle of the first tier, so that change was left out |

Not settled: the endgame boss names and the 45-60 final-boss names are Classic names never seen on a Forever client; check them with
`season-rules-change.ts --kill-shares` after the first week of Season 2 and replace them with recorded ids (a mid-season list change rescores runs).
