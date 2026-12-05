# Track 1: Guilded bot and Discord (audit of 3 December 2026, version 9.5.9)

Scope: `src/` (commands, cards, roles, raids, seasons, promotions, onboarding). Read-only: nothing changed except this file, the bot was not started, no production data read. The only live request to our own service was the public `/health` (version 9.5.9, `commands: ok`, `database: ok`) and two public pages.
Code read at the checkout's HEAD (includes merges up to #1341). Tests, `tsc` and lint were **not** run. Findings come from reading code; none was reproduced.

## 1. What exists today

**Size.** About 94,000 lines of TypeScript in `src/` (commands about 17,000), 197 Prisma models, 234 migrations, about 850 test files. 26 top-level commands (`src/commands/index.ts`); members are taught seven (`src/commands/help.ts`). English and French throughout; thrown errors are translated for members (`src/services/error-fr.ts`).

| Area | What is there | Where |
|---|---|---|
| Raids | Signup post with Tank / Healer / DPS / Maybe / Can't come / Late buttons, spec menu, melee/ranged caps, waitlist with core priority and DMs, signup deadline, weekly repeat with roll-over, seat presets, day-before nudge, one channel reminder, raid-night check card, voice attendance, EP proposal, report card, attendance seasons, Warcraft Logs, soft reserves, auctions | `commands/raid.ts`, `services/raid.ts`, `signup-embed.ts`, `raid-nudge.ts`, `reminders.ts` |
| Raid cores | Roster post with Apply, trials, per-core officer role, common Raider role, per-core loot rules and channels | `services/raid-core.ts`, `permissions.ts` |
| Events and calendar | Discord scheduled events, personal calendar (iCal), phone push, web raid plans | `scheduled-events.ts`, `personal-calendar.ts`, `raid-planning-page.ts` |
| Onboarding | Welcome in channel and/or DM with card, pinned "Start here" panel, optional rules gate, game-role menu (up to 25), checklist, one optional reminder | `services/onboarding.ts`, `housekeeping.ts` |
| Roles | Self-role button panels, rank roles synced from the in-game roster, nickname sync, Linked Roles | `commands/selfroles.ts`, `services/rank-roles.ts`, `linked-roles.ts` |
| Promotions | Rule (linked, 7 days, voice time), alts, main swaps, new members in the Alt rank, member self-check button, weekly officer list | `services/promotion.ts` |
| Seasons | Owner-run official calendar, frozen rules, review/activate for Season 2 (9 Dec 15:00 Pacific), owner DM reminder | `commands/owner-season.ts`, `official-seasons.ts`, `season2-reminder.ts` |
| Cards | About 30 card modules drawn with sharp, alt text built from the card, card-only posts with a text fallback, 8 MB cache | `services/score-card.ts`, `card-*.ts` |
| Delivery | Queued Discord jobs with leases, revisions and back-off | `services/discord-jobs.ts` |

**Status of the 2 December findings** (`AUDIT_2026-12-02_BOT.md`):

| # | Finding | Status today |
|---|---|---|
| 1 | Forged raid kills | Fixed in code (#1332); public board needs the owner to approve bosses |
| 3 | Fake duels from devices | Fixed in code (#1340, merged); deploy not checked |
| 5 | Hidden failures | Fixed (#1333); `/health` now reports the database, live |
| 2 | Any paired member can mark the roster as left | **Open** (rechecked) |
| 4 | Any paired member can write guild bank lines | **Open** (rechecked) |
| 7 | Auction bid races | **Open** (rechecked) |
| 10 | Rate limits on the full IPv6 address | **Partly open** (rechecked) |
| 9 | Backup loads whole tables | **Open** (rechecked); pruning list not rechecked |
| 6, 8 | Recovery, import growth | Not rechecked (operations is track 7) |
| - | Hourly jobs never run at start-up | **Open** (rechecked) |

## 2. Weaknesses, ranked by harm and effort

Effort: S under a day, M a few days, L more.

| # | Weakness | Harm | Effort | Evidence |
|---|---|---|---|---|
| 1 | **A raid signup needs a character saved first to show a class.** With `characterSignups` off (default), someone with no character gets no spec menu and no class on the post. With it on, their click ends at "add one with /character add or link one", a typed command with several fields. Raid week brings exactly these people. | High, 9 Dec | S-M | `commands/raid.ts:169-173`, `:688`; `commands/signup-character-picker.ts:12`; `services/signup-character.ts:7`; `commands/character.ts:33`; `schema.prisma:995` |
| 2 | **Any paired member's "complete" roster can mark everyone else as left.** Only ranks are gated on officers. Departures prompt officers to add do-not-invite, and rank roles act on departures. | High (trust, roles) | M | `services/guild-data.ts:109` vs `:251` |
| 3 | **Guild bank lines and contents are accepted from any paired member**, with no officer check at the call or in the service. | High (fake gold history, fake donor cards) | M | `companion-api.ts:1819`; `services/guild-bank.ts` |
| 4 | **Launch-night and Season 2 steps are manual and easy to miss.** `RAID_CATALOG` is empty, so the public raid board stays blank until `/guilded-raidkills approve`. Season 2 is scheduled only by the owner's command, and the documents disagree on when (2 Dec in `DUNGEON_SEASON_2_PLAN.md`, 5-7 Dec in `ROADMAP.md`). Some endgame routes still wait for map ids, which cannot be added once a v2 season starts. Whether Season 2 is already scheduled was **not checked**. | High, 9 Dec | S (owner) | `services/raid-progress.ts:29,36`; `services/dungeon-season2.ts:12`; `docs/DUNGEON_SEASON_2_PLAN.md` section 4 |
| 5 | **Two bids can both pass, or a bid can land after closing.** No row lock; auctions auto-close every 15 s. | Medium-high in raid week | S | `services/loot.ts:59`, `:90` |
| 6 | **Hourly jobs wait a full hour after every restart**: raid-night check, weekly report, daily recap, auto decay, game and onboarding reminders. Several deploys a day keep pushing them back, and a raid night check can be late or skipped. | Medium | S | `src/main.ts:670-699` |
| 7 | **Roles offer is thin next to role bots.** A self-role panel holds 5 buttons with no menu, descriptions or edit; WoW Forever has 9 classes. The onboarding menu is worded for games, with no class or raid role step. The refusal to non-officers is English even in French servers. | Medium | S-M | `commands/selfroles.ts:60`, `:65`; `wow-data.ts` `FOREVER_CLASSES` |
| 8 | **Rate limits still use the raw address** for sign-in starts, lockout and per-network upload caps. | Medium-low | S | `companion-api.ts:945`, `:1019`, `:1059` |
| 9 | **Discord's command size limit is now a design constraint.** `/officer`, `/lead` and `/mod` are at or near the limit, so new officer tools land in `/setup`, which officers will not guess. | Medium, grows | M | `commands/index.ts:112`, `:176` |
| 10 | **Reminders are one fixed channel ping per server.** No per-raid timing, no member opt-in DM, no temporary raid role or thread. | Medium-low | M | `services/reminders.ts:18` |
| 11 | **Guided setup does not use Discord's native Onboarding**, and the rules gate and join reminder are off by default, so a new server gets only a welcome message and panel. | Medium-low | M | `schema.prisma:1012-1020`; no onboarding API call in `src/` |
| 12 | **Backup memory grows with data** (each table loaded whole on a 560 MB heap). | Medium, later | M | `services/backup.ts:82` |
| 13 | **Cards fall back to text under a burst**: a third distinct render while two are running returns nothing. Queued posts retry or fall back; instant replies do not get the picture later. Not measured. | Low | S | `services/score-card.ts:424` |
| 14 | **A long unexpected error reaching the outer handler is shown as "Could not select the in-game guild"**, which sends people the wrong way. | Low | S | `src/main.ts:859` |
| 15 | **Very large files** (`public-leaderboard.ts` 2,173 lines, `companion-api.ts` 2,113, `main.ts` 1,317, `setup.ts` 1,296). | Low, steady | L | line counts |

## 3. Competitors

How much was verified: Apollo, Sesh, MEE6, Hootus and CoGM pages were read directly. Raid-Helper, WoWAudit and Carl-bot sites are script-only and gave no page text, so their rows rest on search summaries and are **less sure**. Prices are as seen today and may be promotions. No product literally called "Guildbot" or "Guild Hall" turned up (the 26 Nov gap audit also could not identify it), so the closest WoW guild bots are listed.

| Competitor | What it is | Does better than us | We do better |
|---|---|---|---|
| [Raid-Helper](https://raid-helper.dev/premium/) | The default Discord raid signup bot | Players pick class and spec on the signup itself, with templates per game ([listing](https://discord.fandom.com/wiki/Bot:Raid-Helper)); premium adds member reminders, recurring and mirrored events, temporary roles, custom templates | Waitlist with core priority, attendance, EP/GP and loot, in-game roster and addon sync, French; recurring raids free |
| [WoWAudit](https://wowaudit.com/) ([Forever site](https://forever.wowaudit.com/)) | Team spreadsheet and site | Gear and progress audit, sim-based wishlists, loot history from RCLootCouncil, attendance checked against Warcraft Logs (search summary only) | Lives in Discord and in game; promotions, onboarding, leaderboards, bank |
| [Hootus](https://hootus.dev/features) | Free WoW guild bot, waitlist | Signup click checked against the player's own character, DMs unsigned members 24 h before, drag-and-drop lineup with missing-role report, LFG board with temporary access. Page lists Classic and Retail, not Forever | Open now, Forever, addon data, seasons and boards |
| [CoGM](https://cogm.app/) | Guild bot and web dashboard, supports WoW Forever; free to 30 uploading members, Pro US$10 a month | Battle.net linking, "not linked" list with a DM button, party builder | DKP, loot, wishlists and bank that CoGM puts in Pro are free here |
| [Raidify](https://www.raidify.app/discord-bot), [OXM](https://oxm.gg/) | Forever raid managers (from page metadata) | Web composition planner; OXM adds boss assignments and talent/comp tools in many languages; Raidify has a public raid browser for pugs | Wider guild tooling and in-game addon |
| [Apollo](https://apollo.fyi/premium) | Event bot; free: 1 recurring event, 1 reminder; US$8 a month | Custom signup options, up to 5 reminders, roles given to attendees (paid) | WoW roles and specs, unlimited weekly raids free |
| [Sesh](https://sesh.fyi/premium) | Event bot; free events, threads, templates, personal reminders; US$6.99 a month billed yearly | Event threads, saved templates, personal reminders, Google Calendar sync | Waitlist, raid roles, attendance, loot |
| [MEE6](https://mee6.xyz/en/premium) | General server bot | Reaction roles, timed messages, levelling, a web dashboard | Guild-aware welcome and promotions; our role features are free |
| [Carl-bot](https://carl.gg/) | Roles and automation bot | Many more reaction-role options and a much higher pair limit (third-party figure: 250, unverified) | Role safety checks and WoW rank-driven roles |

## 4. Improvements proposed

**Small (before 9 December)**

| Proposal | Why |
|---|---|
| Class picker on the raid signup for anyone without a character (one select menu, saved as a reported character) | Removes the biggest raid-week drop-off and gives leaders a real composition (weakness 1) |
| Launch checklist posted to the owner: Season 2 scheduled, map ids, `/guilded-raidkills approve` on 9 Dec at night | Two public launches depend on remembering commands (4) |
| Lock the auction row in `placeBid` and `closeAuction` | First raid loot must not be disputed (5) |
| Run hourly jobs a few minutes after start, behind an overlap guard | Raid-night check survives deploys (6) |
| Departures and bank uploads from officers only (or hold and show the reporter), and refuse a large roster shrink | Stops one companion from stripping roles or rewriting gold history (2, 3); check addon-only guilds still sync |
| `networkKey()` at the three raw-address limits | Cheap hardening (8) |
| Honest fallback text in the outer error handler; French for the self-role refusal | Fewer wrong turns (14, 7) |

**Medium (December)**

| Proposal | Why |
|---|---|
| Self-role panels as a select menu (up to 25) with a one-click "class and raid role" preset, offered inside onboarding | Closes most of the gap with Carl-bot and MEE6 for a WoW guild (7) |
| "Remind me" button on a raid post (DM, member opt-in), plus optional second channel reminder | Raid-Helper and Apollo charge for this (10) |
| DM or one list of core members who have not signed, with an officer button | Matches Hootus; builds on the existing nudge |
| Optional temporary raid role and thread per raid, removed with the signup post | Common in event bots; useful for pugs (10) |
| Saved raid templates ("same as last week": time, caps, core, description) | Faster than typing `/lead create` options |
| Move officer tools behind buttons and menus in one officer panel instead of new subcommands | Ends the 4,000-character squeeze (9) |
| Page the backup and prune old rows | Avoids a repeat of the 9 November crash loop (12) |

**Large (Q1 2027)**

| Proposal | Why |
|---|---|
| Web composition planner on top of the existing raid planning page, filled from signups, with missing-role and buff check and boss assignments | The main thing Raidify, OXM, Hootus and CoGM show that we do not |
| Raid audit view: gear, attendance, wishlists and Warcraft Logs per raider (data mostly already stored) | WoWAudit's core value, once Forever raids produce data |
| Optional setup of Discord's native Onboarding from `/setup` (needs Manage Server and Manage Roles, and Discord's default-channel minimum) | New members choose roles before they see the server (11) |
| Split `main.ts` into a job registry and the API into a route table | Fixes the start-up and overlap class of bugs for good (15, 6) |

## Owner decisions needed

1. Class on signup: allow a self-declared character from the signup menu (recommended), or keep requiring `/character add`.
2. Roster and bank uploads: officers only, or accept from members but hold them for review (guilds without an officer companion would stop updating if officer-only).
3. Season 2 activation date, and whether it is already done.
