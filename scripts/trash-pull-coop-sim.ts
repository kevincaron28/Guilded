// Trash Pull co-op balance report (docs/plans/TRASH_PULL_COOP.md): parties of 1 to 5 scripted players run each campaign
// dungeon at its level with the gear an on-level hero is expected to wear (all green). Reports the win rate per party size.
// Usage: npx tsx scripts/trash-pull-coop-sim.ts [--runs 6]
import { HEROES, stepParty, viewAs, type HeroId } from "../mobile/src/play/engine.js";
import { DUNGEONS, partyRun, type Seat } from "../mobile/src/coop/party.js";
import { newHero, type HeroSave } from "../mobile/src/campaign/progress.js";
import { SLOTS, lootRng, makeItem } from "../mobile/src/campaign/gear.js";
import { greedyPick, kiter } from "./trash-pull-bots.js";

const runs = Number(process.argv[process.argv.indexOf("--runs") + 1]) || 6;

function geared(hero: HeroId, level: number, seed: number): HeroSave {
  const h = newHero(hero);
  h.level = level;
  const rng = lootRng(seed);
  SLOTS.forEach((slot, i) => { h.gear[slot] = makeItem(slot, i % 2 ? 3 : 2, level, 0, rng); });
  return h;
}

let seed = 1;
for (const { zone, stage } of DUNGEONS) {
  const line: string[] = [];
  for (let size = 1; size <= 5; size++) {
    let wins = 0, time = 0, downs = 0;
    for (let r = 0; r < runs; r++) {
      const seats: Seat[] = Array.from({ length: size }, (_, i) => {
        const hero = HEROES[(r * 3 + i * 2 + size) % HEROES.length]!.id;
        return { name: `P${i + 1}`, hero, save: geared(hero, stage.level, seed + i) };
      });
      const party = partyRun(stage.id, seats, seed++);
      while (party.run.phase !== "done") {
        const inputs = party.members.map((m, i) => {
          if (!m.alive) return { stick: 0, pick: -1 };
          const view = viewAs(party, i);
          return { stick: kiter(view), pick: m.offers.length ? greedyPick(view) : -1 };
        });
        stepParty(party, inputs);
      }
      if (party.run.won) wins++;
      time += party.run.tick / 30;
      downs += party.members.filter((m) => !m.alive).length;
    }
    line.push(`${size}p ${Math.round((100 * wins) / runs)}% ${Math.round(time / runs)}s ${downs}d`);
  }
  console.log(`${zone.id.padEnd(13)} lv ${String(stage.level).padStart(2)}  ${line.join("  ")}`);
}
