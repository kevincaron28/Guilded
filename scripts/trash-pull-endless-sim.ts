// How long Endless lasts for a scripted player of each class at a few levels: npx tsx scripts/trash-pull-endless-sim.ts
import { HEROES, type RunState } from "../mobile/src/play/engine.js";
import { newHero } from "../mobile/src/campaign/progress.js";
import { createEndlessRun, survived } from "../mobile/src/game/endless.js";
import { turn } from "./trash-pull-bots.js";
for (const level of [5, 20, 45]) for (const hero of HEROES) {
  const runs: RunState[] = [];
  for (let i = 0; i < 5; i++) { const h = newHero(hero.id); h.level = level; const run = createEndlessRun(hero.id, h, 900 + i * 31); while (run.phase !== "done") turn(run); runs.push(run); }
  runs.sort((a, b) => a.tick - b.tick);
  console.log(`level ${level} ${hero.id.padEnd(8)} lasts ${runs.map(survived).join(" / ")} s   kills ${runs[2]!.kills}`);
}
