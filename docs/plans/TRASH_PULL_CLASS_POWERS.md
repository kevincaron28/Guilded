# Trash Pull: powers that belong to one class (design 27 December 2026, built 28 December)

Kevin, 27 December 2026: "the power ups all seem similar and everything happens wuickly, should we have powerups specefic to each class, so not
every class seems the same?" 28 December: "Build them", then "make the new classes for 1.3.4". So the first wave (nine signature powers, nine PULL
endings, a class card in every hand, half the spells a class, 3.5 s to read) is built for **1.3.4**, the launch version. The second wave (about twenty
more class cards) is not. Merging and each release stay his own yes.

## What is built (28 December 2026)

The rules live in `src/services/daily-run-engine.ts` (`POWERS`, `ENDINGS`, `CLASS_SPELLS`, `POWER_TUNE`), copied to `mobile/src/play/engine.ts`. A fight has
them only when its mods say `powers: true`. The calendar item `powers` (`mobile/src/game/unlocks.ts`, `site/trash-pull-calendar.json`) switches them on
from launch, and the website's calendar can switch them off again without a new Play upload: set
`"powers": "2039-12-31"` (a missing line, "off" or a year past 2039 leaves them on). Phones pick it up within about an hour, a fight under way keeps them. The daily crypt and the weekly race never have them.

What changed from the design below while balancing:

- Circle of Light and the Sunrise take 30% of the harm away, not half. Full Circle is a chance of 33 / 50 / 100%, not a fixed count.
- The mage's frozen monsters take 50% more damage. The druid's roots hold every monster. The shaman's sparks jump twice more in one-minute fights.
- In dungeons and raids there is no PULL: a hero's ending goes off after each 100 kills of the party. Wolf, totem, star and curse have their own party
  numbers, and the world is tougher (`POWER_SCALE`, `POWER_RAID_SCALE` in `mobile/src/coop/party.ts`).
- A party gets the powers only when every phone in it has them, so an older game still plays along by the old rules.
- The class card fault named below was already fixed by the time this was built.

First tries won, by scripted players walking the campaign (they are not people):

| | Today (144 each) | With powers (288 to 576 each) |
| --- | ---: | ---: |
| Warrior | 76% | 76% |
| Paladin | 82% | 84% |
| Hunter | 80% | 83% |
| Rogue | 81% | 81% |
| Priest | 76% | 81% |
| Shaman | 78% | 83% |
| Mage | 76% | 78% |
| Warlock | 80% | 81% |
| Druid | 78% | 80% |

Give or take 7 points today, 3 to 5 with powers. Cards two classes are offered in common: 36% (was 79%). Class cards taken: 2.9 of 6.7 (was 0.8). First
card 3.7 s in. Dungeons with three scripted players: 85% won (81% before); with AI allies nearly always won (99%, 93% before).

Speed, the game's own work and drawing calls, new against old: a solo frame 1.2 to 1.9 ms against 1.7 to 1.9, the slowest in a hundred 3.5 ms both; a
party of five 0.77 against 0.63 ms. Measured in a slow interpreter, not on a real phone, and without the graphics chip's share.

## What the game does today (measured, main 5013d64)

1,711 scripted fights: every class walks the whole campaign twice, taking any card, as in `TRASH_PULL_BALANCE.md`. They are not people.

| | Today |
| --- | ---: |
| Cards two classes are offered in common | 79% |
| Cards taken in a fight (dungeons aside) that belong to the class | 0.8 of 6.9 |
| Fights won without a single class card | 40% |
| Hands with a class card in them | 37% |
| First card | 2 s into the fight, then one about every 7 s |
| Time to read a hand | 2.2 s (nothing can be tapped in the first 0.35 s) |
| Words in a hand (middle one) | 19: about 5 s at an ordinary 236 words a minute |
| A hunt, from first step to the boss's fall | 39 s of fight, about 50 s with the cards |
| Kills in a hunt | about 50 a second |

Why the classes feel alike, in the code:

- **27 class cards exist but share 14 effects.** Paladin, Priest and Shaman have the same heal; Warrior, Priest and Druid the same block; Paladin, Shaman
  and Druid the same thorns. Most only change a number nobody sees (`FEATS` in `src/services/daily-run-engine.ts`).
- **Every class is offered every other class's own spell.** The store picture of the level-up shows a mage being offered the warrior's sword.
- **Priest and Druid start with the same spell**, Frost Orbit.
- `blitzOffers` puts at most one relic or class card in most hands, and never a class card in the middle, the one taken when time runs out.

**A fault found on the way (dungeons and raids with allies or friends):** `memberOffers` does not tell `offersFor` which class cards a hero already holds. A class card is
dealt again at the level it already has, or lower, and taking it then does nothing or weakens the hero. In 24 scripted dungeons with three
heroes, 187 class cards were offered to a hero who already held them: 131 changed nothing, 28 lowered the card. None ever passed level 2 of 3. The fix is
one field, but it changes what every phone steps, so `coop/rules.ts` needs its version raised with it.

## What other games do

| Game | How its heroes differ |
| --- | --- |
| [Hades II](https://www.videogamer.com/guides/hades-2-boons-list) | Each god has one effect of their own: Zeus blitzes, Demeter freezes, Hestia burns. Its makers [threw out ideas that were "too same-y or too complicated"](https://gamedeveloper.com/design/how-supergiant-added-new-goddess-demeter-to-i-hades-i-pantheon) |
| [Deep Rock Galactic: Survivor](https://www.switchbladegaming.com/co-op-games/deep-rock-galactic-survivor-build-guide/) | The class decides which weapons can be offered at all, and [each class variant has its own rule](https://techraptor.net/gaming/guides/deep-rock-galactic-survivor-classes-guide) (every 100 shots release 8 big ones) |
| [20 Minutes Till Dawn](https://20minutestilldawn.wiki.gg/wiki/Character_upgrades) | 3 upgrades only that hero can take (5 for the first hero), with their own border colour |
| [Brotato](https://store.epicgames.com/news/our-brotato-guide-highlights-the-best-spuds-to-take-into-battle) | One rule a character that changes how you move or buy: one loses its armour when it stands still |
| [Archero](https://gamedeveloper.com/design/finding-the-fun-archero-part-1---gameplay) | Three choices at a time, taken between rooms, never in the middle of a crowd |

Reading speed: [236 words a minute](https://www.bps.org.uk/research-digest/most-comprehensive-review-date-finds-average-persons-reading-speed-slower) on average, in English.

What fits a one-minute fight: **one rule you can see**, that changes what your thumb does, from the first card. More numbers on more cards would not help.

## The design

1. **A signature power for each class**, always in the first hand.
2. **The PULL ends differently for each class.** Nothing to read or choose, and it is pressed about five times a fight.
3. **A class card in every hand**, the first hand all class. In time four class cards a class: the signature and three more.
4. **Half the spells for each class**: its own and those that suit it, never all of them. The relics stay shared. So a class chooses from 4 cards of its own
   and about 10 shared ones (4 spells, 6 relics; 6 spells from 9 February, when four more arrive).
5. **Time to read**: 3.5 s instead of 2.2 (a tap still ends it), four words at most under a name, and the first card at 4 s instead of 2. The crowd
   stays as it is. A hunt goes from about 50 to about 55 s when every hand runs its whole time. Settings already has "Cards: take my time".

### The powers

Numbers are for levels 1, 2 and 3. The signatures were tried in the prototype; the others are ideas with starting numbers. "Kept" is in the game today. Pictures: one a class, made of the game's own art.

| Class, how it plays | The PULL ends with | Signature | Second wave |
| --- | --- | --- | --- |
| **Warrior**: dive into the heap | Ground Slam: elites and bosses stunned 2 s | **Full Circle**: every 3rd / 2nd / every swing spins all around for triple damage. A golden ring of steel | Thick of It: up to +60 / 90 / 120% attack speed with monsters close. Earth Crack: swings split the ground ahead, 40 / 70 / 110. Red Fury (kept) |
| **Paladin**: hold the light | Sunrise: burning light stays 5 s | **Circle of Light**: 6 s of every 8, a circle on the floor; inside, +60 / 100 / 150% damage and half harm | Returned Blow: each blow bursts out, 60 / 110 / 170. Second Lantern: one stays behind 5 s. Dawn's Mercy (kept) |
| **Hunter**: let the pack do it | Snare Ring: six traps around you | **Loyal Wolf**: a wolf hunts beside you, 60 / 100 / 160 a bite | Long Shot: spears up to +60 / 100 / 150% the farther they fly. Trip Wire: deaths in traps blast, 40 / 70 / 110. Hawk's Eye (kept) |
| **Rogue**: never stop moving | Into Smoke: untouchable 2 s | **Never Still**: moving unhurt for 4 s builds up to +60 / 100 / 150% attack speed; a hit empties it. Shadows trail behind | Both Ways: knives fly behind too, 50 / 75 / 100%. Marked Prey: the toughest takes +50 / 80 / 120%. Final Cut (kept) |
| **Priest**: light that overflows | Mercy: heals the whole party, the rest becomes shield | **Overflowing Light**: a shield of 15 / 22 / 30% Health refills by itself and bursts when it breaks, 270 / 396 / 540. The ice shards turn to light | Pillar of Light: every 5 s on the toughest, 150 / 240 / 360. Kind Souls: a spirit every 25 / 20 / 15 kills. Quiet Prayer (kept, heals partners too) |
| **Shaman**: build your storm | Sky Strike: every monster pulled adds to one bolt on the strongest | **Totem Ring**: a totem every 5 s, 80 / 125 / 190 a zap | Conductors: sparks jump again from totems. Spring Totem: 2 / 3 / 4% Health a second beside it. Forked Sky: every 4th spark splits |
| **Mage**: big bangs, thin robe | Frozen Heap: elites and bosses frozen 2 s | **Falling Star**: every 6th cast, a star on the thickest heap, 260 / 420 / 620 | Wildfire (Ember Seed, kept). Cold Step: hit, you slip away and leave a frost blast, every 10 / 8 / 6 s. Clear Mind: +40 / 70 / 110% while unhurt for 5 s |
| **Warlock**: everything rots | Soul Toll: every 10 pulled, +1% damage to the end (30% at most) | **Creeping Curse**: hits rot for 3 s, 6 / 10 / 16 three times a second, and the fallen pass it on to two more. Green threads | Hungry Pools: pools grow as monsters die in them. Blood Price: spells cost Health, hit +60 / 90 / 120%. Great Hand: every 8 s, 200 / 320 / 480 on the toughest |
| **Druid**: change shape | Deep Roots: elites and bosses held 2 s | **Great Bear**: the PULL turns you into a bear for 6 / 8 / 10 s: +4 armour, claws all around, 70 / 105 / 150 | Thorn Path: brambles where you walk, 20 / 35 / 55, and they hold. Full Moon: every 8 s the shards fly out and back. Night Owl: a dive every second, 50 / 80 / 120 |

Names stay our own: no Blizzard names (rule of 6 December). A PULL look from the shop changes the blast's picture; the class ending is a rule on top, so both show.

## What the prototype showed

Branch `claude/trash-pull-class-powers-try` (never merge it): the nine signatures, today's class cards, a class card in every hand and four spells a class. 2,077 scripted fights.

| | Today | Prototype |
| --- | ---: | ---: |
| Cards two classes are offered in common | 79% | 29% |
| Class cards taken in a fight | 0.8 of 6.9 | 2.9 of 6.7 |
| Fights won without a class card | 40% | 0% |
| Damage from the class's own spell and powers (all nine; the shaman lowest) | 31 to 65% | 75 to 91% |
| First try won, all classes | 79% | 71%, before balancing |
| The game's own work for one step of a fight | 0.02 ms | 0.02 ms |

By class, first try, today and prototype: Warrior 76, 82. Paladin 82, 73. Hunter 80, 84. Rogue 81, 82. Priest 76, 65. **Shaman 78, 36.** Mage 76, 65. Warlock 80, 81.
Druid 78, 74. (144 fights each, so give or take 7 points.) Shaman, Mage, Priest and Paladin need more; today's shaman leans on other classes' spells, only 31% of his damage is his own.

Splitting the spells alone, without new powers, wins 63%: less variety and nothing exciting for it. The two belong together.

## Group play and AI allies

- Every phone steps the same fight, so the powers need a new co-op rules version: a phone with an older game can't join a newer one.
- Fix the class card fault above first, or class powers can't grow in a dungeon.
- The PULL does not exist in dungeons with others. Great Bear and the class endings need their own trigger there: after each 60 kills, say.
- Parties gain most: the priest's heal, the shaman's totem and the paladin's circle can serve the whole party. Those need their own balance.
- AI allies pick a rare card or a spell they hold (`allyPick`): they must learn to take their signature. Their steering needs one habit a class, like a paladin who
  stays in the circle and a warrior who walks in.
- With real players the cards have 2 s behind the shield. A longer shield was a trade-off on 26 December (`TRASH_PULL_COOP.md`): measure before changing it.
- The daily crypt and the weekly race never see any of this: 852 of 852 replayed fights came out the same with the prototype's code in place.

## Steps

- [x] Kevin picks: "Build them", for 1.3.4
- [x] Signatures, PULL endings, class hands, spells split, 3.5 s to read, effects, nine icons, French, co-op rules, AI allies
- [x] Every class within 5 points of today's first-try wins, or above
- [ ] Merge (Kevin's yes)
- [ ] Kevin's phone test, a few classes on 1.3.4
- [ ] The second wave: about twenty more class cards, once the first has been played (his yes)
