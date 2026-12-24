# Trash Pull release roadmap (23 December 2026)

The release plan for Trash Pull's phone game, written down on 23 December 2026 from the 22 December roadmap check, and checked against the merged pull requests on main. Older design plans: [TRASH_PULL_CAMPAIGN.md](TRASH_PULL_CAMPAIGN.md), [TRASH_PULL_COOP.md](TRASH_PULL_COOP.md), [TRASH_PULL_ONLINE.md](TRASH_PULL_ONLINE.md), [TRASH_PULL_PLAY_GAMES.md](TRASH_PULL_PLAY_GAMES.md). Store texts: `mobile/store/trash-pull/`.

| Version | Date | What | State |
| --- | --- | --- | --- |
| 1.0.0 | Now | First public release on Google Play (version and release drafts #1792, true production answers #1796) | Production application sent to Google 22 December 2026, 5:16 AM Toronto; answer by email, usually within 7 days. Then Kevin's final release click in Play Console |
| 1.2.0, the launch | 7 January 2027 at the latest | The Great Pull launch event (18 days), 1.1 and 1.2 below, and everything after them already inside, opening on its own date | Built, #1914; merge, upload and release wait for Kevin's yes |
| 1.1 Second Wind | With the launch | Crypt reminder, streak rewards and return calendar (#1793); anonymous play counts (#1795) | Merged 22 December 2026 |
| 1.2 Full Party | With the launch | AI allies fill empty co-op dungeon and raid seats (#1844); weekly crypt (#1845); Endless Horde (#1846) | Merged 22 December 2026 |
| Horde Weeks, Obsidra's Roost | 25 January 2027 | Second raid and a two-week Endless Horde and weekly crypt event | Built, opens by date |
| Season of Frost | 9 February 2027 | Free season track, codex, four new weapons, Frostfall | Built, opens by date |
| The Hollow Crown, the Frost Crypt | 23 February 2027 | Third raid and a two-week event | Built, opens by date |
| The Sunken Court, Tidebreak | 9 March 2027 | Fourth raid, keyed dungeons, co-op event to 23 March | Built, opens by date; boss art painted (24 December) |
| The Key Cup | 23 March 2027 | Keyed dungeon event to 5 April | Built, opens by date |
| Season of Embers | 6 April 2027 | Second free season to 3 May, with Ember Night from 20 April | Built, opens by date |
| Screen polish, sign-in gifts | With the launch, if Kevin says yes | Every screen gone over in English and French; seven launch gifts and sign-in streak rewards (`mobile/src/game/dailyGifts.ts`, `events.ts` `gifts`) | Built 24 December 2026, waits for Kevin's yes on the amounts |

Dates live in `mobile/src/game/events.ts`, `mobile/src/game/unlocks.ts` and `site/trash-pull-calendar.json`; the website file can move a date
without a Play upload. Release text: `mobile/store/trash-pull/release-1.2.0.md`.

Waiting for Kevin's pick (docs/AI_HANDOFF.md "Researched"): Trash Pull cosmetics (monetization leftovers) and the next friends phase (Play Games friends).

Trash Pull stays out of Guilded's Discord posts until it is released.

## Art still to paint (updated 24 December 2026)

The Sunken Court bosses and their faces, the Sunken Court banner, the Hoarfrost Warden and his face, the Frost Crypt's floor, wall, pillar and grave, both season tiles, the codex tile, the seven event pictures and the three new weapons in the fight were painted and wired in on 24 December 2026 (#1930). What is left from that list:

| What it should show | File | Size and kind | Today it borrows | Wired in already? |
| --- | --- | --- | --- | --- |
| Painted hero looks: each class wearing each look (Frostbite, Aurora, Snowblind, Golden, Embercoat, Cinder, Magma, Phoenix) | `mobile/assets/play/painted/hero-<class>-look-<look id>.png` (9 classes x 8 looks) | 256 x 256 PNG, clear background, the same pose as `hero-<class>.png` | a colour wash over the plain hero | No: looks are colour washes in `mobile/src/game/cosmetics.ts` and `mobile/src/play/looks.ts`; using pictures needs a code change |

Original art only, in the game's own hand-painted style, with no text in the picture; a clear background means real transparency, with no white or checkerboard patches. Other missing pictures (chests, shrines and the like) are listed in `docs/plans/TRASH_PULL_ART_TODO.md` once that list is merged.

## Screen polish, left over from 24 December 2026

- White patches inside painted monsters and heroes, where the picture's background was never cut out between limbs: `m-storm_harpy`, `m-rust_golem`, `m-ash_cultist`, `m-barrow_knight`, `m-spiderling`, `m-digger_overseer`, `m-ogre_brute`, `m-fen_hexer`, `boss-ember_abbot`, `boss-countess_vael`, and the attack pictures of `hero-warrior` (all tiers) and `hero-paladin` (`mobile/assets/play/painted/`). Clear them in the source pictures, then run `mobile/scripts/gen-play-art.mjs`. Snow, ice and crystal monsters are white on purpose.
- The gift box, streak flame and title scroll are emoji; three small painted icons would match the rest.
- The 1.3 "What's new" card should name the sign-in gifts if they ship after 1.2.0.
