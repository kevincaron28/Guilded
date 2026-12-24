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
| The Sunken Court, Tidebreak | 9 March 2027 | Fourth raid, keyed dungeons, co-op event to 23 March | Built, opens by date; painted boss art still to make |
| The Key Cup | 23 March 2027 | Keyed dungeon event to 5 April | Built, opens by date |
| Season of Embers | 6 April 2027 | Second free season to 3 May, with Ember Night from 20 April | Built, opens by date |

Dates live in `mobile/src/game/events.ts`, `mobile/src/game/unlocks.ts` and `site/trash-pull-calendar.json`; the website file can move a date
without a Play upload. Release text: `mobile/store/trash-pull/release-1.2.0.md`.

Waiting for Kevin's pick (docs/AI_HANDOFF.md "Researched"): Trash Pull cosmetics (monetization leftovers) and the next friends phase (Play Games friends).

Trash Pull stays out of Guilded's Discord posts until it is released.

## Art still to paint (24 December 2026)

Every picture the game still borrows from somewhere else, so new art can be dropped in by name. Original art only, in the game's own hand-painted style, with no text in the picture. Sizes are what the game loads today. "Clear background" means a PNG with real transparency around the figure: no white or checkerboard patches, and nothing touching the edges. Check each one in the game on an emulator before it merges.

| What it should show | File | Size and kind | Today it borrows | Wired in already? |
| --- | --- | --- | --- | --- |
| Sir Coralmere, a drowned knight crusted in coral (Sunken Court boss 1) | `mobile/assets/play/painted/raid-sir_coralmere.png` | 320 x 320 PNG, clear background, full body; plus `-wind`, `-atk` and `-dead` poses of the same size | the Barrow Knight monster | Partly: `mobile/scripts/gen-play-art.mjs` packs `raid-<id>.png` and its poses into `atlas-raid.png` once the id is in its `RAID_R` list (with the boss's size), and a raid boss's own art then replaces the stand-in |
| The Twice-Drowned, a pale water spirit in rags (boss 2) | `.../painted/raid-the_twice_drowned.png` | 320 x 320 PNG, clear background, with the three poses | the Bog Lurker | Partly, same as above |
| Gorrlo the Tidecaller, a huge shelled brute with a conch (boss 3) | `.../painted/raid-gorrlo_tidecaller.png` | 320 x 320 PNG, clear background, with the three poses | the Moss Hulk | Partly, same as above |
| Queen Velassa, the drowned queen on a throne of shells (boss 4) | `.../painted/raid-queen_velassa.png` | 320 x 320 PNG, clear background, with the three poses | the Mire Hag | Partly, same as above |
| The four Sunken Court bosses' faces, for lists and the event banner | `mobile/assets/play/portraits/<id>.png` (the four ids above) | 256 x 256 PNG, clear background, head and shoulders | the stand-in monster's portrait | No: add a line for each to `CAMPAIGN_PORTRAITS` in `mobile/src/campaign/art.ts` |
| The Sunken Court's banner: a sunken palace under green water | `mobile/assets/play/banners/sunkencourt.jpg` | 1080 x 604 JPG | the Mirefen banner | No: point `sunkencourt` at the new file in `mobile/src/campaign/art.ts` (`ZONE_BANNER`) |
| The Hoarfrost Warden, an ice-armoured giant with a lantern of frozen light (Frost Crypt boss) | `mobile/assets/play/painted/boss-hoarfrost_warden.png`, plus `-atk`, `-wind` and `-dead` poses | 256 x 256 PNG each, clear background | the Frost Giant monster | Partly: named bosses' painted poses are sliced by `mobile/scripts/slice-painted-sheets.py`; add the id to its list |
| The Hoarfrost Warden's face | `mobile/assets/play/portraits/hoarfrost_warden.png` | 256 x 256 PNG, clear background | the Frost Giant's portrait | No: a line in `CAMPAIGN_PORTRAITS` |
| The Frost Crypt's floor, wall, pillar and grave: ice-cracked flagstones under a glacier | `mobile/assets/play/painted/floor-frost_crypt.png`, `wall-frost_crypt.png`, `env-pillar-frost_crypt.png`, `env-grave-frost_crypt.png` | floor 512 x 512, wall 256 x 256 (both full, no transparency); pillar and grave 256 x 358 PNG, clear background | Frosthollow's | No: give the `frost_crypt` arena its own entry in `mobile/src/play/looks.ts` and the art scripts |
| Season of Frost hub tile | `mobile/assets/play/banners/season-frost.jpg` | 1080 x 604 JPG | the Frosthollow banner | No: `MENU_ART.season` in `mobile/src/game/GameApp.tsx` is one fixed picture |
| Season of Embers hub tile and page banner: ash and embers over the Cinderdeep forge city | `mobile/assets/play/banners/season-embers.jpg` | 1080 x 604 JPG | the Frosthollow banner on the tile (wrong season from 16 March), the Cinderdeep banner on the page | No: the tile needs to follow the season of the day, like the page does through `SeasonDef.zone` |
| Codex hub tile: an open book of monsters | `mobile/assets/play/banners/codex.jpg` | 1080 x 604 JPG | the armoury page banner | No: `MENU_ART.codex` |
| Event pictures: The Great Pull, Horde Weeks, Frostfall, the Frost Crypt, Tidebreak, the Key Cup, Ember Night | `mobile/assets/play/banners/event-<event id>.jpg` | 750 x 333 JPG | the victory, defeat, Frosthollow and Mirefen banners | No: add each to `EVENT_ART` in `mobile/src/game/eventArt.ts` and its `art` key in `mobile/src/game/events.ts` |
| The new weapons in the fight: the Rime Glaive's spinning blade, the Storm Totem, the Hunting Spirits | `mobile/assets/play/painted/fx-shot-rime_glaive.png`, `fx-shot-storm_totem.png`, `fx-shot-hunting_spirits.png` | 256 x 256 PNG, clear background | drawn in code, or the Cleave's crescent | No: `mobile/src/play/render.ts` draws them in code today |
| Painted hero looks: each class wearing each look (Frostbite, Aurora, Snowblind, Golden, Embercoat, Cinder, Magma, Phoenix) | `mobile/assets/play/painted/hero-<class>-look-<look id>.png` (9 classes x 8 looks) | 256 x 256 PNG, clear background, the same pose as `hero-<class>.png` | a colour wash over the plain hero | No: looks are colour washes in `mobile/src/game/cosmetics.ts` and `mobile/src/play/looks.ts`; using pictures needs a code change |

Drawn in code, so no picture needed: the season and event frames, and the hero looks' colour washes. The four new weapons' and two relics' card icons are already painted (`mobile/assets/play/icons/`).
