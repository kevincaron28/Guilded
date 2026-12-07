# Daily Dungeon Run (phone app game)

Owner pick, 6 December 2026: option B of [PHONE_APP_UX_AUDIT_2026-12-06.md](PHONE_APP_UX_AUDIT_2026-12-06.md), "The 5-minute game".
A small dungeon to play in the morning or between raid pulls. It is the same for every member each day and has a streak and a guild board.

**Design version 2 (6 December 2026, owner).** The game is a survivors-like (the genre of Vampire Survivors). You steer one
hero, the hero attacks on their own, waves of monsters swarm in, and you pick up experience and choose upgrades. The owner pointed
at a popular game of that genre as the model for the feel. We take the genre and its feel, not that game. Everything is our own:
the name, heroes, monsters, weapons, maps, art and sounds. Nothing is copied from it (no assets, names or levels), and nothing comes
from Blizzard's games (no names, art or logos).

Version 1 was a card game with fights that played themselves. Its engine, table and routes are merged (#1465, #1466) but were never
deployed; its phone screens (#1468) are not merged. Version 2 replaces the engine and the screens. It keeps the day, the seed, the
streak, the boards, the table (one more column) and the weekly report line (#1470). Section 9 lists what changes in each piece.

Guilded Clash stays as it is and shares nothing with this game but the app's look and the sign-in.

## 1. The game in one paragraph

Pick one of three heroes and enter the day's crypt: one closed arena, a few screens wide. Drag anywhere on the screen to steer;
your hero attacks by themselves with their starting weapon. Monsters come in waves from the arena's edges, faster and tougher each
minute. Slain monsters drop experience shards. Every level-up pauses the game and offers 3 cards: a new weapon, a new passive, or a
level for one you have. A weapon at its top level that you also hold its paired passive becomes an awakened weapon. At 4:00 the
day's boss enters. Killing it ends the run in victory; dying ends it early. A run takes about 5 minutes. Everyone in every guild gets
the same crypt, the same waves and the same upgrade offers each day. The first run of the day counts; later runs are free practice.

## 2. Rules

- **Day.** Unchanged from version 1. A Dungeon day starts at 10:00 UTC (5:00 in Montréal in winter), so a morning and the raid
  night that follows are the same day. The day's key is the UTC date of (now - 10 h).
- **Seed.** `seed = fnv1a32("guilded-daily-run:" + day)`, the same for every guild. Three random streams are derived from it, so
  that how you move never changes what the day offers:
  - the **map** stream: which of the arenas, pillar and grave positions, torch light;
  - the **wave** stream: the spawn schedule (second, monster kind, count, which edge gate), drawn before the run starts;
  - the **offer** stream: the level-up offers, drawn per level from `(seed, level)`; cards you cannot take (an item at its top
    level, or a fifth weapon) are skipped in a fixed order. Engine 3: about one card in five is **rare** and brings two levels.
- **Arena.** 1,600 × 1,600 units (about 4 × 3 phone screens), closed by walls, with pillars and graves to steer around. The camera
  follows the hero.
- **Heroes:**

  | Hero | Health | Speed | Starts with | Gift |
  |---|---|---|---|---|
  | Warrior | 140 | 100% | Cleave (a wide arc toward the nearest monster) | 2 armour (each hit costs 2 less) |
  | Mage | 100 | 105% | Ember Bolt (flies at the nearest monster) | Spells come 10% faster |
  | Rogue | 115 | 115% | Throwing Knives (thrown at the nearest monster, pierce one) | 10% chance to hit twice |

- **Waves.** Every 30 seconds a new wave mix starts, and a short swarm event comes every minute (a ring of bats, a row of
  skeletons). At most 180 monsters are alive at once; a spawn beyond that is skipped. Monsters touch for damage with a half-second
  cooldown per monster.
- **Experience (engine 3).** Shards come in three sizes. More than 120 shards on the ground merge into the oldest one. Level 2
  needs 2 (the first card about 15 s in), then level n needs n² + 7n − 6 (12, 24, 38, 54, 72, ...), so a good run reaches level
  11 to 12 near the boss with about 11 card screens (section 5c). Engine 2 had level 2 at 5, then +6 a level: 18 screens.
- **Level-up.** The game pauses and shows 3 cards. You get one reroll per run. With every weapon and passive slot full at its top
  level, a level-up heals 20 Health instead. About one card in five is rare (+2 levels, or a new item at level 2).
- **Elite chests (engine 3).** An elite's chest raises two different things you hold by a level each, with no card screen, and
  heals 30.
- **Slots.** Up to 4 weapons and 4 relics (engine 2: 6 and 6). Weapons have 5 levels, relics 5. Relic levels are bigger in engine 3:
  Whetstone +15% damage, Hourglass -10% cooldown, Swift Boots +10% speed, Grave Dust +15% area, Lucky Coin +4%.
- **Boss.** At 4:00 the boss enters from the north gate and the small waves thin out. From 5:00 the boss is enraged (+10% damage
  every 15 s). The run ends at 6:00 at the latest.
- **End.** The hero dies, the boss dies, or 6:00 passes (counted as a survival, not a victory).
- **Pause.** The game pauses when you tap Pause, when the app leaves the screen (a raid pull, a call, the lock screen) and at every
  level-up. Coming back shows a 3-second countdown.

## 3. Pools (original names)

**Weapons** (8; the first three are the heroes' starting weapons; any hero can find any weapon):

| Weapon | What it does | Awakens with | Awakened |
|---|---|---|---|
| Cleave | A wide arc toward the nearest monster (in front when none is close) | Whetstone | Reaper's Crescent (a full circle) |
| Ember Bolt | A homing bolt at the nearest monster | Hourglass | Phoenix Volley (a burst of 8 bolts) |
| Throwing Knives | Knives at the nearest monster (where you move when none is close), pierce | Swift Boots | Storm of Steel (three fans) |
| Frost Orbit | Ice shards circle the hero | Heart Charm | Winter's Crown (a wide, slowing ring) |
| Lantern of Dawn | Burns the monsters close by | Iron Skin | Sun Shrine (a big ring that also heals) |
| Chain Spark | Lightning that jumps between monsters | Lodestone | Thunder Choir (jumps 12 times) |
| Bone Spear | A slow spear that pierces everything | Grave Dust | Ossuary Lance (returns to the hero) |
| Caltrops | Spikes dropped where you stand | Lucky Coin | Iron Garden (a field of spikes) |

**Passives** (8): Whetstone (+10% damage a level), Hourglass (-8% cooldown), Swift Boots (+8% speed), Heart Charm (+20 max
Health, slow regeneration), Iron Skin (+1 armour), Lodestone (+25% pickup range), Grave Dust (+10% area), Lucky Coin (+3% chance
to hit twice).

**Monsters** (the version 1 cast, original, now as swarm monsters; tier = which minute they appear from):
- tier 1: Crypt Rats, Cinder Imps, Bog Lurkers;
- tier 2: Bone Archers (stop and shoot), Grave Hounds (charge), Ash Cultists;
- tier 3: Rust Golems (slow and heavy), Storm Harpies (fast), Barrow Knights;
- elites: Ogre Brute, Mire Hag. They come at 1:30, 2:30 and 3:30, and drop a chest that levels a random owned item and heals 30.

**Bosses** (one per day, from the seed), each with two attacks and a pattern you can read:
- The Ember Abbot: fire rings;
- Mother Ysolde of the Webs: webs that slow, spiderlings;
- The Drowned Warden: a tide wave across the arena;
- Old Grimjaw the Bog King: leaps and leaves bog puddles;
- Countess Vael of the Iron Crypt: dashes and calls bats.

## 4. Score

- 10 per second survived (at most 3,600 at 6:00);
- 5 per monster slain, 100 per elite;
- 3,000 for killing the boss, plus 10 per second left before 6:00 when it falls;
- 1,000 for being alive at the end (boss down or 6:00 reached);
- ties: the earlier finish ranks first.

A strong day is around 8,000 to 10,000 (section 5b). The balance sim (section 8) sets the targets: a bot that only runs from the nearest monster
should usually die between 2:30 and 4:00, and a good scripted bot should beat the boss on most days.

## 5. Determinism, anti-cheat and what a run stores

The rules engine (`daily-run-engine.ts`, engine version 2) is pure TypeScript with no imports:
- **Fixed step.** It advances in steps of 1/30 s. The phone draws at the display rate (60 or 120 Hz) and smooths positions between
  steps. A frame never changes the rules.
- **Integers only.** Positions are in 1/16 units. Directions come from a 64-entry integer sine table, and distances are compared
  squared (no `Math.sqrt`, no `Math.sin`, no floats). The same steps give the same numbers in Hermes (phone) and Node (bot).
- **mulberry32 streams** live in the run state. No clock and no `Math.random`.
- **Input is the whole run.** Per step, the stick is one of 17 values: still, or one of 16 directions (the phone rounds the drag
  angle). The run log is `{ hero, moves, picks, rerolls }`, where `moves` is run-length encoded ("direction, steps" pairs) and
  `picks` holds the card chosen at each level-up. A 5-minute run is about 9,000 steps and usually 500 to 2,000 runs of the same
  direction, so 2 to 6 KB.
- **The bot replays the log.** It recomputes the whole run and stores the score it gets, never one the phone sends. A forged score
  cannot work. A player with a bot that steers well could still play perfectly, which is accepted: there are no prizes (no gold,
  no EP/GP, nothing to buy), only the boards and a weekly line.
- **One engine, two copies.** The bot keeps `src/services/daily-run-engine.ts`, the phone a byte-identical copy at
  `mobile/src/play/engine.ts`, and a test fails if they differ. The renderer only reads the engine's state.
- **Replay cost on the bot.** At most 10,800 steps (6:00), with at most 180 monsters, 150 projectiles and 120 shards. Collisions go
  through a 64-unit grid. The target is under 150 ms per replay on the A1 server, measured by the sim script before PR 2. Only the
  final POST replays the whole log, and a member can send at most 10 POSTs a minute (the existing companion limiter). If a replay is
  ever slower, it moves to a worker thread.

**Once a day, and surviving a closed app.**
- **Start.** The first POST of the day `{ day, engineVersion, hero }` claims the scored run. From then on that day's score is this
  run.
- **Checkpoints.** Every 30 seconds of play, and when the app leaves the screen, the phone sends the log so far. The bot stores it
  only if it extends the stored log (the prefix rule of version 1, on the encoded moves and picks).
- **Resume.** The phone also saves the log after every level-up and on pause. Reopening replays the log (a fraction of a second)
  and resumes paused, with the countdown. A phone that lost its storage resumes from the bot's copy.
- **Abandoned run.** A run not finished by the end of its day (plus the 2-hour grace of version 1) is scored by the bot as it
  stands, as a death at the last checkpoint. Closing the app does not dodge a bad run.
- **Practice runs** use a random seed and are never sent.

**What the bot stores** (table `DailyDungeonRun`, one row per member and day): guild, member, day, engine version, hero, the run
log (new `log` text column; `picks` stays for version 1 rows), finished, won (boss down), score, seconds survived (the `rounds`
column), kills (the `rooms` column now counts kills; version 1 rows keep rooms cleared), started and finished times. Nothing
else: no device data.

## 5b. Balance (engine version 2, sim of 6 December 2026)

`npm run daily-run:sim -- --days 300` plays 300 days with every hero and four scripted players: **still** (never moves),
**runner** (runs from the nearest monster, takes the first card, never goes for shards), **kiter** (steers away from the crowd and
the boss's attacks, picks up shards when it is safe, takes the first card) and **greedy** (the kiter, choosing cards well: few
weapons, levelled, then their paired passives).

| Player | Hero | Median time | Died before 2:30 | Died 2:30-4:00 | Boss down | Avg score | Avg level |
|---|---|---|---|---|---|---|---|
| runner | Warrior / Mage / Rogue | 2:11 / 1:44 / 2:11 | 70% / 85% / 70% | 21% / 8% / 19% | 2% / 4% / 4% | 2,423 / 1,953 / 2,587 | 9.7 / 6.1 / 9.4 |
| kiter | Warrior / Mage / Rogue | 4:45 / 3:29 / 4:21 | 1% / 21% / 3% | 17% / 35% / 34% | 40% / 31% / 32% | 7,218 / 5,374 / 6,266 | 19.5 / 14.0 / 17.1 |
| greedy | Warrior / Mage / Rogue | 4:41 / 4:28 / 4:36 | 2% / 7% / 2% | 13% / 18% / 18% | 48% / 67% / 55% | 7,663 / 8,063 / 7,840 | 19.3 / 17.3 / 19.0 |

- A good player beats the boss on about half the days or more (the greedy bot: 48-67%), and reaches level 17-19 by then.
- The runner dies earlier than the 2:30-4:00 target (median 1:44-2:11): it never picks up shards, so it stays near level 6-10.
  A person who walks over shards plays like the kiter. Easing the early game further made the good bot win almost always.
- Most deaths come from Bone Archers' arrows and the elites, which a person can step around; the bots dodge poorly.
- A strong day scores about 8,000 to 10,000 (the boss falls near 4:40 with 400-500 monsters slain).
- **Replay** of a whole log in Node on the development machine: median 50 ms, worst 188 ms over 180 full runs. The worst case is
  over the 150 ms target, so bot v2 measures the replay on the A1 server and moves it to a worker thread if needed (section 5).
- **Log size:** median 5.0 KB, largest 8.9 KB (the kiter turns often; a person's drag changes direction less).

Changes the sim asked for, against the first version of this design:
- Cleave and Throwing Knives aim at the nearest monster within 250 units (where the hero faces when none is close). Thrown where
  you move, the Rogue killed 2 monsters a run while running away, which is most of the game.
- Lucky Coin is +3% chance to hit twice a level; it does not change the offers, so that the offers never depend on play.
- Hero Health 140 / 100 / 115; elite chests also heal 30; bosses have 2,400 to 2,800 Health; monsters gain 12% Health a minute.
- Swarm density: 1 to 3 monsters every 2 seconds in the first 2 minutes, up to about 9 by 5:30, a quarter of that once the boss
  is in. Pickup range 100 units (+25% a Lodestone level).

## 5c. Pacing, engine version 3 (owner feedback and sim of 6 December 2026)

**Owner feedback (6 December 2026):** "the leveling up seems too fast, I spend more time looking at upgrades than playing."
The engine 2 sim agreed: a good run (greedy bot) saw **17.6 card screens** in about 4:30, one every **11 s**, five a minute in
minute 3. At 3 to 5 s a person spends on a screen, that is a quarter of the run on cards.

**What similar games do** (design reading, not copied: we take pacing ideas, never names, art or numbers verbatim):

| Game | Run | Level-ups | What stands out |
|---|---|---|---|
| Vampire Survivors | 30 min | Fast at first, then a growing curve; dozens a run | Weapon evolutions (a maxed weapon plus its paired passive), treasure chests that grant upgrades with a slot-machine reveal and no choice |
| Brotato | 20 waves of 20-90 s | Level-ups are banked and chosen at the end of the wave, never mid-fight; quadratic curve ((level + 3)², [wiki](https://brotato.wiki.spellsandguns.com/Experience)) | Combat is never interrupted; the shop between waves is where all decisions happen |
| 20 Minutes Till Dawn | 20 min | Roughly one a minute | Few, strong upgrades in branching trees; each pick changes how you play |
| Halls of Torment | 30 min | Steady, then slower | Ability upgrades with rarity tiers; gear found in the run |

Common lessons: the first upgrade comes almost at once (a hook in the first 15 s); after that the gap between screens grows to
20-60 s; each pick is big enough to feel; chests give upgrades without a choice screen; a rarer, stronger card now and then is a
small jackpot. A 5-minute phone run should therefore have about 10 screens, not 18.

**Engine 3 changes (all in `daily-run-engine.ts`, both copies, `ENGINE_VERSION = 3`):**
- the curve above: first card at 2 XP, then n² + 7n − 6;
- rare cards: one in five, +2 levels (drawn from the offer stream after the shuffle, so offers still depend only on seed, level,
  reroll and what you hold);
- elite chests raise two things;
- 4 weapon and 4 relic slots, so offers land on what you hold more often and builds reach their awakening;
- relic levels about 1.5 times stronger (each pick matters more).

**Phone (renderer only, the bot's rules unchanged):** each upgrade card shows its numbers (Damage 21 → 24, Every 0.7s → 0.67s,
+15% → +30% damage) instead of a sentence to read; a rare card has a violet frame and a "Rare +2" badge and plays the chest sound;
pips show what you have and what the card adds; the card screen shows your build (weapons and relics with their level); cards
ignore taps for 350 ms so a thumb still steering cannot pick by accident; a chest shows what it raised under the timer; the
experience bar eases, has a bright tip and shimmers when the next card is close.

**Sim** (`npm run daily-run:sim -- --days 300 --pace`), engine 3:

| Player | Hero | Median time | Died before 2:30 | Boss down | Avg level | Card screens (engine 2 → 3) | Gap between screens |
|---|---|---|---|---|---|---|---|
| kiter | Warrior / Mage / Rogue | 4:38 / 3:07 / 4:16 | 1% / 20% / 7% | 25% / 28% / 32% | 11.8 / 9.1 / 10.9 | 16.2 → 9.6 | 11.8 s → 21.1 s |
| greedy | Warrior / Mage / Rogue | 4:36 / 4:22 / 4:30 | 2% / 9% / 3% | 44% / 59% / 46% | 12.0 / 10.8 / 11.5 | 17.6 → 10.4 | 11.2 s → 20.5 s |

- Screens per minute for a good run: 2.4 / 2.3 / 2.7 / 2.1 / 0.8 (engine 2: 2.5 / 3.8 / 4.9 / 4.2 / 1.9). The first card still comes
  at about 16 s (engine 2: 24 s).
- A good player still beats the boss on about half the days (44-59%, engine 2: 48-67%). The kiter, who takes the first card
  without reading, falls a little more (25-32%, engine 2: 31-40%): choosing well matters more now, which is the point.
- Replay: median 30 ms, worst 112 ms over 180 runs (under the 150 ms target). Log size: median 4.5 KB, largest 9.4 KB.

**Release order.** The bot serves one engine version. Ship the phone build with engine 3 first; when Google Play has approved it
(and the members have it), deploy the bot at the start of a Dungeon day (10:00 UTC), after the usual backup. Until then the new app
sees engine 2 on the bot and offers practice; after it, the 0.10.0 app shows "Update the app to play today's run".

## 5d. WoW feel, all original (owner decision, 6 December 2026)

Kevin: "there is no recognisable thing from wow forever". He chose "WoW feel, all original (safe)": the game
borrows the habits of an MMO, never Blizzard's names, art, music or logos. Real dungeon, boss, zone or race names
and Horde/Alliance need his yes first. Everything ships with engine 3 (unreleased, PR #1492).

**Nine classes with roles.** `HEROES` in the engine. `sig` is extra % damage with the class's own starting
weapon, `regen` is Health per minute.

| Class | Role | Health | Speed | Starts with | Armour | Haste | Crit | Regen | Sig |
|---|---|---|---|---|---|---|---|---|---|
| Warrior | tank | 140 | 100 | cleave | 2 | 0 | 0 | 0 | 0 |
| Paladin | tank | 140 | 96 | lantern | 1 | 0 | 0 | 6 | 400 |
| Hunter | damage | 130 | 110 | bone spear + caltrops | 1 | 35 | 5 | 0 | 150 |
| Rogue | damage | 115 | 115 | knives | 0 | 0 | 10 | 0 | 0 |
| Priest | healer | 110 | 102 | frost orbit | 0 | 5 | 0 | 12 | 300 |
| Shaman | healer | 115 | 102 | chain spark | 1 | 0 | 0 | 6 | 120 |
| Mage | damage | 100 | 105 | ember bolt | 0 | 10 | 0 | 0 | 0 |
| Warlock | damage | 135 | 100 | caltrops | 0 | 20 | 0 | 10 | 360 |
| Druid | healer | 120 | 108 | frost orbit | 1 | 0 | 0 | 8 | 260 |

Sim, 300 days, every class (`npm run daily-run:sim -- --days 300 --pace`), average score by player model:
greedy 6,173 (hunter) to 7,452 (mage), kiter 5,025 (mage) to 6,394 (priest). No class is more than ~20% from
another for a skilled player. Pacing held: greedy 10.3 card screens a run, median gap 20.4 s, first card at
21.8 s. Replay of a full log: median 32.5 ms, worst 119 ms; largest log 9.9 KB.

**Play as your character.** The Play tab reads the member's linked characters (`/api/v1/me/characters`), maps
the class name in English, French, German or Spanish (`mobile/src/play/heroes.ts`) and offers them as "Play as"
chips, main first. Otherwise a 3x3 class grid with portraits, class colors and role marks.

**MMO screen.** Player unit frame (class ring, portrait, level, Health numbers), target frame (nearest elite in
gold, the boss in red with a skull), action bar with the weapons' cooldowns and an orange glow when awakened,
loot quality colors on cards (green new, blue upgrade, purple rare, orange awakening), score shown as gold
("75g 30s", 1 point = 1 silver), an easing XP bar.

**Dungeon habits.** Raid-warning banners when an elite arrives ("Mire Hag approaches!", horn), at enrage and when
the boss comes; original boss yells in red italics at arrival, half Health, enrage and death
(`mobile/src/play/hud.ts`, English and French); loot beams on elite and boss kills.

**Guildmates' ghosts.** The daily answer carries `ghosts`: up to 3 of today's best finished runs of the same
engine version, not the member's own (name, class, log, score). The phone replays each log alongside the
player's run (`mobile/src/play/ghosts.ts`, catches up at most 8 steps a frame), drawn translucent with a class
halo and shown as party frames. Logs are deterministic, so a ghost moves exactly as the real run did. Added to
`docs/PRIVACY.md`.

## 6. The bot's role

Same routes as version 1, under the phone app's companion sign-in, with the guild chosen by `?guild=`:

- `GET /api/v1/me/daily-run?guild=ID`. Unchanged shape: `{ enabled, member, day, seed, engineVersion, nextDayAt, me, streak, board, week }`.
  `me` adds `log` (for a resume) and `seconds`/`kills`; board rows add `seconds` and `kills`.
- `POST /api/v1/me/daily-run`, with body `{ guild, day, engineVersion: 2, hero, log?, final? }`. It checks the day (today, or
  yesterday's open run within the grace), the engine version, the prefix rule and the size (at most 64 KB), replays, and answers
  like the GET. `final: true`, or a log whose replay has ended, finishes the run.
- A run from engine version 1 gets `409 version`. Version 1 never reached a phone, so no member sees this.
- `DAILY_RUN=off` hides the game, as before. The default is on.
- **Weekly report** (#1470): unchanged. The member with the highest total of the week's scores gets a line on the weekly card and
  in the text.
- **Housekeeping:** the scorer for abandoned runs runs with the existing hourly job.

Community points for streaks are an owner decision and are not built.

## 7. The phone app

- **Where.** In the Play tab, the third of the bottom tabs (owner decision, 6 December 2026): Guild, Stats, Play, News, Me, with
  Alerts moved into Me as "Notifications". The tab opens on today's door: the day's crypt and boss, my streak, Start or Resume, the
  guild board, and Practice.
- **Controls.** Drag anywhere to steer. A floating stick appears where the finger lands, and lifting the finger stops the hero. The
  Pause button sits at the top right; level-up cards are large buttons near the bottom of the screen, in thumb reach.
- **Look.** A top-down view of a torch-lit crypt. Sprites come from one texture atlas (heroes, monsters, shards, projectiles) drawn
  in a single pass; the hit flashes and damage numbers are kept small for clarity. The art is original, generated in code first
  (SVG layers rendered by `sharp` into an atlas, as in version 1). Painted sprites can replace it later under the same names.
- **Sounds.** Short original effects (hit, shard, level-up, boss horn), made by a script (`mobile/scripts/gen-play-sfx.mjs`,
  synthesized WAV), played with `expo-audio`. They are muted when the phone is on silent, with a switch in the pause menu.
  Haptics are light on level-up and on a hit taken.
- **Result.** Score, time, kills, boss down or not, the best weapon, today's guild board, the week, and Practice.
- English and French. Signed out, or in the sample guild, the game plays as practice and the board is hidden.

## 7b. Renderer: react-native-skia (chosen)

It must be smooth on mid-range Android phones (the Play Store audience): about 200 moving sprites at 60 frames a second.

| | react-native-skia + Reanimated | A canvas game loop in Expo |
|---|---|---|
| How it draws | Skia on the GPU (the engine Chrome and Flutter use), sprites from an atlas in one `drawAtlas` call | Either `expo-gl` + `expo-2d-context` (a 2D canvas on WebGL), or an HTML `<canvas>` inside `react-native-webview` |
| Frame timing | Drawn on the UI thread from Reanimated shared values, so a busy JS thread does not stutter the picture | expo-2d-context: every draw call crosses from JS, too slow for 200 sprites. WebView: a second JS engine, with touch and pause crossing the bridge |
| Shared engine | The engine runs in the app's own JS (Hermes) and is the same file the bot replays | WebView: the engine is bundled again into the page, a second copy to keep identical |
| Web preview | CanvasKit (WebAssembly) in the browser, so the Expo web preview used for testing still works | WebView has no web build; expo-2d-context is unmaintained |
| Cost | Two native modules (`@shopify/react-native-skia`, `react-native-reanimated`), about +5 MB to the APK, and a new store build (not an over-the-air update) | Also a native module (WebView), also a new store build |

**Choice: react-native-skia with Reanimated.** It is the only option that draws a few hundred sprites in one GPU call with the frame
loop off the JS thread, and it keeps one engine file for phone and bot. Expo supports both libraries (`npx expo install` picks the
versions that match SDK 58). The loop:
- JS runs the engine at 30 steps a second with an accumulator on `requestAnimationFrame` (Hermes handles 180 monsters in well under
  a millisecond a step);
- after each step, JS writes a packed `Float32Array` of sprite positions and frames into a shared value;
- the Skia `Atlas` on the UI thread interpolates between the last two steps every frame.

A low-end safeguard: below about 45 frames a second for 3 seconds, the game drops hit particles and the light flicker.

## 8. Status, what is left, and how to continue

This section is the hand-over: a new agent can continue from this doc alone. Status as of 6 December 2026.

### 8a. Done

| PR | What | State |
|---|---|---|
| #1465 | Version 1 (card game) engine, sim, tests | Merged in `main`, never deployed. Its engine is replaced by 8b step 2. |
| #1466 | `DailyDungeonRun` table (migration `20270408120000_daily_dungeon_run`), `GET/POST /api/v1/me/daily-run`, Worker allow-list, Delete my data | Merged, never deployed. Kept and extended by 8b step 3. |
| #1468 | Version 1 phone screens | Closed without merging (does not match version 2). |
| #1470 | The week's winner on the weekly report card and text (`dailyRunWeekWinner`, Tuesday's to Monday's Dungeon day) | Merged. Works unchanged with version 2. |
| #1471 | This doc, version 2 | Merged. |
| #1473 | Play tab: Guild, Stats, Play, News, Me; Alerts moved into Me > Notifications; Play shows a "coming in the next app update" card (`mobile/src/play/PlayTab.tsx`) | Merged. |
| #1478 | Engine version 2 (`daily-run-engine.ts` and its phone copy), the v2 sim and section 5b, and bot version 2 (below) | Merged and deployed 6 December 2026 (owner's "merge and update everything so we are live"; bot live on 777d5d8a). |
| (phone PR) | Phone game, step 4: Skia renderer (`render.ts`, `fx.ts`), original atlas and sounds (`gen-play-art.mjs`, `gen-play-sfx.mjs`), floating stick, session loop, checkpoints and resume (`session.ts`, `save.ts`, `daily.ts`), level-up cards, result screen, Play tab door, privacy text; phone 0.10.0 | Open. Needs a store build (new native libraries). |
| (in #1478) | Bot version 2: migration `20270410090000_daily_run_log` (`log TEXT`), `POST` takes `{ guild, day, engineVersion: 2, hero, log?, final? }` with the prefix rule (`extendsLog`) and a replay, `GET` adds `me.log`, `seconds`, `kills`, abandoned runs scored by the hourly job (`scoreAbandonedDailyRuns`) | Open. Not deployed: deploy after 9 December and time a replay on the A1 server. |

Version 1 files now in `main`, all to be **replaced** (not kept beside version 2):
- `src/services/daily-run-engine.ts` and its byte-identical copy `mobile/src/play/engine.ts`;
- `scripts/daily-run-sim.ts` (`npm run daily-run:sim`);
- `tests/daily-run-engine.test.ts`.

`src/services/daily-run.ts` (day helpers, streak, boards, prefix rule, grace, `DAILY_RUN` switch) and
`tests/daily-run-service.test.ts` are **extended**.

### 8b. What is left, in order (one PR each, each with tests and CLAUDE.md's four checks)

1. **Merge #1471 and #1473.** Done.
2. **Engine version 2.** Done (see 8a and section 5b). Replace both engine copies with the fixed-step survivors engine of sections 2 to 5, with
   `ENGINE_VERSION = 2`.
   - Suggested API: `createRun(seed, hero)`, `step(run, stick)`, `choose(run, index)`, `reroll(run)`, `encodeLog`/`decodeLog`,
     `replay(seed, log)` (returns null on an invalid log), `scoreOf`, plus sprite lists for the renderer.
   - Tests:
     - the same log gives the same state and score;
     - two different movement logs see the same level-up offers at each level;
     - the two copies are identical;
     - no float or `Math.*` call (a grep test);
     - the replay of a 6:00 run stays under the time budget.
   - Rewrite `scripts/daily-run-sim.ts` with scripted players (still, runner, kiter, greedy picker) over 300 days. Report:
     - survival time and boss kill rate per hero;
     - the replay time per run.
   - Tune the numbers until the targets of section 4 hold, and write the results into a new section 5b.
3. **Bot version 2.** Done in code (see 8a); deploy and the A1 replay timing are part of step 5.
   - Hand-written migration adding `log TEXT` to `DailyDungeonRun`.
   - `POST` takes `{ guild, day, engineVersion: 2, hero, log?, final? }`. It checks: the size (at most 64 KB), the prefix rule on
     the decoded log, and replays. Version 1 bodies get `409 version`.
   - `GET` adds `me.log`, `seconds` and `kills`.
   - Score abandoned runs in the existing hourly job.
   - Keep `DAILY_RUN=off`. Measure the replay time on the A1 server before turning it on; move to a worker thread if it is over
     150 ms.
4. **Phone game.** Done in code (see 8a); the store build is part of step 5. Preview it on the web: `CI=1 npx expo start --web` in
   `mobile/` after copying `node_modules/canvaskit-wasm/bin/full/canvaskit.wasm` to `mobile/public/` (gitignored).
   - Native libraries: `npx expo install @shopify/react-native-skia react-native-reanimated expo-audio`. Check that they match
     Expo SDK 58 and React Native 0.88; this needs a **new store build**.
   - Asset scripts:
     - an atlas generator (`mobile/scripts/gen-play-atlas.mjs`, SVG to `sharp`, original art);
     - `mobile/scripts/gen-play-sfx.mjs` (synthesized WAV).
   - Game:
     - the floating-stick drag control;
     - the 30 Hz engine loop plus the Skia `Atlas` renderer interpolating on the UI thread;
     - pause on `AppState` change and at level-up, with the 3-second countdown;
     - level-up cards in thumb reach.
   - Around the game:
     - result and boards;
     - checkpoints (every 30 s and on background) and resume from the phone's saved log or the bot's `me.log`;
     - practice with a random seed.
   - `PlayTab.tsx` becomes the door: today's crypt and boss, streak, Start/Resume, board, Practice.
   - Update `docs/PRIVACY.md`: the daily log and score go to the bot and are shown to the guild; practice stays on the phone. Then
     run `node mobile/scripts/gen-privacy.mjs`.
5. **Release.**
   - Bot: done 6 December 2026 (owner overrode the 10 December hold). `DAILY_RUN` is on unless set to `off`; still time a replay on the A1 server.
   - Worker: redeploy `worker/index.mjs` if that has not happened since #1466, which added the `/api/v1/me/daily-run`
     allow-list.
   - Phone: a store build of the app, which bumps the phone version only, not the product version.

### 8c. Open questions (owner)

- **Name:** "Daily Dungeon Run" (French "Donjon du jour") is the working name. Keep it, or choose a game name?
- **Score weights** (section 4) and the 4:00 boss are first guesses; the sim in step 2 may change them.
- **Community points** for streaks or the weekly winner: not built; an owner decision.
- **Art:** the sprites are drawn in code first. Should painted sprites replace them (artwork is pre-approved; no paid account
  without asking)?
- **Low-end phones:** the oldest Android the owner wants to support. That sets the 180-monster cap and the effect cutbacks.

### 8d. Notes for whoever continues

- **Previewing the phone app in a browser (Expo web).** In a worktree where `mobile/node_modules` is a link to another checkout,
  the default `main` entry bundles the other checkout's app. To preview:
  - Temporarily add `mobile/index.verify.js`:
    `import { registerRootComponent } from "expo"; import App from "./App"; registerRootComponent(App);`
  - Set `"main": "index.verify.js"` in `mobile/package.json`.
  - Run `node mobile/node_modules/expo/bin/cli start mobile --web --port 8098` with `CI=1`.
  - Revert both before committing. With `CI=1` there is no reload on change, so restart after each edit.
  - Skia on the web loads CanvasKit (WebAssembly); the preview needs `LoadSkiaWeb` before the game screen renders.
- Never start the bot itself from an agent session (CLAUDE.md); test the routes through `tests/daily-run-service.test.ts` fakes.
- The engine must stay import-free and integer-only: the bot's replay is the only source of a score.

## 9. The standalone game (owner, 7 December 2026)

Kevin: the Daily Dungeon Run becomes a complete standalone game (campaign, co-op dungeons, co-op raid bosses), the same game
as Guilded's Play tab, with shared scores. Plan and phases: https://claude.ai/artifact/JPBnRtYaxii4JwN91SEx2V (phase 1 shared
engine, 2 app shell and shared scores, 3 campaign, 4 co-op dungeons over a lockstep relay on the bot server, 5 raid bosses,
6 Play closed test once phase 4 is in).

**One code base, two apps.** The standalone app is not a second project: `mobile/` builds it with `APP_VARIANT=game`
(`mobile/app.config.js`): its own name, store id and Expo project (`EAS_GAME_PROJECT_ID`; it never falls back to Guilded's,
whose over-the-air updates would otherwise reach Guilded's players), none of Guilded's web links. `App.tsx` shows
`src/game/GameApp.tsx` instead of Guilded's tabs. The game is called **Trash Pull** (owner, 7 December 2026; store title "Trash Pull: Raid
Night Time Killer", a game for the wait before and between raid pulls), id `top.kcaron.trashpull`, Expo slug `trash-pull`.
Name checks: no game, app or game trademark found under it (Play, App Store, Steam, web); trashpull.com belongs to a
driveway trash-can product, so the site will use another domain; a formal USPTO and CIPO check comes before the store listing.

**One engine.** `src/services/daily-run-engine.ts` is the only source; `npm run daily-run:sync` copies it to
`mobile/src/play/engine.ts` (`-- --check` fails on drift; tests check both ways). The bot keeps replaying every run with the
original, for both apps. The engine stays outside `mobile/` because the bot's release package leaves `mobile/` out.

Preview the game variant on the web: `APP_VARIANT=game CI=1 npx expo start --web --port 8099 --clear` in `mobile/` (`--clear`
because Metro caches the app config of the last variant).
