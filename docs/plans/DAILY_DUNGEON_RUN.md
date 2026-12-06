# Daily Dungeon Run (phone app game)

Owner pick, 6 December 2026: option B of [PHONE_APP_UX_AUDIT_2026-12-06.md](PHONE_APP_UX_AUDIT_2026-12-06.md), "The 5-minute game".
A small dungeon to play in the morning or between raid pulls, the same for every member each day, with a streak and a guild board.

Guilded Clash stays as it is. Daily Dungeon Run is a separate, much smaller game: it shares no rules with Clash, only the app's
look and the sign-in.

## 1. The game in one paragraph

You pick a hero, then walk through five rooms. Every fight plays itself: each round your hero plays the next card of their deck,
then the enemy acts. After rooms 1 to 4 you choose 1 of 3 rewards: a new card for the deck or a blessing (a lasting bonus). Room 5
holds the boss. Health carries from room to room, so a greedy pick early can cost the boss fight. A run takes 4 to 6 minutes with
the fights shown round by round (a Faster switch halves that). Everyone in every guild gets the same dungeon each day; the first
finished run of the day counts, later runs are free practice.

## 2. Rules

- **Day.** A Dungeon day starts at 10:00 UTC (5:00 in Montréal in winter), so a morning and the raid night that follows are the same
  day. The day's key is the UTC date of (now - 10 h), for example `2026-12-07`.
- **Seed.** `seed = fnv1a32("guilded-daily-run:" + day)`. It is the same for every guild, so guilds can compare, and the app can
  compute it offline. The board is per guild.
- **Heroes** (the first pick, always the same three):

  | Hero | Health | Starting deck |
  |---|---|---|
  | Warrior | 70 | Strike, Strike, Raise Shield |
  | Mage | 46 | Firebolt, Frost Ward, Kindle |
  | Rogue | 52 | Quick Cut, Quick Cut, Venom Dart |

- **Fight.** Up to 20 rounds. A round is: your turn (your Block from last round fades, poison on you ticks, you play the next card
  of your deck, the deck cycles), then the enemy's turn (the same three steps with the enemy's move list, which also cycles). From
  round 10 the enemy is Enraged: +2 damage per hit for every round past 9. If round 20 ends with both standing, the hero falls.
- **Effects.** Damage (Block absorbs it first; Strength adds to every hit; Weak takes a quarter off every hit), Block, Heal (never
  over max Health), Poison (stacks; at the start of the poisoned side's turn it deals its stacks and loses one), Strength, Weak (for
  a number of the target's turns), Stun (the target skips its next action; bosses ignore Stun), self-damage.
- **Between rooms.** After every won fight the hero heals 10% of max Health (rounded down), then picks a reward.
- **Rewards.** After rooms 1 and 3: three cards. After rooms 2 and 4: one card and two blessings. Cards come from the
  hero's class pool and the neutral pool; a blessing you own is never offered again. A new card goes to the end of the deck.
- **Rooms.** Room 1 from tier 1, room 2 from tiers 1-2, room 3 from tier 2, room 4 from tier 3, room 5 is one of the bosses. All
  drawn from the day's seed when the run starts, so the whole guild meets the same five enemies.
- **End.** The run ends when the hero falls or the boss falls.

## 3. Pools

Original names only; nothing taken from Blizzard's games (no names, art or logos). The look is "WoW-flavoured" through the
classes (warrior, mage, rogue), the dungeon mood and the painted style, not through borrowed content.

**Cards** (starters first; the exact numbers live in `src/services/daily-run-engine.ts`):

- Warrior: Strike, Raise Shield, Cleaving Blow, Shield Slam, Battle Shout, Iron Wall, Rending Cut, Finishing Blow, Second Breath.
- Mage: Firebolt, Frost Ward, Kindle, Sunburst, Rime Ring, Arcane Volley, Hex of the Toad, Glacier Skin, Starfall.
- Rogue: Quick Cut, Venom Dart, Twin Fangs, Shadow Step, Nerve Strike, Blade Flurry, Opening Gambit, Dirty Trick, Ghost Veil, Nightshade Vial.
- Neutral: Healing Draught, Whetstone, Torch, Buckler, Throwing Axe, Bandage Wrap, Smoke Bomb, War Horn.

**Blessings** (12): Ember Heart (+1 Strength each fight), Stoneskin (start each fight with 8 Block), Second Wind (heal 25% after a
won fight instead of 10%), Vigor (+14 max Health, healed now), Venom Edge (every damage card also adds 1 Poison), Thorns (an enemy
move that hits you costs it 3 Health), Leech (heal a quarter of the damage you deal), Quickened (your first card of each fight is played twice), Last Stand
(once per run, a lethal blow leaves you at 1 Health), Bulwark (your Block cards give 3 more), Hunter's Mark (your first hit of each
fight deals double), Iron Will (you ignore Weak and heal 3 at the start of each fight).

Enemy Health and hits are scaled per tier by `TIER_HP_PCT` and `TIER_DMG_PCT` in the engine, the balance knobs.

**Enemies** (tier 1): Crypt Rats, Bog Lurker, Bandit Cutthroat, Cinder Imp, Thornback Boar. (Tier 2): Bone Archer, Ash Cultist,
Mire Hag, Grave Hound, Rust Golem. (Tier 3): Barrow Knight, Venomweaver, Storm Harpy, Ogre Brute.
**Bosses**: The Ember Abbot, Mother Ysolde of the Webs, The Drowned Warden, Old Grimjaw the Bog King, Countess Vael of the Iron Crypt.

## 4. Score

- 1,000 per room cleared (the boss counts as room 5) and 2,000 more for the boss.
- A won run adds 20 per Health left and 25 per round under 60 rounds in total.
- A lost run adds partial credit for the fight it fell in: 5 per percent of that enemy's Health taken.
- Ties: the earlier finish ranks first.

A perfect day is around 9,000.

## 5. Determinism and what a run stores

The engine is pure TypeScript with no imports: integers only, mulberry32 random numbers kept in the run state, no clock and no
`Math.random`. A run is fully described by `{ seed, picks }`, where `picks` is the list of chosen indexes (hero first, then one per
reward). Replaying the picks gives the same fights, events and score on the bot and in the app.

- The bot keeps one file, `src/services/daily-run-engine.ts`. The app keeps a byte-identical copy at `mobile/src/play/engine.ts`;
  `tests/daily-run-engine.test.ts` fails when the two differ.
- `ENGINE_VERSION` is part of both. The bot refuses a scored run from another engine version (the app then offers practice and asks
  for the app update), so a balance change can never re-score a run in progress.
- **Survives the app being closed.** The app saves `{ day, seed, picks }` after every pick, and the bot keeps the same prefix
  (below). Reopening replays the picks and returns to the same room; the fight that was playing restarts its animation from the
  start, with the same outcome.
- **Once a day.** The first `POST` of the day stores the picks; every later `POST` must extend the stored picks (a different hero
  or reward for an earlier room is refused). When the replay ends, the run is finished and scored, and the day is closed for that
  member. Practice runs are never sent.
- **What the bot stores** (table `DailyDungeonRun`): guild, member, day, engine version, picks, finished, won, rooms cleared, hero,
  score, total rounds, started and finished times. One row per member and day. Nothing else: no device data.
- The game is deterministic and every choice is visible, so a determined player could search all paths on a computer. There are no
  prizes (no gold, no EP/GP, nothing to buy), only the board and a line on the weekly recap, so that is accepted, as in other daily
  roguelites.

## 5b. Balance (engine version 1)

`npm run daily-run:sim -- --days 300`, 6 December 2026:

| Picker | Warrior | Mage | Rogue | Best hero of the day |
|---|---|---|---|---|
| Random rewards: win | 16% | 16% | 15% | |
| Best path: win | 65% | 74% | 63% | 89% |
| Total rounds (best path) | 33 | 28 | 29 | |

A random picker reaches room 4 on average and usually falls to the boss; a perfect player wins about 9 days in 10. Real players
should land between the two. Most-picked blessings in the best runs: Thorns, Venom Edge, Vigor, Quickened. A run is about 30
rounds, about 100 fight lines; at 1.6 s a line plus the picks, that is 4 to 5 minutes.

## 6. The bot's role

Routes, under the phone app's companion sign-in (credential -> Discord user), guild chosen by `?guild=` like the raid recap:

- `GET /api/v1/me/daily-run?guild=ID`: `{ enabled, day, seed, engineVersion, nextDayAt, me, streak, board, week }`.
  `me` is my stored run of the day (picks, finished, score...), `streak` is `{ current, best }` (consecutive days with a finished run,
  counting today or yesterday), `board` is today's finished runs in my guild (top 25 plus me), `week` the last 7 days' totals.
- `POST /api/v1/me/daily-run` `{ guild, day, engineVersion, picks }`: checks the day (today, or yesterday for a run started yesterday
  and still open, until 2 hours after the change of day), the engine version and the prefix rule, replays, stores, and answers
  like the GET.
- The Worker allow-lists both paths.
- `DAILY_RUN=off` in the bot's environment hides the game (GET answers `enabled: false`, POST 404). Default on.
- **Weekly recap.** The guild's weekly report card gets one more line when anyone played that week: the member with the highest
  total of the week's scores ("Daily Dungeon Run: Name, 5 runs, 31,250 points"). It is built inside a try/catch, so a failure only
  drops the line.

Community points for streaks are an owner decision, not built.

## 7. The app

- **Door.** Until the coordinator decides on the Play tab (audit finding 11), a "Daily Dungeon Run" row on the Guild tab's Today
  card opens the game: "Today's dungeon is open", "Streak 4 days", or "Done today: 7,420 points".
- **Screens.** One screen with steps: the day's five rooms and my streak (start), the hero pick, the fight (enemy painting, two
  Health bars, the round lines appearing one by one, Faster and Skip), the reward pick (three cards side by side), the result
  (score, rooms, the guild board, Practice). Signed out, the game is playable as practice with the board hidden.
- **Art.** Room, boss, hero and reward pictures are generated in code (SVG layers rendered by `sharp`, like the first Clash
  scenes), kept in `mobile/assets/play/`, original and text-free. Painted versions can replace them later under the same names.
- English and French, like the rest of the app.

## 8. Build order (pull requests)

1. This doc, the engine, its tests and `npm run daily-run:sim` (a balance report: win rate per hero over 2,000 days with random and
   greedy pickers).
2. The table, migration, the two routes, the Worker allow-list.
3. The app screens and the Today card door.
4. The weekly recap line.

The bot parts are additive (a new table, two new routes, one guarded line), off with `DAILY_RUN=off`. Deploy after the raid launch
of 9 December.
