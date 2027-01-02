> **Start here:** the work queue is [docs/AI_HANDOFF.md](docs/AI_HANDOFF.md). Work only from its "Ready for Claude" section, top first; ROADMAP.md stays the release and status record.

> 10.5.1 (prepared 1 January 2027): companion: says when Guilded was removed from a Discord server and stops retrying (#2179); addon: runs carried for a player without the companion keep up to 24 boss kills (#2182); bot since 10.5.0 in the notes. Companion changed.
> 10.5.0 (1 January 2027): raid sign-up names what it replaces, raid night check matches full names (#2168), fair bench for officers (#2116), who runs which version (#2115), end times and any date for raids (#2089); companion: every WoW account by its characters, added with one click (#2169), who joined your group with the /invite line (#2164); bot since 10.4.0 in the notes. Companion changed.
> Older releases: [CHANGELOG.md](CHANGELOG.md), one entry per version (this list keeps the two newest only, to keep this file short).
> Current state, open work and owner to-dos: ROADMAP.md "Start here" (newest date). Only a release PR bumps the version (see "package.json's version has a live side effect" below).
> Cards: `src/services/score-card.ts` renders every share card (WoW theme, roster layout); `end-cards.ts` builds the raid and battleground cards; queued Discord messages store a card definition and draw it on delivery.
> Docs: `docs/` holds living guides and design notes plus the 8.3+ release records; point-in-time handoffs, audits and older release notes live in `docs/archive/` (`docs/archive/releases/` for release notes and evidence before 8.3). Archived docs are history, not current status.
> Latest owner authorization: ALL AVAILABLE TESTING NOW. Native/game testing is assigned to Claude; avoid concurrent desktop control.
> Release evidence: `docs/V<version>_RELEASE_ACCEPTANCE.md` and `_RELEASE_NOTES.md` per release (newest: 10.5.1); older ones in `docs/archive/`. Preserve published artifact bytes; never overwrite a published download.
> Keep the stored edition calendars unchanged ([EDITION_CALENDARS_2026-10-30.md](docs/archive/EDITION_CALENDARS_2026-10-30.md)); since the Forever-only removal nothing creates or edits other editions' calendars.
> No automatic messages/awards without configured opt-in. Exception (owner decision, 5 November 2026): the addon's guild-chat milestone announcements (levels, first dungeon clears, PvP and duel milestones) are ON by default for members, after a one-time local notice; members turn them off with `/guilded announce off`, and an officer's guild-wide off switch wins. Discord echoes of them stay opt-in per server. Second exception (owner decision, 6 November 2026): a member gets one Discord DM confirming which characters were linked after their first companion link (skipped quietly when DMs are closed). Third decision (owner, 6 November 2026): every new 8.5 feature is ON by default in every server, with officer and member off switches; see ROADMAP.md rule 5. Fourth exception (owner decision, 17 November 2026, "One DM each"): members whose website companion stopped on 9.3.7 (it left run-log.cjs out of its package and cannot update itself) get ONE Discord DM to run the 9.3.8 installer, never repeated, skipped quietly when DMs are closed, until 24 November (`src/services/companion-937-notice.ts`; `COMPANION_937_NOTICE` must be `on` to send, the default is a dry run that only logs, `=off` disables; members are found by the sync-health stalled-companion rule). Fifth decision (owner, 15 December 2026): the welcome follows the server's delivery choice. DM and BOTH send it by private message (a failed DM is logged with its code and falls back to the welcome channel); "post in channel" never DMs, because some servers do not want DMs. The welcome lists numbered first steps (games, rules, type your full character name in the invite channel or send it to the bot by DM). Linking a character that way is only for members with the server's World of Warcraft role (`src/services/wow-role.ts`); a DM name the server does not know yet is posted in the invite channel. The character link reminder (`src/services/link-reminder.ts`) is opt-in per server (`/config welcome link_reminder`, off by default): one DM, three days after joining, to a member with the World of Warcraft role and no linked character, only while the welcome goes by DM, never twice. Seventh decision (owner, 27 December 2026): a character whose first AND last name is exactly one member's Discord name is linked without asking, on by default (`/setup start` step 7, `GuildSettings.nameLinkEnabled`), and that member gets one DM naming it with a "Not mine" button; a first name alone still only asks (`src/services/character-autolink.ts`). Sixth decision (owner, 15 December 2026): Trash Pull is not out yet, so the Daily Dungeon Run stays off the Discord weekly report until `DAILY_RUN_IN_REPORTS=on`.

# Working on Guilded

Discord bot (`src/`) + WoW addon (`addon/Guilded/`) + companion uploader
(`companion/`, `companion-app/`), one product shipped together (they share a
version number). TypeScript/Node/Prisma/Postgres on the bot side, Lua on the
addon side. Full context: `docs/GETTING_STARTED.md` (setup), `docs/DEPLOY_ORACLE.md`
(how the live bot gets updated), `docs/CHARACTER_PAIRING_HANDOFF.md` (one
feature's design notes, as an example of this file's format for a specific
feature).

**Current status (1 January 2027): version 10.5.1, protocol 2.**
10.5.1 is prepared (1 January 2027: companion: says when Guilded was removed from a Discord server and stops retrying (#2179); addon: runs carried for a player without the companion keep up to 24 boss kills (#2182); bot since 10.5.0 in the notes; companion changed; notes docs/V10_5_1_RELEASE_NOTES.md). 10.5.0 is published (GitHub release v10.5.0, CurseForge approved, 1 January 2027: raid sign-up names what it replaces, raid night check matches full names (#2168), fair bench for officers (#2116), who runs which version (#2115), end times and any date for raids (#2089); companion: every WoW account by its characters, added with one click (#2169), who joined your group with the /invite line (#2164); bot since 10.4.0 in the notes; companion changed; notes docs/V10_5_0_RELEASE_NOTES.md). 10.4.0 is published (GitHub release v10.4.0, 31 December 2026: raid recap, supplies and raid night check (#1941, #1942, #1924), groups posted from the game (#1896, #1947), leader setup (#1965), Hardcore page (#1967), standings table and loot rows (#1979, #1985), private core raids in the addon (#2025), nothing stuck on the PC (#2043), no calendar popup (#2060), every screen cleaned up (#1931 to #1938, #1978, #2064); bot since 10.3.0 in the notes; companion changed; notes docs/V10_4_0_RELEASE_NOTES.md). 10.3.0 is published (GitHub release v10.3.0, 23 December 2026: the group finder linked across Discord, the phone app and the addon, #1872, #1876; Discord sync for every WoW version, #1851, #1854; Retail Mythic+ keystone runs, #1843; bot #1783, #1820, #1822, #1827, #1829, #1832, #1837, #1842, #1852, #1870, #1871; companion changed; notes docs/V10_3_0_RELEASE_NOTES.md). 10.2.0 is published (GitHub release v10.2.0, 22 December 2026) and was prepared on 22 December 2026 ( the addons in game on Classic Era, TBC Anniversary, Mists Classic and Retail, each with its own zip and CurseForge file, #1804, #1808, #1810, #1811, #1814; Forever 1.60.2 counts as Forever, #1803; bot #1806, #1807, #1809, #1819; Discord sync stays Forever only; notes docs/V10_2_0_RELEASE_NOTES.md). 10.1.2 was uploaded to CurseForge and the bot deployed on 22 December 2026 (check the GitHub release) and was prepared that day (Guild sub-tabs from the Dungeon board and no first-run login digest, #1798, found by the fresh-install test; bot #1784, #1789, #1790, #1794, #1797; companion unchanged; notes docs/V10_1_2_RELEASE_NOTES.md). 10.1.1 is published (GitHub release v10.1.1, CurseForge Guilded 10487878, bot deployed 21 December 2026 at 414184de) and was prepared on 20 December 2026 (the three alliance test fixes #1762, #1764, #1765, already live on the bot; GoldCandle other accounts in the companion, #1756; leaderboard timeouts, #1775; community points game ceiling, #1773; deleted-channel posts, #1771; Battle.net realms, #1769; kill-card paintings, #1770; GoldCandle 0.6.1 beside it; notes docs/V10_1_1_RELEASE_NOTES.md). 10.1.0 is published (GitHub release v10.1.0 is the latest, tag at be981516, the website download; CurseForge 10383077/10383078/10383079 approved 17 December; bot deployed 17 December 2026) and was prepared for 17 December 2026 (test and ship plan: docs/V10_1_0_TEST_AND_SHIP_PLAN.md; Discord status, #1734; `/guilded` anywhere, #1736; GoldCandle prices from the companion, #1738; Hardcore death cards, graveyard and longest-alive board, #1739; alliance raids for small guilds, #1737; plus 10.0.3, prepared 15 December 2026 and never shipped on its own: world PvP gank log and enemy list, #1701, #1708; raid cheers, #1703; no "No player named" after a guildmate logs off, #1710; the window's X in combat, #1712; Season 2 route targets on the run card, #1713; streamer mode, #1731; raid night shopping list, #1732; GoldCandle 0.5.2 beside it, #1690; companion Electron 45.7.0, #1694). 10.0.2 is published (GitHub release v10.0.2, tag at 1c18e993, the website download; CurseForge 10305589/10305591/10305592 and GoldCandle 0.5.0 10305596 in review; 14 December 2026: release posts in the announcements channel, #1684; companion Electron 45.6.1, #1561). 10.0.1 is published (GitHub release v10.0.1, tag at 979de16b, the website download; CurseForge 10300267/10300269/10300271 in review; 14 December 2026: one companion per PC and run cards that survive a bot restart, #1680; calendar hours in the server's time zone, #1679; outsiders' guilds on carried runs, #1676). 10.0.0 is published (GitHub release v10.0.0, tag at d63ed3ec, the website download; CurseForge 10283837/10283838/10283839 in review; 13 December 2026). Every earlier release, with its tag and store state, is in CHANGELOG.md and the `docs/V*_RELEASE_NOTES.md` / `docs/V*_RELEASE_ACCEPTANCE.md` pair of that version; live status and owner to-dos are in ROADMAP.md "Start here" (newest date first). Check each provider live before claiming status. WoW Forever launched 4 November 2026; its first raids opened 9 December.
The bot runs on the Always Free A1 Oracle VM (aarch64, 2 OCPU, 12 GB, `ubuntu@148.116.77.196`, moved from the 1 GB x86 VM on 4 December 2026: `docs/plans/BOT_MOVE_A1_2026-12-04.md`, which also has the rollback; prebuilt release tarballs are x86_64 only, so `deploy/update.sh` builds there). Production uses a self-hosted PostgreSQL 18 on a second Always Free Oracle VM ("Guilded-DB", private IP in the bot's VCN, moved from Aiven on 20 November 2026; nightly dumps on the bot server); Aiven and Neon settings are kept only as fallbacks.
Discord sync supports WoW Forever only (since 10.2.0 the addons also run in game on Classic Era, TBC Anniversary, Mists Classic and Retail: docs/plans/OTHER_WOW_VERSIONS.md). The other WoW editions were removed on 7 November 2026
(`docs/plans/FOREVER_ONLY_REMOVAL.md`); stored rows of other editions stay readable and new uploads from them are
refused (`assertForeverEdition` in `companion/game-edition.mjs`). Message earning covers accessible guild
channels/threads; officers inspect coverage with `/participation channels`
(`docs/PARTICIPATION_CHANNEL_COVERAGE_2026-10-28.md`). Loot-history import: `docs/LOOT_HISTORY_IMPORT.md`.
Battle.net developer-app setup: `docs/BATTLENET_SETUP.md`. Still-owed real-client checks are
listed under "Carried over" in `ROADMAP.md`. Use `npm run setup:check` to check a new owner's
configuration without starting the bot. Live deployment, final-commit CI and stable publication
remain separate gates. Do not bump the version incidentally.

Raid tools were removed from Guilded v6 and archived in
`docs/archive/raid-tools/README.md` for a future standalone addon. Preserve
SavedVariables. Standalone first-run work is tracked in
`docs/STANDALONE_ADDON_ROADMAP.md`.

This file is for whichever agent picks this repo up next — including a cloud
session with no access to this machine's local state. If you're running
somewhere that can't reach Neon or Discord and has no `.env.local`, that's
normal; see below.

## Before you consider anything done

Run these, always — `tsc` passing is not enough on its own:

```
npx tsc --noEmit -p .
npx vitest run
npx eslint .
node addon/Guilded/validate-addon.mjs
```

Without `.env.local` (cloud sandboxes), 9 bot test files fail to load on
`src/config.ts`'s environment check, not on a code error. Run the suite with
throwaway placeholders set in the shell only (never commit them):
`DISCORD_TOKEN=placeholder DISCORD_CLIENT_ID=123 DISCORD_GUILD_ID=456 DATABASE_URL=postgresql://u:p@localhost:5432/x npx vitest run`.

`tsc` is TypeScript 7 (installed as `@typescript/native`), but the `typescript` package is
the 6.0 API (`@typescript/typescript6`, CLI `tsc6`): 7.0 ships no compiler API, and
typescript-eslint and `tests/command-handler-coverage.test.ts` need one. Keep both
aliases until typescript-eslint accepts TypeScript 7.

Two failure modes only the test suite catches, not the type checker:

- **`/setup` and `/config` are merged into one Discord command**
  (`src/commands/index.ts`'s `MergedCommand`) that sits close to Discord's
  4000-character total-text limit across every subcommand/option/choice name
  and description combined. Adding text anywhere in `src/commands/setup.ts`
  or `src/commands/settings.ts` can push it over with no type error — only
  `tests/commands-shape.test.ts` ("keeps every command under Discord's size
  limit") catches it. If it fails, trim wording; don't just raise the limit.
- **French translations are enforced for specific files only.** Any new
  `tx(lang, "...")` / `T("...")` call in `src/commands/setup.ts`,
  `src/services/setup-status.ts`, `src/commands/craft-board.ts`,
  `src/commands/dungeon-group.ts`, `src/commands/poll.ts`,
  `src/services/raid-core.ts`, `src/commands/wcl.ts`,
  `src/services/dungeon-guide.ts`, `src/commands/group-alerts.ts` or
  `src/commands/faq.ts` needs a matching entry in `src/i18n-fr.ts`, or
  `tests/i18n-fr.test.ts` fails (the list is `SOURCES` in
  `scripts/i18n-keys.mjs`). In the addon, French lives in `Locale.lua`
  (accents as `\195\169`-style escapes: the validator rejects non-ASCII). Other files
  aren't checked (e.g. `src/commands/help.ts` keeps its own separate
  `en`/`fr` arrays, not `tx()`).
- **A version bump updates the "current" lines too.** `tests/current-version-docs.test.ts`
  fails until `README.md` ("Current version"), this file (status line and top history line),
  `ROADMAP.md` ("Current stage"), `CHANGELOG.md`, both addon `.toc` files and
  `companion-app/package.json` match `package.json`. Guides link "latest release" instead.

Older addons and companions must keep working: wire changes are additive only (optional fields, defaults, new message kinds), the support window is N-2 minor releases, and `tests/compat-guard.test.ts` fails if a `COMPANION_FEATURES` entry or a known wire field is removed or made required. Protocol constants and `MIN_COMPANION` live in `src/compat.ts`; the rules and how to add a fixture are in `docs/COMPAT_POLICY.md`.

Two sync sharp edges (see `docs/SYNC_SPEEDUPS_2026-10-15.md`):

- **The Lua test harness (fengari) has 32-bit integers; WoW's Lua uses doubles.** Arithmetic
  that passes 2^31 (hashes, sums of hashes) gives different answers in tests than in game.
  Keep such values small (LedgerSync.lua uses a 24-bit modulus).
- **The website's Cloudflare Worker (`worker/index.mjs`) forwards only the request headers it
  lists and gives up after 20 seconds.** A new header the bot needs must be added there (and
  the bot should cope without it until the Worker is redeployed); long polls stay at 12 s.
  Headers named `x-guilded-*` or `x-companion-*` pass through without a Worker change, except `x-guilded-origin`, which only the Worker may set.

Prisma 7 (see `docs/PRISMA_7_UPGRADE.md`):

- **The client is generated TypeScript in `src/generated/prisma/` (gitignored).** `npm install`
  and `npm run db:update` regenerate it; if it is missing, run `npx prisma generate`. Import
  from `src/generated/prisma/client.js`, never from `@prisma/client`.
- **Create clients only with `createPrismaClient()` from `src/database.ts`.** Prisma 7 needs the
  node-postgres adapter, and `poolSettings()` translates `DATABASE_URL`'s Prisma 6 parameters
  (pool size, timeouts, the Aiven CA in `sslcert`) that node-postgres would misread. The CLI
  reads the URL from `prisma.config.ts`.

Character links (linking audit T3, 10 November 2026; `src/services/character-move.ts`):

- **Unlink detaches, it does not delete.** An unlinked character keeps its row and history under the
  server's hidden holding member (`detached-<guildId>`, LEFT, isTest) with `detachedAt` set.
  `createPrismaClient()` hides those rows from every `character` list, search and count; a query that
  must see them names `detachedAt` in its `where` (`DETACHED`, `WITH_DETACHED`). Lookups by id and
  nested reads through other tables are not filtered. Test fakes do not have this filter.
- **Never change `Character.memberId` by hand.** Use `moveCharacter(tx, id, toMemberId, reason)`: it
  keeps the id, hands over the main flag, records the proof (`linkEvidence`: named < companion <
  heard < officer) and updates both members' verify claims. New characters go through
  `guildService.addCharacter` or `createSelfCharacter`, which bring a detached row back.

## No database or Discord access from here

Cloud sandboxes may not reach the production database or Discord and may have no
`.env.local` (gitignored; contains credentials). Check actual local access
without printing secrets; retained Neon settings do not identify production.
Consequences:

- **Migrations are hand-written, not generated.** Don't run
  `prisma migrate dev` (needs a reachable database). Instead, add a field to
  `prisma/schema.prisma`, then hand-write
  `prisma/migrations/<YYYYMMDDHHMMSS>_<name>/migration.sql` with plain
  `ALTER TABLE` statements, using the next chronological timestamp after the
  most recent migration folder. Run `npx prisma generate` afterward so the
  TypeScript client matches (this works offline).
- **Never invent or commit a secret** to make something "work" locally —
  hardcoded tokens, a committed `.env`, a fallback credential in code. If a
  task seems to need real credentials, it needs a human with access, not a
  workaround.
- **Privileged intents break the login.** The bot asks for Message Content
  only when `MESSAGE_CONTENT_INTENT=true` (answer channel, 5.0). Never make
  a new privileged intent unconditional: if the Developer Portal switch is
  off, Discord refuses the login and the live bot stays down.
- **Never suggest running the bot itself** (`npm run dev`, `start-bot.bat`)
  from an agent session. If a real bot is already live on Oracle, a second
  instance with the same token answers every Discord command twice. Verify
  behavior through the test suite and, where relevant, the Lua test harness
  (`tests/lua/`, fengari — fully offline, no external dependencies), not by
  starting a live bot.

## Deployment and the local Claude handoff

The owner requested a one-prompt update using Claude in their local VS Code checkout.
Follow `docs/V5_0_RELEASE_HANDOFF.md` in order. Cloud sessions lack the existing Oracle SSH key;
do not request or invent it. A local agent on the owner's PC may use the already configured
key and deployment script after tests, CI, ledger preflight and backup succeed. The owner
has authorized the mechanical update work. Preserve local changes and SavedVariables.
Never start a second bot. The 25 October release decision waived unavailable
prelaunch game checks for 7.3.2; retain them as pending post-release acceptance.

Use `npm run release:prepare` for a complete build/check. The new migration refuses duplicate
ledger source refs; `npm run release:ledger-check` diagnoses them without changing data.
The shared upload token is retired: companions authenticate with personal pairing credentials.
Never reintroduce a global-token write bypass to make an old companion appear compatible.

## `package.json`'s version has a live side effect

`src/services/version-announce.ts` posts a one-time "Guilded was updated to
vX.Y.Z" notice to every guild's bot-guide channel the first time the running
version differs from what that guild was last told (checked once per bot
startup, in `src/main.ts`'s `ClientReady` handler). Don't bump the version
number incidentally (e.g. as a side effect of a dependency update) — treat it
as a real, user-facing announcement trigger, not a housekeeping field.

## Bug reports ("fix the bugs")

Members of every guild report with `/report bug` (optional screenshot) and get a short reference
such as `K3X9QZ2A`; the bot's own failures are saved the same way. They reach the developer
live in `ERROR_LOG_CHANNEL_ID` and are collected by `npm run bugs` (on the owner's PC, which
has `.env.local`): it writes `bug-inbox.md` (gitignored, holds Discord IDs: never commit or
paste it publicly) with open reports and errors grouped by cause. Work from that file, fix
through a pull request, then `npm run bugs -- resolve REF [REF...] --note "what changed"`.

## Where things live (for a fresh session)

- **WoW Forever only** — the other WoW editions are removed (`docs/plans/FOREVER_ONLY_REMOVAL.md`). `companion/active-games.mjs` (PoE2 community and tracking) still decides what members see of PoE2; hidden is never deleted (`docs/FOREVER_ONLY_FOCUS.md`).
- `src/commands/` — one file per Discord slash command; `src/commands/index.ts`
  registers them and merges a few into parents (see `MergedCommand` above).
- `src/services/` — business logic, called by commands and by scheduled jobs
  in `src/main.ts`.
- `src/services/private-reply-cleanup.ts` — removes every private ("Only you can see this") reply a few minutes after its
  last use; a new command needs nothing. Call `keepPrivateReply(interaction)` before an answer that is shown only once.
- `src/setup-names.ts` — the single source of truth for every channel
  `/setup` can create (name/topic in English and French, permissions,
  category). Adding a new bot-managed channel starts here.
- `companion/` — the Node/CLI half of the uploader (also embedded in
  `companion-app/`, the Electron desktop app); `companion/engine.mjs` is the
  shared logic both use.
- `mobile/` — the Expo app for iPhone and Android (`mobile/README.md`). Public
  leaderboards, plus the companion sign-in for characters, reserves, wishlist,
  raids and on-device reminders. Store identifiers stay in `mobile/app.json`.
  It does not bump the shared product version.
- The companion is **Windows only** (Microsoft Store first, unsigned GitHub download as fallback; guidance everywhere is Store-first). The browser/online companion was removed: `/companion/` is a static download page on the site (`site/pages/companion*.md`), the Worker and bot redirect old `/companion/<asset>` paths to it, and `companion-app/renderer/ui-bundle.js` is built by `npm run companion:build` for the Electron UI only.
- `addon/Guilded/Util.lua` — loaded first: shared helpers (`ns.util`) and the paced
  addon-message queue (`ns.comm`). Every module sends through `ns.comm.send`; the validator
  fails a module that calls `SendAddonMessage` directly.
- `addon/Guilded/` — the WoW Lua addon; `tests/lua/` runs the real `.lua`
  files against a mocked game client (fengari), not a JS reimplementation.

## Website deployments

Main merges trigger Cloudflare site builds/deploys, but no installer or bot release. Never deploy
unrelated unaccepted backend changes to ship styling. History of the October redesign rollout:
`docs/archive/WEBSITE_AND_COMPANION_HANDOFF_2026_10_19.md`.
