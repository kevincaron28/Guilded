// Trash Pull 1.3 Frost Crypt balance report (mobile/src/campaign/frostCrypt.ts). One scripted player per class plays the
// campaign in order (as trash-pull-campaign-sim.ts does); when the hero first reaches each checked level, a copy of its save
// fights the Frost Crypt at that level many times. Reports the win rate, the time left on wins and how far the Warden got.
// Usage: npx tsx scripts/trash-pull-frost-crypt-sim.ts [--heroes warrior,mage] [--runs 30] [--levels 1,10,30,60]
import { HEROES, choose, step, type HeroId, type RunState } from "../mobile/src/play/engine.js";
import { greedyPick, kiter } from "./trash-pull-bots.js";
import { ZONES } from "../mobile/src/campaign/content.js";
import { equip, heroSave, newSave, reward, stageRun, judge, heroPower, type CampaignSave, type HeroSave } from "../mobile/src/campaign/progress.js";
import { itemScore, SLOTS } from "../mobile/src/campaign/gear.js";
import { TREES, canLearn } from "../mobile/src/campaign/talents.js";
import { frostCryptRun, frostCryptStage } from "../mobile/src/campaign/frostCrypt.js";

function play(run: RunState, secondWind: boolean): RunState {
  let risen = false;
  while (run.phase !== "done" || (secondWind && !risen && !run.alive)) {
    if (run.phase === "done") { risen = true; run.alive = true; run.hp = Math.round(run.maxHp * 0.4); run.phase = "play"; run.killedBy = ""; continue; }
    if (run.phase === "levelup") choose(run, greedyPick(run));
    else step(run, kiter(run));
  }
  return run;
}

function upkeep(save: CampaignSave, hero: HeroId): void {
  const h = heroSave(save, hero);
  for (const slot of SLOTS) {
    const best = save.bag.filter((it) => it.slot === slot).sort((a, b) => itemScore(b) - itemScore(a))[0];
    if (best && (!h.gear[slot] || itemScore(best) > itemScore(h.gear[slot]!))) equip(save, hero, best.uid);
  }
  save.bag = save.bag.filter((it) => { if (it.quality <= 2 || save.bag.length > 30) { save.gold += 10; return false; } return true; });
  for (let guard = 0; guard < 80; guard++) {
    const next = TREES[hero].flatMap((t) => t.talents).find((x) => canLearn(hero, h.level, h.talents, x.id));
    if (!next) break;
    h.talents[next.id] = (h.talents[next.id] ?? 0) + 1;
  }
}

const arg = (name: string) => (process.argv.indexOf(name) > 0 ? process.argv[process.argv.indexOf(name) + 1] : undefined);
const only = arg("--heroes")?.split(",") ?? null;
const RUNS = Number(arg("--runs") ?? 30);
const LEVELS = (arg("--levels") ?? "1,10,30,60").split(",").map(Number);
let seed = 1;

function crypt(hero: HeroId, h: HeroSave, level: number): string {
  const stage = frostCryptStage(level);
  let wins = 0, left = 0, wardenHit = 0, deaths = 0;
  for (let i = 0; i < RUNS; i++) {
    const run = play(frostCryptRun(hero, structuredClone(h), 50_000 + seed++, undefined, level), heroPower(hero, h).secondWind);
    const r = judge(run, stage);
    if (r.won) { wins++; left += r.timeLeft; }
    if (run.bossSpawned) wardenHit++;
    if (!run.alive) deaths++;
  }
  return `${(100 * wins / RUNS).toFixed(0).padStart(3)}% won · ${wins ? (left / wins).toFixed(0) : "-"} s left · Warden reached ${(100 * wardenHit / RUNS).toFixed(0)}% · died ${(100 * deaths / RUNS).toFixed(0)}%`;
}

for (const def of HEROES) {
  if (only && !only.includes(def.id)) continue;
  const save = newSave();
  const hero = def.id;
  const todo = [...LEVELS];
  const report = (h: HeroSave) => { while (todo.length && h.level >= todo[0]!) { const lv = todo.shift()!; console.log(`${def.id.padEnd(8)} level ${String(h.level).padStart(2)} (checked ${lv}): ${crypt(hero, h, h.level)}`); } };
  upkeep(save, hero); report(heroSave(save, hero));
  for (const heroic of [false, true]) for (const zone of ZONES) for (const stage of zone.stages) {
    for (let tries = 0; tries < 12; tries++) {
      upkeep(save, hero);
      const h = heroSave(save, hero);
      const run = play(stageRun(hero, h, stage.id, seed++, heroic), heroPower(hero, h).secondWind);
      const result = judge(run, stage);
      reward(save, hero, stage.id, run, result, heroic);
      upkeep(save, hero); report(heroSave(save, hero));
      if (result.won) break;
    }
  }
  if (todo.length) { upkeep(save, hero); const h = heroSave(save, hero); console.log(`${def.id.padEnd(8)} level ${h.level} (max reached; ${todo.join(",")} not reached): ${crypt(hero, h, h.level)}`); }
}
