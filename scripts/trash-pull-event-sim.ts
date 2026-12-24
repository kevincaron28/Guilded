// Balance report for an event's headliner parade (mobile/src/game/events.ts, eventRun.ts): a scripted player per class at a few
// levels fights every headliner, and the report says how often it wins, how long a fight lasts and how many monsters fall.
// Gear is what a hero of that level would wear (green, a little under level). Usage:
//   npx tsx scripts/trash-pull-event-sim.ts [--levels 1,5,20,40,60] [--seeds 2] [--heroes warrior,mage]
import { HEROES, choose, step, STEPS_PER_SECOND, type RunState } from "../mobile/src/play/engine.js";
import { greedyPick, kiter } from "./trash-pull-bots.js";
import { judge, newHero, heroPower, type HeroSave } from "../mobile/src/campaign/progress.js";
import { ensureCampaignContent, stageById } from "../mobile/src/campaign/content.js";
import { SLOTS, lootRng, makeItem } from "../mobile/src/campaign/gear.js";
import { TREES, canLearn } from "../mobile/src/campaign/talents.js";
import { EVENTS } from "../mobile/src/game/events.js";
import { headlinerRun } from "../mobile/src/game/eventRun.js";
import type { HeroId } from "../mobile/src/play/engine.js";

const arg = (name: string) => (process.argv.indexOf(name) > 0 ? process.argv[process.argv.indexOf(name) + 1] : undefined);
const levels = (arg("--levels") ?? "1,5,20,40,60").split(",").map(Number);
const seeds = Number(arg("--seeds") ?? 2);
const only = arg("--heroes")?.split(",");
const def = EVENTS.find((e) => e.id === (arg("--event") ?? "great-pull-2027"))!;
ensureCampaignContent();

function heroAt(hero: HeroId, level: number): HeroSave {
  const h = { ...newHero(hero), level };
  if (level > 3) {
    const rng = lootRng(level * 77 + hero.length);
    for (const slot of SLOTS) h.gear[slot] = makeItem(slot, 2, Math.max(1, level - 2), Math.min(7, Math.floor(level / 8)), rng);
    for (let guard = 0; guard < 80; guard++) {
      const next = TREES[hero].flatMap((t) => t.talents).find((x) => canLearn(hero, h.level, h.talents, x.id));
      if (!next) break;
      h.talents[next.id] = (h.talents[next.id] ?? 0) + 1;
    }
  }
  return h;
}
function play(run: RunState, secondWind: boolean): { run: RunState; most: number } {
  let risen = false, most = 0;
  while (run.phase !== "done" || (secondWind && !risen && !run.alive)) {
    if (run.phase === "done") { risen = true; run.alive = true; run.hp = Math.round(run.maxHp * 0.4); run.phase = "play"; run.killedBy = ""; continue; }
    if (run.phase === "levelup") choose(run, greedyPick(run));
    else { step(run, kiter(run)); most = Math.max(most, run.monsters.length); }
  }
  return { run, most };
}
const byStage: Record<string, [number, number]> = {};
for (const level of levels) {
  let n = 0, won = 0, secs = 0, kills = 0, most = 0; const heroes: Record<string, [number, number]> = {};
  for (const h of HEROES) {
    if (only && !only.includes(h.id)) continue;
    const save = heroAt(h.id, level);
    for (const id of def.parade ?? []) for (let s = 0; s < seeds; s++) {
      const { run, most: m } = play(headlinerRun(def, id, h.id, save, 1000 * level + s * 37 + id.length), heroPower(h.id, save).secondWind);
      const w = judge(run, stageById(id)!.stage).won ? 1 : 0;
      n++; won += w; secs += run.tick / STEPS_PER_SECOND; kills += run.kills; most = Math.max(most, m);
      const row = byStage[id] ??= [0, 0]; row[0]++; row[1] += w;
      const r2 = heroes[h.id] ??= [0, 0]; r2[0]++; r2[1] += w;
    }
  }
  console.log(`level ${level}: won ${Math.round((100 * won) / n)}% of ${n}, ${Math.round(secs / n)} s, ${Math.round(kills / n)} kills a fight, at most ${most} monsters at once · ${Object.entries(heroes).map(([k, [a, b]]) => `${k} ${Math.round((100 * b) / a)}%`).join(" ")}`);
}
console.log(Object.entries(byStage).map(([k, [a, b]]) => `${k} ${Math.round((100 * b) / a)}%`).join("  "));
