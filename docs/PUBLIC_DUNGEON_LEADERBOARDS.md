# Guilded Dungeons and the public leaderboards

Roadmap request 6 (`docs/ROADMAP_REQUESTS_PLAN_2026-10-18.md`). Builds on the website sign-in
(`docs/WEB_SIGNIN_AND_RECRUITMENT.md`).

## Guilded Dungeons (addon)

- `addon/GuildedDungeons/`: `Shim.lua` (what Guilded's Core.lua normally provides, with its own
  SavedVariables `GuildedDungeonsDB`), `Shared/*.lua` (exact copies of Guilded's Util, Compat,
  Locale, DungeonRoutes, Dungeon, RunResults and Scores), `Accepted.lua`, `Main.lua` (`/gdungeons`, `/gdg`).
- One source: edit the files in `addon/Guilded/`, then `npm run dungeons:sync`. The validator
  (`node addon/Guilded/validate-addon.mjs`, which also runs `addon/GuildedDungeons/validate-addon.mjs`)
  fails if a copy differs.
- With Guilded installed too (`## OptionalDeps: Guilded`, so it loads after), every shared module's
  `ns.moduleActive` check answers false: Guilded Dungeons records nothing and sends nothing, and
  Guilded counts the run. Both use the same addon-message protocol, so a party can mix them.
- `npm run dungeons:zip` builds `dist/GuildedDungeons-v<version>.zip` (also part of `release:prepare`).

## Personal accounts and uploads

- `/me/` → **Get a companion code**: a `P…` code (15 minutes, one use). The companion's usual
  Connect box takes it; the bot's pairing endpoint recognizes personal codes by their `P` and
  returns a personal credential (one active per account, only its SHA-256 stored).
- In personal mode the companion (Windows app or command line)
  reads `GuildedDungeons.lua` (or `Guilded.lua`), sends up to 50
  finished, not-yet-synced runs to `POST /api/v1/public-runs`, and writes
  `AddOns/GuildedDungeons/Accepted.lua` so the addon marks them as sent. No standings, no guild.
- **Trust checks** (`src/services/public-runs.ts`): the guild rules' `validateRun` (3 min to 4 h,
  no future times, recorder/reporter in the run, nobody twice); completed only; at most 30 days old;
  the uploader's character must be in the run; at least 45 s per boss killed, boss kills inside the
  run and 10 s apart. Party members share the addon's run id: an agreeing upload (time within 30 s,
  end within 5 min, 60% same party) adds a confirmation when it carries another player's report
  (`PublicRunUpload.reporters`: a personal upload is its character's report, a guild's copy its
  reporters' and recorder's, so a guild copy plus the same member's own upload count once); a
  disagreeing one marks the run DISPUTED and hides it. Players are matched by name; the realm only tells two apart when both
  copies name a different one ("Forever" and "WoW Forever" are one realm). Same uploader again = duplicate. Limits: 50
  runs per upload, 200 runs and 30 uploads an hour per account.
- **Ranking (7.4)**: accepted runs show as activity; a run is ranked by the guild seasons' own check
  (`dungeon-rating.ts` `bracketedVerdict`, through `public-score.ts` `rateRun`): automatic
  final-boss completion, route from boss kills inside the run, difficulty, party levels at start
  and end, and it counts for each player present 80% of it. Runs keep that evidence
  (`PublicRun.evidenceVersion` 1, `completedBy`, `encounters`, `PublicRunPlayer.minLevel`,
  `presentSec`). Rows uploaded before have `evidenceVersion` 0: the older route-and-levels check,
  labelled "older check" on the pages. Unranked scores show "–" with the reason on hover.
- **Season rules**: each official season freezes the public rules when it starts
  (`OfficialSeason.rules`, written by the 5-minute season job, `official-seasons.ts`
  `freezeSeasonRules`). Afterwards it only gains routes and brackets that did not exist (launch
  map IDs); existing targets, levels, best-N and the penalty change at the next season. A season
  that ended is never touched; the beta and "all time" use today's rules. Stores read every
  matching run (pages of 5,000), so no personal best is cut off by a row limit.
- **New full Guilded setups** share eligible completed dungeon runs by default. Only a genuinely new
  approved Guild record receives `publicDungeonRuns: true` and a `publicDungeonRunsSince` cutoff.
  Runs must have started at or after that cutoff; importing older saved runs does not publish them.
  Setup's welcome screen and checklist show the current state, public audience, cutoff and a
  note. Sharing is always on since 7 November 2026 (the off button and `share:false` were removed; the migration switched old off flags on). Only "Delete my data" removes a member.
- **Existing guilds keep their saved choice.** Existing true/false values, missing settings,
  resets, Lite admission records and other settings-creation paths are not automatically opted in.
  Approving an existing Lite record does not override its choice. The database default
  stays false. The additive nullable-column migration neither changes flags nor backfills data.
  A null cutoff on an existing explicitly enabled guild retains its previous 30-day eligibility.
- `/mod leaderboard share:true` explicitly enables sharing; on a guild with a setup cutoff it
  preserves that cutoff. On a legacy guild with no cutoff it includes eligible saved runs from
  the last 30 days. Re-enabling can publish eligible runs saved while sharing was off, within
  the same cutoff/30-day window; the command response states that window.
- The normal 15-minute publisher considers up to the newest 200 valid completed runs per guild
  within the last 30 days, through the same checks as uploader `guild:<id>`. It publishes all
  recorded party participants, including non-guild players: character names/realms, class, role,
  level, times, deaths and scores are visible to anyone on the public website. Turning sharing
  off stops new publication; it does not remove already public records or independent personal uploads.
- This application default requires deploying the reviewed bot code after its additive migration;
  a website-only update does not change it. Personal standalone uploads remain an explicit choice.

## Leaderboards

- `/leaderboards/`: dungeons with their record; `?dungeon=<instanceId>` ranks each character's
  best run, filtered by season (calendar quarter, e.g. `2026-Q4`, default the current one),
  level bracket (rules v6 `DEFAULT_DUNGEON_BRACKETS`, by the party's highest level), class, role
  and "confirmed by the party". `/leaderboards/character/<Name-Realm>`: best per dungeon and recent runs.
- Character pages (7.4, `src/services/public-guidance.ts`) also show:
  - **Score by role**: tank, healer and DPS scores, each from the runs played in that role only.
    They are never added together; runs with no recorded role count in the overall score only
    (the page says how many).
  - **Best next improvement** for the running season, in the bracket of the character's level
    (highest level seen): per route, the season target, the current best, whether it counts in
    best N, and the slowest clear that would add at least 5 points to the season score (or what
    is left below 400), with the exact gain and the route it would push out. Each scenario adds
    one hypothetical run and recomputes the whole best-N selection with `characterScores`, so it
    uses the same rounding and over-level penalty as real runs; the character's level is taken as
    the party's highest. A faster run on a route outside best N is said to add nothing until it
    beats the lowest counted route. The page labels these times as scenarios, not predictions.
- Migration `20261119110000_public_dungeons`: WebPairing, WebCompanionCredential, PublicRun,
  PublicRunPlayer, PublicRunUpload, `GuildSettings.publicDungeonRuns`.

## Owner setup

After the 7.0 sign-in setup: deploy the bot (migration) and `npm run worker:deploy` (new
`/api/v1/public-runs` route). Create a CurseForge project for Guilded Dungeons and upload the zip
when the real-client checks below pass.

## Test script

1. Install only Guilded Dungeons (unzip `dist/GuildedDungeons-v7.0.0.zip` into AddOns). `/gdg check`, then
   run a dungeon: `/gdg status` shows the timer; after the last boss `/gdg results`.
2. In the companion choose **Sign in with Discord** → **Public dungeon leaderboards only**,
   choose `WTF\Account\<ACCOUNT>\SavedVariables\GuildedDungeons.lua`, Save and start. Activity says
   "Public leaderboards: 1 new…". `/reload`: the run shows as sent.
3. https://guilded.kcaron.top/leaderboards/ lists the dungeon; open it, your character ranks; filters work.
4. A second player in the same run uploads too: the row shows ✔ 2 (information only: since 13 November 2026 one witness is enough for a run to count).
5. With Guilded and Guilded Dungeons both installed, `/gdg status` says Guilded records the run, and
   only Guilded's file gets the run.
6. In Quebec Gold: `/mod leaderboard share:true`; within 15 minutes recent guild runs appear.
