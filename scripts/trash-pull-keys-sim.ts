// Trash Pull 1.4 keyed-dungeon balance report (mobile/src/campaign/keys.ts). One scripted player per class plays the campaign
// and then Heroic in order (as trash-pull-campaign-sim.ts does), then climbs the key ladder: every run at the key it holds, the
// dungeons in turn. Reports the win rate at each key level and the highest key reached.
// Usage: npx tsx scripts/trash-pull-keys-sim.ts [--heroes warrior,mage] [--runs 60]
import { HEROES, choose, step, STEPS_PER_SECOND, type HeroId, type RunState } from "../mobile/src/play/engine.js";
import { greedyPick, kiter } from "./trash-pull-bots.js";
import { ZONES } from "../mobile/src/campaign/content.js";
import { equip, heroSave, newSave, reward, stageRun, judge, heroPower, type CampaignSave } from "../mobile/src/campaign/progress.js";
import { itemScore, SLOTS } from "../mobile/src/campaign/gear.js";
import { TREES, canLearn } from "../mobile/src/campaign/talents.js";
import { keyDungeons, keyTwists, newKeys, settleKey } from "../mobile/src/campaign/keys.js";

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
const RUNS = Number(arg("--runs") ?? 60);
const byKey: Record<number, [number, number]> = {};
let seed = 1;
const week = "2027-01-04";
for (const def of HEROES) {
  if (only && !only.includes(def.id)) continue;
  const save = newSave();
  const hero = def.id;
  for (const heroic of [false, true]) for (const zone of ZONES) for (const stage of zone.stages) {
    for (let tries = 0; tries < 12; tries++) {
      upkeep(save, hero);
      const h = heroSave(save, hero);
      const run = play(stageRun(hero, h, stage.id, seed++, heroic), heroPower(hero, h).secondWind);
      const result = judge(run, stage);
      reward(save, hero, stage.id, run, result, heroic);
      if (result.won) break;
    }
  }
  let keys = newKeys(), top = keys.level;
  const dungeons = keyDungeons();
  for (let i = 0; i < RUNS; i++) {
    upkeep(save, hero);
    const h = heroSave(save, hero);
    const stage = dungeons[i % dungeons.length]!;
    const level = keys.level;
    const run = play(stageRun(hero, h, stage.id, seed++, true, undefined, { key: { level, twists: keyTwists(week, level) } }), heroPower(hero, h).secondWind);
    const result = judge(run, stage);
    reward(save, hero, stage.id, run, result, true, level);
    keys = settleKey(keys, stage.id, level, result.won, result.timeLeft, stage.length * STEPS_PER_SECOND, week).keys;
    const row = byKey[level] ??= [0, 0]; row[0]++; if (result.won) row[1]++;
    top = Math.max(top, keys.level);
  }
  const h = heroSave(save, hero);
  console.log(`${hero}: level ${h.level}, heroic stars ${Object.values(h.heroic).reduce((a, b) => a + b, 0)}, key now ${keys.level}, highest ${top}, won ${keys.wins}/${keys.runs}`);
}
console.log("win rate by key: " + Object.entries(byKey).map(([k, [n, w]]) => `+${k} ${Math.round((100 * w) / n)}% (${n})`).join("  "));
