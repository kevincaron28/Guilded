# Live dungeon finder, stage 1: phone and Discord go live (22 December 2026)

Kevin's go: "Start dungeon finder" (22 December 2026), on the plan "Guilded app: feature audit and live dungeon finder plan"
(17 December 2026, Claude Doc). Stage 1 of four; stage 2 is the realm board (on for every server with an officer off switch,
Kevin's choice of 17 December), stage 3 the companion invite helper, stage 4 the addon Groups page.

The bot stays the single source of truth: every listing is a `DungeonGroup` row; the phone and Discord are two views of it.
Every wire change is additive: older phones, addons and companions keep working.

## What this stage ships

| Part | Where |
| --- | --- |
| Live list: `GET /api/v1/me/groups` answers `etag`; `?since=<etag>&wait=<s>` (12 s at most) waits for the next change of the guild's groups and answers `{ unchanged: true, etag }` when nothing changed | `src/mobile-v1/group-finder.ts`, `src/services/finder-events.ts` |
| Only groups you can join: region and ruleset (`sameRealm` rules, plus the ruleset a member gave), faction (from the race), Hardcore (a living `HardcoreCharacter`), level, a free seat for a role the class plays. Unknown facts never hide a group. My own groups and the ones I am in always show | `src/services/finder-fit.ts`, `mobile-groups.ts` (`fits`, `unfit`) |
| The phone refuses a join with a character that cannot join (message in English and French); a member already in the group may always change role | `joinGroupFor` |
| The gap: a character whose realm does not say its ruleset is asked once ("Which ruleset is Lebowski on?"), saved on `Character.ruleset` | `POST /api/v1/me/groups/ruleset` |
| Scores beside each player: timing rating (season rating, and the named dungeon's points) and role grade for the role they joined as, from Guilded's own uploads; cached five minutes per guild | `src/services/finder-scores.ts`; phone, and the Discord post (`⏱` and `★`) |
| New optional listing fields: dungeon (name and rating key from the title), the leader's character, its ruleset, faction and Hardcore, minimum rating and role grade (shown, never enforced on guildmates), voice optional | migration `20270513100000_dungeon_finder_live` |
| Four pushes, each a switch in Me > Notifications, on by default: someone joined my group, a spot opened for me, my group is full, a new group fits my saved filter ("Notify me of new groups like these" in Groups > Filters) | `finder-events.ts`, `mobile-alerts.ts` (`kind: "group"`), `POST /api/v1/me/groups/filter` |
| Phone screen: "Playing as", filters (dungeon word, role needed, minimum rating and role grade), "Your guild" heading and Guild badge, the leader's wishes, live updates | `mobile/src/v1/groups/` |

Visibility is `GUILD` for every listing until stage 2; the field exists so stage 2 needs no migration. The Discord form does not
set the new fields yet (the phone does); Discord buttons keep their rules.

## Left for later stages, on purpose

- Realm board, apply and accept, block and report (stage 2). The "Guild only" chip comes with it: until then every group is a guild group.
- Companion invite helper (stage 3), addon Groups page and the native Group Finder probe (stage 4).
- Audit items 2, 3 and 4 (run detail, Hardcore death cards, raid shopping list on the phone) ride along as their own small PRs.

## Release

Bot deploy with the migration (after a backup), then phone 1.3.0 on Play. Both wait for Kevin's typed OK.
