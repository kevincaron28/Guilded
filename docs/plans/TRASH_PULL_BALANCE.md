# Trash Pull balance patch (24 December 2026)

What the patch changes and what it measures, for the one-minute fights (version 1.3.0). The daily crypt and co-op give exactly
the same results as before. Nobody loses progress: heroes, gear, stars, keys and unlocks stay as they are.

The numbers come from scripted players who fight whole campaigns with all nine heroes (`scripts/trash-pull-balance-sim.ts`).
They compare one version with another well, but they aren't people: a real player can do better or worse. "Before" is the test
version with all six changes.

## What changed

1. **The climb.** The first four fights hit softly, then each zone hits harder than the last. Before, an ordinary player won almost
   as easily in the last zone as in the first.
2. **Being mobbed hurts.** One monster that touches you is a scratch; a heap on you hits almost four times as hard. Fewer
   hits land, and each one matters. Arrows and hexes in the air are capped, so there is always a gap to slip through.
3. **The PULL is worth timing.** It heals 2% to 24% of your Health and hits the boss harder the closer the horde stands, and the
   button shows how much it would heal right now. Kills made while it is ready count toward the next one, so waiting costs little.
4. **Bosses are a fight.** They act more often, have more Health in late zones, and stand at least nine seconds.
5. **Cards.** Throwing Knives and Ember Bolt no longer beat every other spell in a hero's hands, and weak ones (Chain Spark, Lantern,
   Frost Orbit, Whetstone, Lucky Coin, Swift Boots) count for more. Rime Sigil is offered only to a hero who can slow monsters.
6. **Healing from kills has a limit**, so no hero stands still in the horde and lives for ever.
7. **All nine heroes were set again** to win about as often as each other.
8. **Events, the Frost Crypt and Endless** were set again. Endless now gets harder every minute. While testing, a Warlock could last the whole 30 minutes before that rule.
9. **Renown and embers pay two thirds a fight.** Fights are shorter, so more of them fit in an hour. For the same wins, an hour still pays about one and a
   half times what it pays in today's released game (2.3 times without this). Gold and experience are untouched, at 2 to 2.5 times.
   One number sets it: `BLITZ_LONG_PAY` in `mobile/src/campaign/account.ts`.

Timing the PULL was also tested by itself, 648 fights for each player with the same heroes: 81% won when it was kept for when it counts, 74% when
it was used the moment it was ready.

## The numbers

### First try, by zone

| Zone | Before | Now | Now, heroic replays |
| --- | ---: | ---: | ---: |
| 1. Brightvale | 100% | 92% | 100% |
| 2. Harrowfields | 85% | 84% | 99% |
| 3. Gloamwood | 98% | 88% | 98% |
| 4. Mirefen | 86% | 74% | 86% |
| 5. Sunscar | 93% | 80% | 82% |
| 6. Frosthollow | 93% | 75% | 67% |
| 7. Cinderdeep | 98% | 81% | 66% |
| 8. Blightmarch | 93% | 69% | 57% |

### First try, by hero

| Hero | Before | Now |
| --- | ---: | ---: |
| Warrior | 96% | 78% |
| Paladin | 99% | 81% |
| Hunter | 94% | 88% |
| Rogue | 96% | 83% |
| Priest | 89% | 77% |
| Shaman | 85% | 77% |
| Mage | 89% | 78% |
| Warlock | 97% | 84% |
| Druid | 93% | 78% |

### By kind of player

("Now" for the last four comes from fewer fights: every fourth stage.)

| Player | Before | Now |
| --- | ---: | ---: |
| An ordinary player: reacts late, takes any card | 93% | 80% |
| A skilled player | 98% | 92% |
| Presses PULL the moment it is ready | 91% | 78% |
| Keeps the PULL for when it counts | 92% | 79% |
| Wanders without looking | 70% | 35% |
| Stands still | 22% | 2% |

### How close the wins are

|  | Before | Now |
| --- | ---: | ---: |
| Lowest Health in a win (middle one) | 66% | 52% |
| Wins that dipped under 30% Health | 11% | 29% |
| Wins that never fell under 70% | 41% | 27% |
| How long the boss stands | 10 s | 13 s |
| Hits taken in a fight | 20 | 13 |

### By kind of fight, now

| Fight | First try |
| --- | ---: |
| Hunt | 77% |
| Hold | 84% |
| Elite | 87% |
| Zone boss | 78% |
| Dungeon | 82% |

An ordinary player clears a stage by the first try 80% of the time, by the second 94%, by the third 98%. 7409 fights were played for "now", 2000 for "before".

### Cards: how much more (or less) often a fight is won with it among the first three

| Card | Now |
| --- | ---: |
| Ember Bolt | +8 |
| Throwing Knives | +5 |
| Cleave | +4 |
| Caltrops | +4 |
| Heart Charm | +4 |
| Lantern | +2 |
| Hourglass | +1 |
| Bone Spear | -1 |
| Whetstone | -1 |
| Iron Skin | -1 |
| Frost Orbit | -2 |
| Swift Boots | -3 |
| Chain Spark | -4 |
| Grave Dust | -4 |
| Lucky Coin | -8 |

### Event fights (The Great Pull), by hero level

| Level | Won |
| --- | ---: |
| 1 | 94% |
| 5 | 88% |
| 20 | 79% |
| 40 | 73% |
| 60 | 72% |

### The Frost Crypt event, by hero level

| Level | Won |
| --- | ---: |
| 1 | 84% |
| 10 | 82% |
| 30 | 84% |
| 60 | 72% |

### Endless: how long a run lasts

| Hero level | Middle run | Longest of 45 |
| --- | ---: | ---: |
| 5 | 6:31 | 11:11 |
| 20 | 4:58 | 9:35 |
| 45 | 3:32 | 7:07 |

### Keyed dungeons

A finished level-60 hero reaches key 6 to 8 in ten tries, and each key past that is harder, with no last one.

## Left for later, for Kevin to pick

- **The daily crypt and co-op** were not changed. Co-op dungeons and raids still use the longer fights and the older balance.
- **Lucky Coin** is still the weakest relic for a first pick.
- **Hard replays of the first three zones** are easy for a hero who has finished the campaign; the challenge starts at zone 4.
