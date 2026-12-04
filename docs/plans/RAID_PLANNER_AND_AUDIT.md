# Raid composition planner and raid audit view (plan, 4 December 2026)

Status: **plan only, nothing built.** It follows the per-raid boards (`src/services/raid-boards.ts`), which store each kill's
class and role counts (`RaidKill.composition`, addon 9.5.12+). Read with `docs/plans/RAID_BOSSES_RESEARCH_2026-12-04.md`.

## Goals

1. **Composition planner.** Before a raid night, an officer sees the signed-up group by class and role against a target make-up for
   the raid (10 / 20 / 40 players) and gets plain gaps: "1 more healer", "no Mage".
2. **Raid audit.** During or right before a raid, an officer sees, per player in the group, what is missing: an enchant on each gear
   slot, the agreed consumables (flasks or elixirs, food buff, weapon oils or stones), and fire resistance for Onyxia.

Both serve officers. Neither ranks players publicly. No automatic message goes out (the opt-in rule in `CLAUDE.md` holds).

## What exists to build on

- **Sign-ups:** `src/services/raid-signup-posts.ts`, `raid-roster.ts`, `mobile-raid-signup.ts`. Sign-ups carry class and role
  (#1355). Another session is upgrading sign-up posts and reminders now: the planner reads sign-ups and does not change them.
- **Raid presets:** `src/services/raid-presets.ts` gives sizes (Barrow Deeps 10, Hyjal Summit 20, Onyxia's Lair 40).
- **Kill compositions:** `RaidKill.composition`, `{ classes: { WARRIOR: 3 }, roles: { TANK: 2, HEALER: 6, DPS: 12 } }`. These are real
  groups that killed each boss, so they make a "what worked" reference.
- **Addon group reads:** `compat.groupMembers()` already gives class and role (`UnitClass`, `UnitGroupRolesAssigned`).

## Part 1: composition planner

### Data
- Add **no** table at first. Target make-ups are a constant per raid in `raid-presets.ts`, for example Barrow Deeps
  `{ TANK: 2, HEALER: 2, DPS: 6 }`. An officer override can come later as a `GuildSettings` JSON field (additive migration).
- "What worked": for each known boss, the median role counts of the stored member kills of public guilds, and of the officer's own
  guild. It is computed from `RaidKill.composition` at read time, with no new column.

### Views
- **Discord:** `/raid plan` on a scheduled raid. It is an ephemeral reply with the role counts against the target, the classes
  present and missing, and "kills of <boss> used on median: 2 tanks, 3 healers". It goes under `/raid`, not `/officer`, because
  `/officer` is at Discord's 4000-character limit (`tests/commands-shape.test.ts`).
- **Website:** a section of the existing raid planning page (`src/services/raid-planning-page.ts`), read-only.
- **Addon:** a later step. The Raids tab could show the same counts from the live group. It reads only the group, with no protected
  call.

### Rules
- Class buffs and utility (for example a Shaman per group, Druid Innervate, Warlock summons) are a short static list per class, shown
  as "missing" hints. It is not a score.
- The planner never blocks a sign-up and never moves anyone. It only counts.

## Part 2: raid audit view (enchants and consumables)

### What the client can tell us (to confirm on WoW Forever before building)
- **Enchants:** the item link of each equipped slot (`GetInventoryItemLink("player", slot)`) carries the enchant id. Reading
  another player's gear needs `NotifyInspect` plus `INSPECT_READY`. That is rate-limited and range-limited, and on Forever it may
  be a protected or refused call (see `docs/archive` taint notes and the "blocked action" history). **First step: a probe**
  (`/guilded probe inspect`, like `/guilded probe achievements`, #625) that records what Forever allows.
- **Consumables:** `UnitAura` / `C_UnitAuras` on group members works in range, without combat-log parsing. A flask, elixir, food or
  weapon buff is a known spell id list per expansion level. Keep it in a data file in the addon (`Data/RaidConsumables.lua`) with
  the ids confirmed on Forever.
- **Fire resistance (Onyxia):** `UnitResistance` works only for the player. The others need their own addon to report it.

### Design
- **Self report first.** Each member's addon checks **their own** gear and buffs: enchant ids from their own item links, auras on
  themselves, their own resistances. It sends a small summary on the guild addon channel through `ns.comm.send` (paced, under the
  255-byte limit, a new message kind, so the wire change is additive), when an officer asks with a ready check or a
  `/guilded audit` request. No inspect is needed, so there is no protected call and no range limit.
- Members without the addon show as "no addon" and are never "failing".
- **Officer view in game:** an "Audit" panel in the officer Raids tab: one row per group member, with columns for missing enchants
  (count, slot names in the tooltip), flask or elixir, food, weapon buff and, for Onyxia, fire resistance against a target. Data
  older than 10 minutes is greyed out.
- **Discord and website:** none at first. Audit data is a private raid-night tool. If uploaded later, the companion sends only the
  officer's last audit snapshot (an optional field, so older bots ignore it), and only officers can see it.

### Rules and limits
- Never shame publicly. No ranking, no card, no automatic chat line. An officer may copy a list to whisper.
- Keep the saved file small: the latest audit only, with no history.
- French goes in `Locale.lua` (ASCII escapes). Slot and buff names come from the game client (already localized).

## Order of work

1. Probe what Forever allows: inspect, aura reads on raid members, item links with enchant ids. Record the results in the research
   doc.
2. Planner in Discord (`/raid plan`) from sign-ups, with static targets per raid. It needs bot-only work and no client release.
3. "What worked" medians from `RaidKill.composition`, once real kills exist (after 9 December).
4. Addon self-report audit and the officer Audit panel. This needs an addon release, plus a Lua test for the message format and
   the 255-byte limit.
5. Optional: upload the officer's audit snapshot and add a private officer page.

## Open questions for the owner

- Target make-ups per raid: Guilded's defaults, or each guild sets its own from day one?
- Which consumables count as "expected" (flask, or elixirs too)? Should it differ per raid?
- Should a member be able to turn off sending their own audit summary (default on, per the on-by-default rule)?
