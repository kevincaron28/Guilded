// Trash Pull campaign balance report (docs/plans/TRASH_PULL_CAMPAIGN.md). One scripted player per class plays the whole
// campaign in order, as a person would: retries a lost stage, wears better loot, spends talent points. Reports win rates per
// zone, the hero's level when each zone ends and the play time.
// Usage: npx tsx scripts/trash-pull-campaign-sim.ts [-- --heroes warrior,mage] [--heroic]
import { ARENA, SUB, WEAPONS, HEROES, choose, dirOf, step, type HeroId, type Offer, type RunState } from "../mobile/src/play/engine.js";
import { ZONES } from "../mobile/src/campaign/content.js";
import { equip, heroSave, newSave, reward, stageRun, judge, heroPower, type CampaignSave } from "../mobile/src/campaign/progress.js";
import { itemScore, SLOTS } from "../mobile/src/campaign/gear.js";
import { TREES, canLearn } from "../mobile/src/campaign/talents.js";

const toStick = (dir: number) => 1 + ((((dir + 2) >> 2) & 15));


function kiter(run: RunState): number {
  // Repulsion from every monster and hazard (1 / d), attraction to the nearest shard when nothing is close, pull to the centre.
  let fx = 0, fy = 0, close = false;
  const push = (x: number, y: number, weight: number, reach: number) => {
    const dx = run.x - x, dy = run.y - y, d2 = dx * dx + dy * dy;
    if (d2 > reach * reach) return;
    const d = Math.sqrt(d2) + 1;
    fx += (dx / d) * weight * (reach / d); fy += (dy / d) * weight * (reach / d);
    if (d < 90 * SUB) close = true;
  };
  // close-range heroes (Cleave, the Lantern, the Frost Orbit) stay within their weapon's reach
  const reach = ["cleave", "lantern", "frost_orbit"].includes(run.weapons[0]!.id) ? 140 : 220;
  for (const m of run.monsters) push(m.x, m.y, m.boss ? 6 : m.elite ? 3 : 1, (m.boss ? 320 : reach) * SUB);
  for (const h of run.hazards) push(h.x, h.y, h.slow ? 2 : 3, h.r + 120 * SUB);
  const cx = ARENA / 2 - run.x, cy = ARENA / 2 - run.y, cd = Math.sqrt(cx * cx + cy * cy) + 1;
  fx += (cx / cd) * 0.6 * (cd / (500 * SUB)); fy += (cy / cd) * 0.6 * (cd / (500 * SUB));
  if (run.shards.length) {
    let best = run.shards[0]!, bd = Infinity;
    for (const s of run.shards) { const d = (s.x - run.x) ** 2 + (s.y - run.y) ** 2; if (d < bd) { bd = d; best = s; } }
    const d = Math.sqrt(bd) + 1;
    const w = close ? 0.4 : 1.5;
    fx += ((best.x - run.x) / d) * w; fy += ((best.y - run.y) / d) * w;
  }
  // feel the obstacles ahead: try the chosen direction, and turn if it is blocked
  if (Math.abs(fx) + Math.abs(fy) < 0.05) return 0;
  let dir = dirOf(Math.round(fx * 1000), Math.round(fy * 1000));
  for (const turn of [0, 4, -4, 8, -8, 12, -12, 16, -16]) {
    const d = (dir + turn) & 63, a = (d / 64) * 2 * Math.PI;
    const ax = run.x + Math.cos(a) * 40 * SUB, ay = run.y + Math.sin(a) * 40 * SUB;
    const cell = (Math.floor(ay / 1024)) * 25 + Math.floor(ax / 1024);
    if (ax > 0 && ay > 0 && ax < ARENA && ay < ARENA && !run.blocked[cell]) { dir = d; break; }
  }
  return toStick(dir);
}

function greedyPick(run: RunState): number {
  const value = (offer: Offer) => {
    if (offer.kind === "weapon") {
      const owned = run.weapons.find((w) => w.id === offer.id);
      if (owned) return 50 + owned.level * 4 + (offer.level === 5 ? 20 : 0);
      return run.weapons.length < 3 ? 45 : 8;
    }
    const pairs = run.weapons.some((w) => WEAPONS.find((d) => d.id === w.id)!.pair === offer.id);
    const base: Record<string, number> = { heart_charm: 30, iron_skin: 28, whetstone: 30, hourglass: 26, swift_boots: 22, grave_dust: 20, lodestone: 14, lucky_coin: 12 };
    return (base[offer.id] ?? 10) + (pairs ? 25 : 0);
  };
  let best = 0;
  run.offers.forEach((offer, i) => { if (value(offer) > value(run.offers[best]!)) best = i; });
  return best;
}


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
const kinds: Record<string, { tries: number; wins: number; gap: number; timeouts?: number; deaths?: number }> = {};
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
        const k = kinds[stage.kind] ??= { tries: 0, wins: 0, gap: 0 }; k.tries++; if (result.won) k.wins++; k.gap += h.level - stage.level; if (!result.won) { if (run.alive) k.timeouts = (k.timeouts ?? 0) + 1; else k.deaths = (k.deaths ?? 0) + 1; }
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
for (const [k, r] of Object.entries(kinds)) console.log(`${k.padEnd(8)} win ${Math.round(100 * r.wins / r.tries)}%  level over stage ${(r.gap / r.tries).toFixed(1)}  deaths ${r.deaths ?? 0} timeouts ${r.timeouts ?? 0}`);
console.log(Object.entries(per).sort((a, b) => a[1][1] / a[1][0] - b[1][1] / b[1][0]).slice(0, 14).map(([id, [n, w]]) => `${id} ${Math.round(100 * w / n)}%`).join("  "));
void heroic; void ARENA; void SUB; void WEAPONS; void dirOf;
