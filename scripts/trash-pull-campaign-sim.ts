// Trash Pull campaign balance report (docs/plans/TRASH_PULL_CAMPAIGN.md). One scripted player per class plays the whole
// campaign in order, as a person would: retries a lost stage, wears better loot, spends talent points. Reports win rates per
// zone, the hero's level when each zone ends and the play time.
// Usage: npx tsx scripts/trash-pull-campaign-sim.ts [-- --heroes warrior,mage] [--heroic]
import { HEROES, choose, step, type HeroId, type RunState } from "../mobile/src/play/engine.js";
import { greedyPick, kiter } from "./trash-pull-bots.js";
import { ZONES } from "../mobile/src/campaign/content.js";
import { equip, heroSave, newSave, reward, stageRun, judge, heroPower, type CampaignSave } from "../mobile/src/campaign/progress.js";
import { itemScore, SLOTS } from "../mobile/src/campaign/gear.js";
import { TREES, canLearn } from "../mobile/src/campaign/talents.js";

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
  // talents: the first tree to its keystone, then the second
  for (let guard = 0; guard < 80; guard++) {
    const next = TREES[hero].flatMap((t) => t.talents).find((x) => canLearn(hero, h.level, h.talents, x.id));
    if (!next) break;
    h.talents[next.id] = (h.talents[next.id] ?? 0) + 1;
  }
}

const only = process.argv.indexOf("--heroes") > 0 ? process.argv[process.argv.indexOf("--heroes") + 1]!.split(",") : null;
const heroic = process.argv.includes("--heroic");
const zoneRows: Record<string, { tries: number; wins: number; first: number; stages: number; levelEnd: number[]; seconds: number }> = {};
let seed = 1;
const per: Record<string, [number, number]> = {};
/** Win rate per stage twist (campaign/twists.ts; "calm" = none), counting only stages that can roll one. */
const byTwist: Record<string, [number, number]> = {};
const kinds: Record<string, { tries: number; wins: number; gap: number; timeouts?: number; deaths?: number; f1n?: number; f1w?: number; wonSec?: number; wonN?: number; bossSec?: number; bossN?: number }> = {};
for (const def of HEROES) {
  if (only && !only.includes(def.id)) continue;
  const save = newSave();
  const hero = def.id;
  let seconds = 0;
  for (const zone of ZONES) {
    const row = zoneRows[zone.id] ??= { tries: 0, wins: 0, first: 0, stages: 0, levelEnd: [], seconds: 0 };
    for (const stage of zone.stages) {
      let tries = 0;
      for (;;) {
        tries++;
        upkeep(save, hero);
        const h = heroSave(save, hero);
        const run = play(stageRun(hero, h, stage.id, seed++), heroPower(hero, h).secondWind);
        const result = judge(run, stage);
        reward(save, hero, stage.id, run, result);
        seconds += run.tick / 30 + 20; row.seconds += run.tick / 30 + 20;
        row.tries++;
        const st = per[stage.id] ??= [0, 0]; st[0]++; if (result.won) st[1]++;
        if (!(zone.id === "brightvale" && Number(stage.id.split("-")[1]) <= 3)) { const tw = byTwist[run.mods?.twist ?? "calm"] ??= [0, 0]; tw[0]++; if (result.won) tw[1]++; }
        const k = kinds[stage.kind] ??= { tries: 0, wins: 0, gap: 0 }; k.tries++; if (result.won) k.wins++; k.gap += h.level - stage.level; if (tries === 1) { k.f1n = (k.f1n ?? 0) + 1; if (result.won) k.f1w = (k.f1w ?? 0) + 1; } if (result.won) { k.wonSec = (k.wonSec ?? 0) + run.tick / 30; k.wonN = (k.wonN ?? 0) + 1; if (run.bossDown) { k.bossSec = (k.bossSec ?? 0) + (run.bossTick - stage.bossAt * 30) / 30; k.bossN = (k.bossN ?? 0) + 1; } } if (!result.won) { if (run.alive) k.timeouts = (k.timeouts ?? 0) + 1; else k.deaths = (k.deaths ?? 0) + 1; }
        if (result.won) { row.wins++; if (tries === 1) row.first++; break; }
        if (tries >= 12) { console.log(`${hero} stuck on ${stage.id} (${stage.kind}) at level ${h.level}`); break; }
      }
      row.stages++;
    }
    row.levelEnd.push(heroSave(save, hero).level);
  }
  const h = heroSave(save, hero);
  console.log(`${hero}: level ${h.level}, ${Math.round(seconds / 60)} min, gear ${SLOTS.map((s) => h.gear[s]?.quality ?? "-").join("")}, gold ${save.gold}`);
}
for (const zone of ZONES) {
  const r = zoneRows[zone.id];
  if (!r) continue;
  const avg = r.levelEnd.reduce((a, b) => a + b, 0) / Math.max(1, r.levelEnd.length);
  console.log(`${zone.id.padEnd(13)} levels ${zone.levels.join("-").padEnd(6)} first-try ${Math.round(100 * r.first / r.stages)}%  win ${Math.round(100 * r.wins / r.tries)}%  tries/stage ${(r.tries / r.stages).toFixed(2)}  level at end ${avg.toFixed(1)}  ${Math.round(r.seconds / 60 / Math.max(1, r.levelEnd.length))} min`);
}
for (const [k, r] of Object.entries(kinds)) console.log(`${k.padEnd(8)} win ${Math.round(100 * r.wins / r.tries)}% first-try ${Math.round(100 * (r.f1w ?? 0) / Math.max(1, r.f1n ?? 0))}%  level over stage ${(r.gap / r.tries).toFixed(1)}  deaths ${r.deaths ?? 0} timeouts ${r.timeouts ?? 0}  won-run ${((r.wonSec ?? 0) / Math.max(1, r.wonN ?? 0)).toFixed(0)}s  boss ${((r.bossSec ?? 0) / Math.max(1, r.bossN ?? 0)).toFixed(0)}s`);
console.log(Object.entries(per).sort((a, b) => a[1][1] / a[1][0] - b[1][1] / b[1][0]).slice(0, 14).map(([id, [n, w]]) => `${id} ${Math.round(100 * w / n)}%`).join("  "));
console.log("twists: " + Object.entries(byTwist).sort((a, b) => a[1][1] / a[1][0] - b[1][1] / b[1][0]).map(([id, [n, w]]) => `${id} ${Math.round(100 * w / n)}% (${n})`).join("  "));
void heroic;
