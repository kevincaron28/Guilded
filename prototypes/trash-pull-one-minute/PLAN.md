# Trash Pull redesign: the plan behind the pictures

24 December 2026. Nothing in the game has changed. The prototype is a feel test on branch `trash-pull-redesign-prototype`, not the game's code.

## The finding

Trash Pull already has a one-minute game with a crowd on screen: the daily crypt. It sits halfway down the home page and counts once a day. The fights a new player meets are the slow ones.

A robot player ran the real fight code 12 times for each row, and the prototype 14 times (medians):

| | On screen at 5 s | at 10 s | at 20 s | Kills by 30 s |
| --- | --- | --- | --- | --- |
| First campaign fight (Mage) | 1 | 2 | 5 | 45 |
| First campaign fight (Warrior) | 4 | 3 | 6 | 45 |
| Daily crypt | 14 | 33 | 58 | 151 |
| Prototype | 27 | 27 | 32 | 587 |

Two more things from the same runs and the code:

- The daily crypt nearly empties once its boss stands: 3 monsters at 0:45. The minute goes quiet where it should peak.
- From the home page, a fight is Play, a briefing card, Start, then 3-2-1. That is two taps, reading, and 2.6 seconds of countdown.

What reads as an app: a page that scrolls, rounded cards with borders, a system font, text explaining each tile, a result screen of boxes.

## The minute

| Clock | What happens |
| --- | --- |
| 0:00 | One tap on PULL!, no briefing, no countdown. A ring of 24 monsters is already on screen. First hit within a second. |
| 0:04 | First card. |
| 0:04 to 0:30 | A new power about every 5 seconds, six in all. Each one changes what you see. |
| about 0:10 | The PULL is ready for the first time, then about every 6 or 7 seconds. |
| 0:21 | An elite, with a chest. |
| about 0:18 | The fourth card always offers your main spell's evolved form. |
| 0:30 to 0:42 | The screen is full. |
| 0:42 | The boss lands on the crowd, and the crowd keeps coming. |
| 0:50 | Frenzy: the light turns red, spells speed up. |
| about 1:00 | The boss falls: slow motion, every monster pops, loot. If it still stands, 12 seconds of overtime. |
| +2 s | Result over the field. One tap starts the next one. |

**Controls.** One thumb: drag to run, tap to PULL. Spells aim and fire by themselves, as now.

**The PULL.** Kills charge it. It drags everything near you into a heap and blows it up, with a count (x46). It gives the game's name a button.

**Hits.** Monsters flash, get knocked back and fly off when they die. A short freeze on the big moments, screen shake, scorch marks, a rising combo, vibration on the PULL, the boss and a hit taken. A setting turns shake and flashes down.

## Level-up cards without a pause

Tried three ways in the prototype, 14 robot runs each, picking in 0.9 seconds, 6 cards a run:

| | Time a run takes | Runs won |
| --- | --- | --- |
| Full pause | 69 s | 13 of 14 |
| Slow motion (about a fifth of the speed) | 66 s | 12 of 14 |
| Full speed | 64 s | 13 of 14 |

Recommended: **slow motion**, with a shield on the hero while the cards are up. The robot cannot say what feels good, only that none of the three is unfair. The reason for slow motion is the thumb: it has to leave the run to tap a card, and at full speed you look away from a moving crowd.

- Three big cards by the thumb: a picture, a name, two or three words. No reading.
- After 3 seconds the middle card, the suggested one, is taken for you. It is never a lost turn.
- The pick ends in a burst that clears space.
- **Co-op:** the fight already goes on while you pick, and it cannot slow down because every phone keeps the same clock. It gets the new cards, the shield and the 3-second pick.
- **Daily crypt:** the clock stays frozen while you pick, as now, so results stay identical and nothing changes on the bot. It gets the new cards and the 3-second pick.
- **More time to read:** a setting, "Take my time", brings back the full pause with no timer.

## What stays, what moves

| Stays | Changes |
| --- | --- |
| 9 heroes, levels, gear, talents, Hall, codex | Campaign hunts, holds and elites become one minute (today the boss comes at 1:06 or later, holds last 1:48) |
| 8 zones and their stages, stars earned | Dungeons and raids stay longer and say so ("3 minutes") |
| Co-op, friends, world board | Rewards per run are set so an hour of play earns at least what it does now |
| Daily crypt: rules, scores, board | New look only |
| Every dated event to May 3 | Same dates. Event fights use the new minute |
| Sign-in gifts and streaks | A medallion on home in place of a box |

**Saved progress:** nothing is lost or reset. No saved field is removed.

**Where the home tiles go:** Heroes, Road (campaign), Fights (crypt, co-op, endless, events), Hall (upgrades, codex, season), Friends (friends, world board).

## The pieces, in order

| # | Piece | Needs | Before launch |
| --- | --- | --- | --- |
| 1 | The one-minute fight: crowd at once, new pacing, hits, fuse clock, instant next | Code. Balance runs for all 9 heroes. Phone test for smoothness | Yes |
| 2 | The PULL and slow-motion cards | Code. Not in the daily crypt (the PULL would change its results). Co-op's PULL comes later: every phone must agree on it | Yes |
| 3 | Home, card and result screens, the game font | Code. Uses art already in the game | Yes |
| 4 | The other pages in the same style: Road as a painted map, Heroes, Hall, Friends | Code and new art (below) | After |

Pieces 1 to 3 fit before January 7 if the phone test goes well. Piece 4 does not need to hold the launch.

**The risk** is speed on older phones: more monsters and effects than any fight today. The real engine allows 180 monsters at once. The low-end mode already in the game will thin the effects, and the crowd size is one number to turn down.

**New art for piece 4**, painted like the rest after approval (nothing needed for 1 to 3):

| Picture | File | Size |
| --- | --- | --- |
| Tall home scene for each of the 8 zones, empty ground in the lower third | `home-<zone>.webp` | 1080 x 2340 |
| Road as one painted map, in 3 tall parts that join | `road-map-1..3.webp` | 1080 x 2340 each |
| Five bottom-bar emblems: Heroes, Road, Fights, Hall, Friends | `nav-<name>.webp` | 192 x 192, clear |
| PULL emblem: a chained fist dragging a crowd in | `pull.webp` | 384 x 384, clear |
| Each hero's victory pose | `win-<hero>.webp` | 768 x 768, clear |

## Where the ideas come from

Ideas only: no art, names or layouts were taken.

- **One minute, straight back in:** Super Hexagon's creator calls a run of about a minute "kind of inviting", and a loss must not feel like one. [Engadget](https://www.engadget.com/2012-09-21-terry-cavanagh-goes-inside-super-hexagon.html)
- **15 minutes is too long for a break:** a named weakness of Survivor.io, whose steep "zero to hero" start is its strength. [Naavik](https://naavik.co/deep-dives/survivorio-archeros-footsteps/)
- **20 to 60 second waves:** Brotato. [Adrian Hon](https://adrianhon.substack.com/p/brotato)
- **One thumb, spells aim themselves, one of three cards:** Archero. [Deconstructor of Fun](https://www.deconstructoroffun.com/blog/2019/8/9/why-archero-banked-25m-but-leaves-25m-hanging-hlx9n)
- **Fewer hits to kill, bigger shots, knockback, hit pause, shake:** the list in a public remake of the talk "The Art of Screenshake". [itch.io](https://dkliao.itch.io/the-art-of-screenshake-recreation/devlog/451576/quick-breakdown-of-all-the-effects)
- **Your hero and one big bold Play button, and the warning that too many buttons around it clutter:** a design critique of Brawl Stars. [Pratt](https://ixd.prattsi.org/2025/02/design-critique-brawl-stars/)
- **Players tire of sameness:** "too monotonous" in a sample of 30 Survivor.io reviews on Google Play. The evolved card, the PULL and the stage twists answer that. [Kimola](https://kimola.com/reports/comprehensive-survivor-io-feedback-strategic-analysis-report-google-play-en-us-142073)

## The prototype's limits

One hero, one place, one boss. Its numbers (over a thousand kills) are not balance. It ran without errors in a phone-sized browser on a computer; it has not been on a real phone. Level, coins and timers on its home screen are made up.
