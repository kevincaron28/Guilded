Ready to paint

# Trash Pull: every picture still missing (24 December 2026)

Kevin asked to go through the whole game and make sure everything has artwork. This list comes from reading every draw call (`mobile/src/play/render.ts`, `fx.ts`, the screens in `mobile/src/game`, `campaign`, `coop`, `play`) and opening every picture file, on `main` with the art of #1930 in it.

**69 pictures to paint, 15 to paint again, 20 files to clean by script.** Bigger sets are for a later round. Paint in the order of the sections. Nothing merges before Kevin has seen the art.

## Rules for every picture

- **Style:** the game's own hand-painted fantasy look, as in `obj-gate.png`, `obj-relic.png` and `env-pillar-crypt.png`: thick dark outline, chunky shapes, warm light from the top left, rich colour. Original designs only: nothing from another game, no logos, no letters or numbers.
- **View:** the same three-quarter view from the front and slightly above as `obj-relic.png`, standing on nothing (no ground patch, no cast shadow: the game draws the shadow).
- **Clear background** means a PNG with real transparency: no white, pink or checkerboard left inside gaps (between legs, chain links, under an arm), no soft grey haze around it, and at least 6 pixels free on every side.
- **White effects:** where the row says "white only", paint in white and light grey with soft transparency. The game colours it (red for fury, blue for frost).
- **Files** go in `mobile/assets/play/painted/` unless the row gives a folder. After adding files run `node mobile/scripts/gen-play-art.mjs` from the repo root.
- **Sheet limit:** `atlas.png` and `atlas-campaign.png` may not pass 4096 x 4096, the largest many phones load. `atlas-campaign.png` is full (4080), so put nothing new there. `atlas.png` is at 3552 and `atlas-raid.png` at 2480. If `atlas.png` would pass 4096, pack rows 16 to 18 and 26 at 96 units instead of 128.
- **Code:** every new sprite keeps today's drawing as the fallback when the file is missing (`hasSprite`). Never change `engine.ts`: the daily crypt is replayed by the bot. Pictures only, no rule changes.
- **The redesign** (draft #1943, branch `trash-pull-redesign`) changes some of the same files: `render.ts`, `fx.ts`, `engine.ts`, `GameScreen.tsx`, `GameApp.tsx`, `CampaignPage.tsx`. Sections 1 to 5 hold on both sides. Work from `main`, keep code edits small, and when #1943 has merged, merge `main` in and check again. In its one-minute fights the crowd is much bigger, so `fx.ts` stops drawing sparks past a limit each frame: keep that limit for the new hit and puff art, and never skip an elite's chest.
- Good way to paint: rows that share a group as one sheet on a flat magenta background, cut with the same steps as `mobile/scripts/slice-painted-sheets.py`.

## 1. Chests and shrines (9 pictures, first)

Shrines stand in campaign stages, the daily and weekly crypt and the endless mode. Today a shrine is a beam of light, a circle and a dot. A chest opens each time an elite falls (and at the Shrine of Chance): today it is a yellow flash and a text box, with no chest at all.

| # | What | File | Size | Look |
| --- | --- | --- | --- | --- |
| 1 | Shrine of Fury | `obj-shrine-fury.png` | 320 x 384, clear | Squat altar of black volcanic rock, a clenched stone fist on top wrapped in red-orange fire, glowing cracks. Main colour #ff5a3a |
| 2 | Shrine of Storms | `obj-shrine-storm.png` | 320 x 384, clear | Tall grey standing stone split down the middle, a blue orb floating in the split with small lightning arcs, copper bands. #6fb8ff |
| 3 | Shrine of Greed | `obj-shrine-greed.png` | 320 x 384, clear | Fat golden toad idol on a marble block, coins spilling from its mouth into a bowl, one ruby eye. #f2c94c |
| 4 | Blood Shrine | `obj-shrine-blood.png` | 320 x 384, clear | Dark stone basin held by thorned iron vines, filled with glowing red liquid, a curved ritual blade resting on the rim. No gore. #d0304a |
| 5 | Shrine of Chance | `obj-shrine-chance.png` | 320 x 384, clear | Violet crystal pedestal with a big two-faced coin floating on edge above it, one side a smiling sun, the other a skull. #b06cff |
| 6 | A shrine once used | `obj-shrine-spent.png` | 320 x 384, clear | Plain cracked grey altar, light gone out, a thin curl of smoke. Shown for 1.5 seconds, fading |
| 7 | Chest, closed | `obj-chest.png` | 320 x 320, clear | Chunky oak treasure chest, iron bands, gold lock shaped like a small skull |
| 8 | Chest, bursting open | `obj-chest-opening.png` | 320 x 320, clear | The same chest at the same size and place, lid half up, gold light pouring out |
| 9 | Chest, open | `obj-chest-open.png` | 320 x 320, clear | The same chest, lid back, heaped with gold and gems, soft glow |

**Wiring.** In `gen-play-art.mjs` next to the `shard:` line: `add("obj:shrine_<kind>", paintedStill(...,1.2,true), 84, 1.2)`, `obj:shrine_spent`, and `obj:chest`, `obj:chest_opening`, `obj:chest_open` at 60 units. In `render.ts` draw the shrine sprite at its spot inside the shrine loop, over the dark like today; keep a thinner beam and the arrow, drop the dot, and keep the circle (it shows how close to step). Remember for 1.5 seconds where a shrine was taken to show the used one. For the chest, let `fx.ts` keep a list like `beams`: on a kill with `elite` (not the boss) and on a `chest` effect, closed for 150 ms with a small bounce, opening for 200 ms, open for 1.6 seconds, then fade, drawn under the experience gem. Also save #9 as `assets/play/ui/chest.webp` (192 x 192) and put it above the words in the "Chest opened" box (`GameScreen.tsx`, `styles.chest`).

## 2. In every fight (21 pictures)

| # | What | Today | File | Size | Look |
| --- | --- | --- | --- | --- | --- |
| 10 | Torch bracket on the walls | Small drawn brown shape | `env-sconce.png` | 128 x 128, clear | Wrought iron wall bracket with a wooden torch head, no flame |
| 11 to 14 | Torch flame, 4 steps | Four small drawn drops | `env-flame0.png` to `env-flame3.png` | 128 x 128, clear | Lively orange flame, yellow heart, same base point in all four |
| 15 | Crack in the floor | Drawn lines, the only floor detail not painted | `decal-crack.png` | 256 x 256, clear | Jagged crack through stone seen from above, chipped edges, dark inside |
| 16 | Danger circle | Flat red circle | `fx-warn.png` | 512 x 512, clear | Glowing red rune ring seen from straight above, open centre with a faint red wash. The outer edge must touch 98% of the picture: it shows the real reach |
| 17 | Safe circle (stand here) | Flat green circle | `fx-safe.png` | 512 x 512, clear | The same ring in green with leaf and shield marks, calm and inviting |
| 18 | Share-the-blow circle | Flat gold circle | `fx-soak.png` | 512 x 512, clear | The same ring in gold, four small arrows pointing inward |
| 19 | The breath that burns all but the safe circle | Nothing but a red glow: no picture exists | `fx-hz-breath.png` | 512 x 512, clear | Wide burst of fire and smoke seen from above |
| 20 | The shared blow landing | Nothing but a red glow: no picture exists | `fx-hz-soak.png` | 512 x 512, clear | Golden shockwave with cracked stone and dust, seen from above |
| 21 | Sword swing | Plain grey crescent | `fx-arc.png` | 384 x 384, clear, white only | Brush-like slash crescent, thick in the middle, torn wisps at the tail. Same position and curve as the drawn one |
| 22 | Hit spark | White blurred dot | `fx-hit.png` | 256 x 256, clear, white only | Sharp comic impact burst, 6 to 8 uneven points |
| 23 | Puff when a monster falls | Three blurred circles | `fx-puff.png` | 256 x 256, clear, white only | One curling painted smoke puff |
| 24 | Shockwave ring | Thin white circle | `fx-ring.png` | 384 x 384, clear, white only | Ring of force with a rough, painted edge |
| 25 | Level-up burst | Gold blur over the hero | `fx-levelup.png` | 384 x 384, clear | Golden rays and small stars rising from a ring, open in the middle so the hero shows |
| 26 | Frost Nova | Pale blue circle | `fx-frost.png` | 512 x 512, clear | Ring of ice shards and snow pushed outward, seen from above |
| 27 | Arrow to a shrine or a goal | Flat triangle | `fx-arrow.png` | 128 x 128, clear, white only | Bold carved arrowhead pointing right |
| 28 | A shielded boss's bubble | Flat violet circle | `fx-bubble.png` | 384 x 384, clear | See-through violet magic sphere, brighter at the rim, faint runes |
| 29 | Queen Velassa's pearls | Borrows the purple ward crystal, though she says "my pearls will shield me" | `m-ward_pearl.png` | 256 x 256, clear | Big glowing pearl in an open shell on a coral stalk |
| 30 | Bat, wings down | The only monster without its own step: one still picture | `m-bat-walk.png` | 256 x 256, clear | The bat of `m-bat.png`, same size and place, wings at the bottom of the beat |

**Wiring.** 10 to 15 and 21, 23, 24: use `paintedStill("<file>") ?? <the drawn one>` in the matching `add(...)` lines. 30 needs nothing, the script finds it. 19 and 20: add `hz:breath` and `hz:soak` at 128 units and show them for 250 ms when the circle lands (from the `safe` and `soak` effects' last steps, in `fx.ts`), because the engine removes the hazard on the step it lands. 16 to 18, 26 and 28: draw the sprite at twice the effect's radius in place of the flat fill, keeping the closing ring that shows the time left. 22: new `fx:hit`, used by the "hit" case in `fx.ts`. 25: new `fx:levelup` behind the hero, half a second at most (in #1943 every card gives one). 27: rotate the sprite, coloured gold or the shrine's colour. 29: pack `m:ward_pearl:r0` and `l0` on `atlas-raid.png` and pick it in `render.ts` when `m.ward` and the boss is `queen_velassa`.

## 3. Raids that borrow another place (12 pictures)

Three raids are fought on the ground of a normal zone. (The Searing Depths uses Cinderdeep's lava, which fits.)

| # | Raid | Today | Files | Look |
| --- | --- | --- | --- | --- |
| 31 to 34 | The Sunken Court | Mirefen's swamp, for a drowned palace | `floor-sunken_court.png`, `wall-sunken_court.png`, `env-pillar-sunken_court.png`, `env-grave-sunken_court.png` | Cracked sea-green marble under shallow water; walls of coral-covered palace stone; a white column wrapped in seaweed; a toppled statue of a sea queen |
| 35 to 38 | Obsidra's Roost | The bone crypt, for a dragon's mountain | `floor-roost.png`, `wall-roost.png`, `env-pillar-roost.png`, `env-grave-roost.png` | Scorched black rock with scattered gold coins; jagged volcanic wall; an obsidian spike with claw marks; a nest of three large red eggs |
| 39 to 42 | The Hollow Crown | Blightmarch's fields, for a king's spire | `floor-hollow_crown.png`, `wall-hollow_crown.png`, `env-pillar-hollow_crown.png`, `env-grave-hollow_crown.png` | Dark throne-room tiles with a worn purple carpet pattern; black castle wall with torn banners; a cracked black column with a violet flame; a broken empty throne |

**Size.** Floors 512 x 512 and walls 256 x 256, full, seamless on all four sides, darker and calmer than the monsters. Pillars and graves 256 x 358, clear, feet on the bottom edge.

**Wiring.** Three new arenas `sunken_court`, `roost`, `hollow_crown` in `CAMPAIGN_ARENAS` (`content.ts`), the raids' arena ids in `RAIDS`, themes in `campaign/visuals.ts`, floors and walls in `GameScreen.tsx`. Pack the pillars and graves on `atlas-raid.png` as the Frost Crypt's were on `atlas.png`. Check that a co-op party still starts when one phone has the older version.

## 4. Small icons that are emoji or plain shapes today (19 pictures)

An emoji looks different on every phone. All 96 x 96 WebP with a clear background in `mobile/assets/play/ui/`, readable at 14 pixels: one bold shape, thick dark outline. Paint as one 5 x 4 sheet.

| # | Icon | File | Today | Where |
| --- | --- | --- | --- | --- |
| 43, 44 | Star won, star not won | `ic-star.webp`, `ic-star-empty.webp` | ★ | Victory screen, road, zone list, awakened weapons |
| 45, 46 | Lock, open lock | `ic-lock.webp`, `ic-unlock.webp` | 🔒 🔓 | Road, Hall, season track, dated events |
| 47 | Skull | `ic-skull.webp` | ☠ | Kill count, boss frame, fallen partner, and in #1943 the fuse clock (`BlitzHud.tsx`) |
| 48 | Crown | `ic-crown.webp` | ♛ | World board, results |
| 49 | Streak flame | `ic-streak.webp` | 🔥 | Sign-in streak, crypt streak, Heat |
| 50 | Gift box | `ic-gift.webp` | 🎁 | Daily gifts |
| 51 | Title scroll | `ic-title.webp` | 📜 | Season track, gifts, event prizes |
| 52 | Codex book | `ic-codex.webp` | 📖 | Results, new discoveries |
| 53 to 55 | Gold, silver, copper coin | `ic-coin-gold.webp`, `ic-coin-silver.webp`, `ic-coin-copper.webp` | Flat coloured dots | Every price and reward (`Money` in `campaign/bits.tsx`) |
| 56 to 58 | Tank, healer, damage | `ic-tank.webp`, `ic-healer.webp`, `ic-damage.webp` | 🛡 ✚ ⚔ | Class picker, co-op lobby |
| 59 | Heart | `ic-heart.webp` | ♥ | Class picker |
| 60 | Dungeon key | `ic-key.webp` | Words only | Keyed dungeons, Key Cup |
| 61 | Forge hammer | `ic-forge.webp` | ⚒ | Character page |

**Wiring.** One `Glyph` component (name, size) next to `Embers` in `campaign/bits.tsx`. Replace the emoji in the screens, not in shared text (`rushShare.ts` stays emoji: it is pasted into chats). Check marks, arrows and "+" stay as text. In French the picture takes the same place.

## 5. Painted, but cut off or dirty

**Paint again (15).** Same file, same size, same figure and pose, whole this time with 6 pixels free on every side. Heroes 256 x 256, bosses at the size of today's file.

| # | File | What is wrong |
| --- | --- | --- |
| R1 | `boss-the_sand_king-atk.png` | Cape cut on the left, grey haze around the blast |
| R2 | `boss-the_sand_king-wind.png` | Top of the staff cut, a piece of another picture on the right, haze |
| R3 | `boss-stitched_colossus-atk.png` | Left side cut straight |
| R4 | `boss-ilsabet-wind.png` | Staff and snow cut at the top |
| R5 | `boss-queen_sekhra-wind.png` | Tail cut at the top |
| R6 | `boss-deacon_vile-atk.png` | Green slash cut and broken on the right |
| R7 | `hero-druid-t3.png` | Antlers cut at the top, grey haze behind |
| R8 | `hero-priest-t3.png` | Halo cut at the top |
| R9 | `hero-rogue-t2.png` | Hood cut at the top |
| R10 | `hero-rogue-t3.png` | Hood cut at the top |
| R11 | `hero-mage-t2.png` | Staff flame cut at the top |
| R12 | `hero-shaman-t2.png` | Staff lightning cut at the top |
| R13 | `boss-countess_vael-atk.png` | Skirt cut on the left |
| R14 | `boss-foreman_grisk-atk.png` | Backpack cut on the left, grey haze around the drill |
| R15 | `m-candle_tosser-atk.png` | Thrown candle cut on the right, white left under the arm |

**Clean by script (20), no painting.** Take the leftover white out of the gaps with `mobile/scripts/clean-hero-cutouts.py` (it changes files in place: run it once per file and look at each result): `m-ash_cultist`, `m-storm_harpy`, `m-rust_golem`, `m-rust_golem-walk`, `m-digger_overseer`, `m-digger_overseer-walk`, `m-barrow_knight`, `m-barrow_knight-walk`, `m-ogre_brute`, `m-ogre_brute-walk`, `m-spiderling`, `m-spiderling-atk`, `m-fen_hexer`, `boss-ember_abbot`. White fur, ice, blades and glows are meant to be white: leave them. Then erase the loose scraps of a neighbouring picture at the edge of `hero-warlock-t1` (green orb, left), `hero-shaman-t1` (lightning, left), `hero-druid-t1` and `hero-druid-atk` (antlers, bottom), `boss-countess_vael-wind` (cape, right) and `boss-deacon_vile-dead` (green slash, left).

## 6. Menu pictures for the new screens (8 pictures, last)

The redesign keeps all of these places, so they are ready to paint too.

| # | What | File | Size | Today | Look |
| --- | --- | --- | --- | --- | --- |
| 62 | Endless Horde: tile on the Fights page and page top | `mobile/assets/play/banners/page-endless.jpg` | 1080 x 604 | Cinderdeep's banner on the tile, the defeat picture on the page | One small hero with a torch on a mound, monsters of every kind closing in from all sides to the horizon |
| 63 | World board: tile and page top | `.../banners/page-world.jpg` | 1080 x 604 | The Hollow Crown's banner, the victory treasure | A great carved stone board in a torch-lit square, three empty winners' steps in gold, silver and bronze in front. No writing on the stone |
| 64 | Friends: tile and page top | `.../banners/page-friends.jpg` | 1080 x 604 | Harrowfields' banner, the co-op camp | A warm tavern table, four different heroes laughing over mugs, weapons leaning on the bench |
| 65 | Daily gifts: top of the sheet | `.../banners/page-gifts.jpg` | 1080 x 604 | The victory treasure | A goblin merchant's cart piled with wrapped boxes and ribbons, one box open and glowing |
| 66 | Settings wheel | `mobile/assets/play/ui/ic-settings.webp` | 192 x 192, clear | ⚙ | One chunky bronze cogwheel with a dark outline, front view |
| 67 | Season of Frost mark | `.../ui/ic-season-frost.webp` | 192 x 192, clear | ❄ | A single carved ice snowflake, pale blue |
| 68 | Season of Embers mark | `.../ui/ic-season-embers.webp` | 192 x 192, clear | 🔥 | A glowing coal with one flame, clearly different from the streak flame (#49) |
| 69 | Opening screen | `mobile/assets/game/splash.png` | 1024 x 1024, clear | The old green lantern, while the app icon is the goblin | The goblin brute of the app icon (`assets/game/source/icon-painted.png`), head and raised torch only, strong outline. It is shown small on #140c22, and newer Android phones cut it to a circle: keep everything inside a centred circle 80% as wide as the picture. No title |

**Cropping, 62 to 65.** The tile cuts the sides and the page top cuts the top and bottom, with words over the lower left. Keep the subject inside the middle 75% of the width and the middle 60% of the height, the rest calm and darker. JPG, under 200 KB.

**Wiring, once #1943 is on `main`** (until then only add the files; the home screen file is a different one there). Tiles: `MENU_ART` in `GameApp.tsx` (`settings` is the Endless tile's key, rename it `endless`), shown by `FightsPage.tsx`. Page tops: new `endless`, `world`, `friends`, `gifts` keys in `PAGE_BANNER` (`campaign/PageBanner.tsx`), used in `EndlessPage.tsx`, the world page in `GameApp.tsx`, `online/FriendsPage.tsx` and `DailyGifts.tsx`. Wheel: `HomeScreen.tsx` (`st.gearText`). Season marks: `mark` in `game/season.ts` is put inside a sentence by `seasonWords.ts`, so draw the picture beside that line and take the emoji out of the text. Opening screen: `mobile/scripts/gen-game-brand.mjs` draws `splash.png` itself, so keep the painting as `assets/game/source/splash-painted.png` and let the script use it when it is there, as it does for the icon. It shows only in a new store build.

No picture needed, only wiring, at the same time: the co-op tile can use `page-coop.jpg` (it shows Gloamwood today), and the Codex page can use `codex.jpg` (it shows the armoury).

## 7. A later round (bigger, needs new game code, not part of this batch)

| Set | Pictures | Today |
| --- | --- | --- |
| Heroes walking: 9 classes x 4 gear tiers | 36 | One still picture that tilts |
| Hero looks: 9 classes x 10 looks | 90 | A colour wash over the hero |
| Zone set pieces: 8 sets x 4 slots | 32 | The plain item's icon |
| Talent tree emblems: 9 classes x 3 trees | 27 | Words only |
| Twist and omen badges: 12 twists and 6 more omens | 18 | A name in a coloured frame |
| The redesign's fourth piece, after launch: 8 tall home scenes, the Road as a painted map (3), 5 bottom-bar emblems, a PULL emblem, 9 victory poses | 26 | Home scenes put together from the zone banners and monsters by `gen-home-art.py`; the rest borrows icons. Sizes are in the redesign plan |

Each boss's own item also shows the plain item's icon. The 16 nameplate frames are drawn in code and look right.

## Checked, nothing missing

Every weapon, relic and class feat icon; all 69 item, slot, Hall, Heat and stage icons; every monster's stand, attack and flinch; every daily, campaign and raid boss with its wind-up, blow and fall; the nine heroes in four gear tiers with an attack; experience gems; every spell and enemy shot; webs, puddles and falling rocks; the gate and rune stones; twelve grounds with walls, pillars and graves; every zone, season and event picture; all portraits. The game has no potions, breakable barrels, traps on the floor or doors, so nothing is needed for them.

Fine drawn in code: shadows, soft glows, light beams, lightning lines, Health and experience bars, damage numbers, the thumb stick, the pause sign.
