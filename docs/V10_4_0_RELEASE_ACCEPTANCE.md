# 10.4.0 release acceptance

Status: prepared 31 December 2026 (Kevin, 31 December 2026: "we need to release everything we are holding back today and do a polish round to make sure everything is perfect"). Merging this PR, the bot redeploy, the GitHub release, uploading to CurseForge and the Microsoft Store submission wait for the in-game checks below; Kevin allowed the release if they pass.

| Provider | State |
| --- | --- |
| GitHub | v10.4.0 to publish with every version's zips; site/releases.json to sign. |
| Installer | Companion changed (raid night check, supplies, group size, core raids #2025, stuck runs #2043): build the 10.4.0 installer. |
| CurseForge | Guilded, Guilded Dungeons, Guilded Duels 10.4.0: the `-forever`, `-classic-era`, `-classic-tbc`, `-classic-mists` and `-retail` files. Look at the project pages first: site/releases.json still points to 10.1.0 files there. |
| Microsoft Store | 10.4.0.0 (the companion changed). |
| Google Play | Not part of this release (the phone app ships on its own, #2059). |
| Bot | back up, deploy main head (ten migrations, additive except core_raids_private, which sets existing cores to members only); each server gets one "Guilded 10.4.0 is live" post. |

## Already checked

- The in-game tests of 27 and 28 December on Kevin's PC (docs/V10_4_0_TEST_PLAN.md): the main parts work, the six faults found on 27 December are fixed and seen working.
- The game check of 31 December on 7f0bdf04 (docs/V10_4_0_PC_STEPS.md): most checks passed, five faults found. All five are fixed in #2092, and its short re-check comes before this release.
- Every preview scene measured in English and French, at 90%, 100% and resized while open: nothing lies on anything (tests/lua/layout.test.ts, #2092).
- All 85 preview scenes looked at in French, and the pages new in this release in German and Spanish too (#2064). Drawn from the real code with `scripts/guilded-preview`, not seen in the game.

## Automatic (cloud)

- `npx tsc --noEmit -p .`, `npx eslint .`, `node addon/Guilded/validate-addon.mjs`, `npx vitest run`, the addon zips, the edition zips of all five versions and the Windows release artifact check: results in the PR's CI.

## Checks owed in game, before the release

The list the PC session follows, with what not to press: docs/V10_4_0_PC_STEPS.md.

One officer character on WoW Forever, WoW started from zero after the install.

| | Do this | It is right when |
|---|---|---|
| 1 | Play or click around for ten minutes with Discord sign-ups on a raid in the calendar | "Members are automatically invited to sign up for this event." never shows, and no "The game did not add ..." line comes in chat (#2060, #2064) |
| 2 | `/guilded`, then the Roster admin window, small and large | It covers neither the menu nor the page tabs (#2033) |
| 3 | `/guilded promote` with two long waiting groups open | Each group has its own "+N more" (#2033) |
| 4 | The group finder's Dungeons page, small window | The grey rules line stays clear of the first dungeon (#2033) |
| 5 | The Ready to promote button on one Initiate, only when it names that character alone; put the rank back after | The button waits, lights up again and ends at Member (#2016) |
| 6 | `/guilded supplies` with a raid in the next 7 days | Flasks and food show; + then - puts the number back (#1942) |
| 7 | `/guilded setup leader` | Four pages; the address copies; close without pressing Save, Add or Share (#1965) |
| 8 | `/guilded graveyard`, See an example, Close the example | The example fits, and the Guild menu has no Hardcore page on this character (#1967) |
| 9 | Guild, Standings | A table; the chosen player's row is lit; Next and Previous work; the Copy button is in view (#1979) |
| 10 | Out of any group: `/guilded sim start`, `/guilded bid start 10 Lionheart Helm`, a row's Award button twice, then `/guilded sim clear` before any `/reload` | Rows with their own button; the first press asks "Confirm?"; points go back after the clear (#1985) |
| 11 | Raids, Signups, for the maker of a private core raid in the next 14 days | The raid shows. If the calendar has no event for it yet, one is added and only the core is invited (#2025). **This sends real invites to the core**, so do it only when Kevin agrees |
| 12 | Answer a raid with "Tentative", `/reload`, look again, then set the answer back | The answer is still there right after the /reload (#2043) |

## Checks owed after the deploy

- `/health` ok, botVersion 10.4.0; one "Guilded 10.4.0 is live" post per server.

## Ship steps (after the game check passes)

Kevin, 31 December 2026, asked whether 10.4.0 may go out for everyone if the game check passes: "Yes, if it passes". In this order: merge the "Release 10.4.0" PR and wait for green CI on main; build the files; GitHub release v10.4.0; bot redeploy (its "is live" post links to that release); installer on the server and the mirror; website PR, signed; CurseForge; Microsoft Store 10.4.0.0. Each command: docs/V10_4_0_RELEASE_PC_STEPS.md.
