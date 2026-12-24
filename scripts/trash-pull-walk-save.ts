// Writes the saves scripts/trash-pull-calendar-walk.py puts on the emulator: a level 60 warrior with the whole road won (so
// raids, Heroic and keyed dungeons can be opened) and a level 5 mage's account a new player would have.
// Usage: npx tsx scripts/trash-pull-walk-save.ts > scripts/trash-pull-walk-save.json
import { SLOTS, lootRng, makeItem } from "../mobile/src/campaign/gear.js";
import { ZONES, ensureCampaignContent } from "../mobile/src/campaign/content.js";
import { newHero, newSave } from "../mobile/src/campaign/progress.js";
import { newAccount } from "../mobile/src/campaign/account.js";

ensureCampaignContent();
const rng = lootRng(2027);
const save = newSave();
const hero = { ...newHero("warrior"), level: 60 };
for (const slot of SLOTS) hero.gear[slot] = makeItem(slot, 3, 62, 7, rng);
for (const zone of ZONES) for (const stage of zone.stages) { hero.stars[stage.id] = 3; if (stage.kind === "dungeon") hero.heroic[stage.id] = 1; }
hero.wins = 140;
save.heroes = { warrior: hero };
save.gold = 250_000;
const account = { ...newAccount(), renown: 60_000, embers: 420 };
const young = newSave(); young.hero = "mage"; young.heroes = { mage: { ...newHero("mage"), level: 5, stars: { "brightvale-1": 3, "brightvale-2": 2, "brightvale-3": 3 }, wins: 4 } };
process.stdout.write(`${JSON.stringify({ veteran: { "trashpull.campaign.v1": save, "trashpull.account.v1": account }, young: { "trashpull.campaign.v1": young, "trashpull.account.v1": { ...newAccount(), renown: 900, embers: 60 } } })}\n`);
