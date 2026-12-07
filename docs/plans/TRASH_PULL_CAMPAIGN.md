# Trash Pull: the campaign (phase 3)

Owner, 7 December 2026: "make the campaign based on WoW Forever and its themes, very complete, with progression and many
hours of gameplay". He chose **original names on the same journey** (decision card): the road feels like an MMO's levelling
from 1 to 60, but every zone, dungeon, monster and boss name, line and picture is our own. No Blizzard names or art.

## The road

Eight zones of nine stages (72 stages), each zone ending in a dungeon:

| Zone | Levels | Feel | Dungeon (arena) | Last boss |
|---|---|---|---|---|
| Brightvale | 1-10 | green hills, abbey town, mole-folk candle diggers | The Candle Mine (crypt) | Foreman Grisk |
| Harrowfields | 10-20 | farmland, Dustkerchief bandits, harvest machines | Saltbeard's Cove (flooded) | Captain Saltbeard |
| Gloamwood | 20-30 | haunted wood, ghouls, howlers | Ravenhold Manor (ossuary) | Countess Vael |
| Mirefen | 30-38 | swamp, hexers, snappers | The Sunken Idol (flooded) | Old Grimjaw |
| Sunscar Wastes | 38-46 | desert, scorpions, sun cult | Tomb of the Sand King (ossuary) | The Sand King |
| Frosthollow | 46-52 | snowy peaks, rime wolves, giants | Glacier Vault (frost) | Ilsabet the Cryomancer |
| Cinderdeep | 52-57 | volcano forge city | The Molten Forge (cinder) | Forgemaster Kragg |
| Blightmarch | 57-60 | rot and rust, the archlich | Ashen Necropolis (crypt) | Archlich Morvane |

A zone's stages: hunt, hold, hunt, elite, hold, hunt, hunt, zone boss, dungeon. A hunt ends when its named foe falls; a hold
is surviving to the end; an elite stage has more elites and a tougher foe; the zone boss and the dungeon are longer fights.
Stars: one for the win, two with half Health left, three when also fast (the foe down within 60 s; a hold: three quarters
Health). Heroic: every stage again at level 62 once a hero is 60 and the Ashen Necropolis fell, with better loot.

## Progression

- **Heroes.** One hero per class (9), each with its own level, gear, talents and stars, like an MMO's alts. Gold is shared.
- **Levels** 1-60: `xpToLevel(n) = 300 + 80n + 9n²`. A first clear on level gives most of the stage's share of the zone's
  levels; repeats a quarter, losses a little, outlevelled stages less (grey).
- **Gear.** Eight slots, item levels, five qualities in the familiar colours (grey, white, green, blue, purple), names from a
  base, the zone and a suffix ("of the Hawk"). Stats are ratings divided by (level + 10), so old gear fades and loot matters.
  The vendor buys, the blacksmith improves an item up to 10 item levels.
- **Talents** from level 10 (51 points at 60): three original trees per class, rows open at 5 points each, a keystone last
  (Second Wind, a stronger opening weapon, an extra reroll, chest heals).
- **Balance** (`npx tsx scripts/trash-pull-campaign-sim.ts`): a bot player clears the campaign with each class in about
  4 to 8 hours of play (warrior: 377 minutes, 7 December), reaching level 60 at the end of Blightmarch; three stars, heroic
  and the other eight classes are the long tail.

## How it is built

- The daily engine is unchanged for the daily crypt (golden runs replayed before and after: identical scores and logs). A
  campaign run carries `run.mods` (hero power from gear and talents, monster scaling by level gap, the stage's timings);
  daily runs have none. Campaign monsters, bosses and arenas are added at run time (`addCampaignContent`) and marked `zone`,
  so the daily draws never pick them. New boss attacks: summon, nova, barrage, spikes.
- Code: `mobile/src/campaign/` (content, gear, talents, progress, save, words, visuals, art, the screens). Save:
  AsyncStorage `trashpull.campaign.v1`, on the phone only for now.
- Art: drawn in code like the daily crypt (`mobile/scripts/play-art-campaign.mjs`, run through `gen-play-art.mjs`): 36
  monsters, 11 named foes with their own picture (the rest are a monster's picture made bigger), each zone's ground, edge,
  big and small props and decals. The campaign's sprites live in a second sheet (`assets/play/atlas-campaign.png`, 2 px per
  unit, 4096 x 1936) that only a campaign stage loads; the renderer keeps the drawing order across both sheets.

## Next

- Co-op dungeons (phase 4), then raid bosses (phase 5), per the owner's order.
- Possible later: painted zone banners and boss portraits (ChatGPT or Gemini, all original), the campaign save on the
  server, per-zone sprite sheets for low-memory phones.

## Account progression (Kevin, 7 December 2026: "Unlocks + Hall + Heat")

`mobile/src/campaign/account.ts`, shown in the Hall (`HallPage.tsx`, the renown bar on the road). Shared by every hero,
fed by campaign and co-op runs, win or lose. The daily crypt never reads any of it (its runs have no mods), so its board
stays equal.

- **Renown** (levels 1 to 40, 400 + 160 per level): kills, elites and the stage, more for wins and Heat. One class's
  campaign reaches about renown 20; the whole cap takes about 350 runs.
- **Unlocks:** seven cards start locked and open at renown 2 to 13 (`RunMods.locked`: never offered as a new card, a held
  one still levels), Hall upgrades open from 2 to 18, Heat at 6, and titles every 5 levels.
- **Hall:** 11 upgrades (Health, damage, experience, gold, cooldowns, crit, speed, pickup, regeneration, area, rerolls)
  bought with embers, rank n costing n times the first. About 3,200 embers fill it (about 100 runs). Refunds are free.
- **Heat:** six pacts (more monsters, monster Health, damage, speed, boss Health, your Health), 15 points in all. Each
  point gives +10% renown and embers and +5% experience and gold; the best Heat per stage is kept. In co-op the leader's
  Heat applies to the party, and each hero brings their own Hall.
