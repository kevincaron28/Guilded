// Balance report for Trash Pull's one-minute fights (mobile/src/campaign/blitz.ts): a scripted player per class walks the
// campaign in order (or plays one stage many times) and the report says how the minute feels in numbers: monsters on a phone's
// screen, kills, cards and PULLs, how often it wins and how long it takes. Usage:
//   npx tsx scripts/trash-pull-blitz-sim.ts                      the first stage, every class
//   npx tsx scripts/trash-pull-blitz-sim.ts --campaign [--heroes warrior,mage] [--rounds 1] [--thin 55]
//   --powers on|off: with or without the class powers (engine RunMods.powers), whatever the day
import { BLITZ_TUNE, CARDS, CROWD_HP, PULLS, RING } from "../mobile/src/campaign/blitz.js";
import { ARENA, BLITZ_HERO, HEROES, STEPS_PER_SECOND, SUB, choose, dirOf, pull, pullReady, step, type HeroId, type RunState } from "../mobile/src/play/engine.js";
import { kiter } from "./trash-pull-bots.js";
import { ZONES, ensureCampaignContent, type StageDef } from "../mobile/src/campaign/content.js";
import { equip, heroPower, heroSave, judge, newHero, newSave, reward, stageRun, type CampaignSave } from "../mobile/src/campaign/progress.js";
import { SLOTS, itemScore } from "../mobile/src/campaign/gear.js";
import { TREES, canLearn } from "../mobile/src/campaign/talents.js";

const arg = (name: string) => (process.argv.indexOf(name) > 0 ? process.argv[process.argv.indexOf(name) + 1] : undefined);
const has = (name: string) => process.argv.includes(name);
const only = arg("--heroes")?.split(",");
const thin = Number(arg("--thin") ?? 100), powers = arg("--powers") ? { powers: arg("--powers") === "on" } : {};
const heroes = HEROES.filter((h) => !only || only.includes(h.id));
ensureCampaignContent();
// --tune '{"hunt":{"bossHp":300},"hero":{"mage":{"dmg":-20}},"cards":[...],"pulls":[...],"hp":[50,5]}' tries numbers without editing the files
const tune = JSON.parse(arg("--tune") ?? "{}") as Record<string, Record<string, unknown>>;
for (const [k, v] of Object.entries(tune)) {
  if (k === "hero") for (const [h, x] of Object.entries(v)) Object.assign(BLITZ_HERO[h as HeroId], x);
  else if (k === "all") for (const x of Object.values(BLITZ_TUNE)) Object.assign(x, v);
  else if (k === "cards") CARDS.splice(0, 99, ...(v as unknown as number[])); else if (k === "pulls") PULLS.splice(0, 99, ...(v as unknown as number[]));
  else if (k === "ring") RING.splice(0, 2, ...(v as unknown as [number, number]));
  else if (k === "hp") CROWD_HP.splice(0, 2, ...(v as unknown as [number, number]));
  else Object.assign(BLITZ_TUNE[k as "hunt"], v);
}

export interface Tale { won: boolean; secs: number; kills: number; at: Record<number, number>; k: Record<number, number>; cards: number[]; pulls: number; big: number; hp: number; bossSecs: number; /** The lowest Health of the run, in percent. */ low: number; run: RunState }

/** Plays a run: kites, pulls when a crowd is in reach, and takes the middle card about a second of real time after it is dealt. */
export function play(run: RunState, secondWind = false): Tale {
  const t: Tale = { won: false, secs: 0, kills: 0, at: {}, k: {}, cards: [], pulls: 0, big: 0, hp: 0, bossSecs: 0, low: 100, run };
  let risen = !secondWind, seen = 0, boss = 0;
  for (;;) {
    if (run.phase === "done") {
      if (run.alive || risen) break;
      risen = true; run.alive = true; run.hp = Math.round(run.maxHp * 0.4); run.phase = "play"; run.killedBy = "";
    }
    if (run.phase === "levelup") { choose(run, 0); continue; }
    if (run.offers.length) { if (!seen) { seen = run.tick; t.cards.push(run.tick / STEPS_PER_SECOND); } if (run.tick - seen >= 7) { choose(run, Math.min(1, run.offers.length - 1)); seen = 0; } }
    if (pullReady(run)) {
      let n = 0;
      for (const m of run.monsters) if ((m.x - run.x) ** 2 + (m.y - run.y) ** 2 < (300 * SUB) ** 2) n++;
      if (n >= 12 || run.hp * 3 < run.maxHp) pull(run);
    }
    if (run.bossSpawned && !boss) boss = run.tick;
    step(run, kiter(run));
    t.low = Math.min(t.low, Math.round((100 * run.hp) / run.maxHp));
    if (run.tick % STEPS_PER_SECOND === 0) {
      const s = run.tick / STEPS_PER_SECOND;
      t.at[s] = run.monsters.filter((m) => Math.abs(m.x - run.x) < 200 * SUB && Math.abs(m.y - run.y) < 425 * SUB).length;
      t.k[s] = run.kills + run.elites;
    }
  }
  t.secs = run.tick / STEPS_PER_SECOND; t.kills = run.kills + run.elites; t.pulls = run.blitz?.pulls ?? 0; t.big = run.blitz?.bigPull ?? 0;
  t.hp = Math.round((100 * run.hp) / run.maxHp); t.bossSecs = run.bossDown ? (run.bossTick - boss) / STEPS_PER_SECOND : 0;
  return t;
}
export const med = (a: number[]): number => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)] ?? 0; };
const avg = (a: number[]): number => a.reduce((n, x) => n + x, 0) / Math.max(1, a.length);

function line(name: string, tales: Tale[], stage: StageDef): void {
  const won = tales.filter((t) => judge(t.run, stage).won);
  const at = (f: "at" | "k", s: number) => med(tales.map((t) => t[f][s] ?? 0));
  console.log(`${name.padEnd(9)} won ${String(Math.round((100 * won.length) / tales.length)).padStart(3)}%  ${med(tales.map((t) => t.secs)).toFixed(0)}s  on screen ${[2, 5, 10, 20, 30, 40, 50].map((s) => at("at", s)).join("/")}  kills@5,10,20,30 ${[5, 10, 20, 30].map((s) => at("k", s)).join("/")} end ${med(tales.map((t) => t.kills))}  cards ${avg(tales.map((t) => t.cards.length)).toFixed(1)} at ${med(tales.map((t) => t.cards[0] ?? 0)).toFixed(0)},${med(tales.map((t) => t.cards[1] ?? 0)).toFixed(0)},${med(tales.map((t) => t.cards[2] ?? 0)).toFixed(0)},${med(tales.map((t) => t.cards[3] ?? 0)).toFixed(0)}  pulls ${avg(tales.map((t) => t.pulls)).toFixed(1)} (x${med(tales.map((t) => t.big))})  health left ${med(won.map((t) => t.hp))}% lowest ${med(won.map((t) => t.low))}%  boss ${med(won.map((t) => t.bossSecs)).toFixed(0)}s  lost ${tales.filter((t) => !judge(t.run, stage).won).map((t) => (t.run.alive ? `time ${Math.round((100 * (t.run.monsters.find((m) => m.boss)?.hp ?? 0)) / Math.max(1, t.run.monsters.find((m) => m.boss)?.maxHp ?? 1))}%` : `${t.run.killedBy}@${Math.round(t.secs)}`)).slice(0, 6).join(", ")}`);
}

function upkeep(save: CampaignSave, hero: HeroId): void {
  const h = heroSave(save, hero);
  for (const slot of SLOTS) {
    const best = save.bag.filter((it) => it.slot === slot).sort((a, b) => itemScore(b) - itemScore(a))[0];
    if (best && (!h.gear[slot] || itemScore(best) > itemScore(h.gear[slot]!))) equip(save, hero, best.uid);
  }
  save.bag = save.bag.filter((it) => it.quality > 2 && save.bag.length <= 30);
  for (let guard = 0; guard < 80; guard++) {
    const next = TREES[hero].flatMap((t) => t.talents).find((x) => canLearn(hero, h.level, h.talents, x.id));
    if (!next) break;
    h.talents[next.id] = (h.talents[next.id] ?? 0) + 1;
  }
}

if (has("--campaign")) {
  type Row = { n: number; w: number; first: number; stages: number; secs: number; kills: number; low: number[]; level: number[] };
  const zero = (): Row => ({ n: 0, w: 0, first: 0, stages: 0, secs: 0, kills: 0, low: [], level: [] });
  const zones: Record<string, Row> = {}, kinds: Record<string, Row> = {}, byHero: Record<string, Row> = {}, stages: Record<string, Row> = {}, twists: Record<string, Row> = {};
  let seed = Number(arg("--seed") ?? 1);
  for (let round = 0; round < Number(arg("--rounds") ?? 1); round++) for (const def of heroes) {
    const save = newSave(), hero = def.id;
    for (const zone of ZONES) {
      for (const stage of zone.stages) for (let tries = 1; tries <= 12; tries++) {
        upkeep(save, hero);
        const h = heroSave(save, hero), run = stageRun(hero, h, stage.id, seed++, false, undefined, { thin, ...powers });
        const t = play(run, heroPower(hero, h).secondWind), result = judge(run, stage);
        reward(save, hero, stage.id, run, result);
        for (const r of [zones[zone.id] ??= zero(), kinds[stage.kind] ??= zero(), byHero[hero] ??= zero(), stages[stage.id] ??= zero(), twists[run.mods?.twist ?? "calm"] ??= zero()]) {
          r.n++; r.secs += t.secs; r.kills += t.kills; if (result.won) { r.low.push(t.low); r.w++; if (tries === 1) r.first++; } if (tries === 1) r.stages++;
        }
        if (result.won) break;
        if (tries === 12) console.log(`${hero} stuck on ${stage.id} at level ${h.level}`);
      }
      zones[zone.id]!.level.push(heroSave(save, hero).level);
    }
  }
  const show = (rows: Record<string, Row>) => { for (const [k, r] of Object.entries(rows)) console.log(`  ${k.padEnd(14)} first try ${Math.round((100 * r.first) / r.stages)}%  won ${Math.round((100 * r.w) / r.n)}%  ${(r.secs / r.n).toFixed(0)}s  ${Math.round(r.kills / r.n)} kills  lowest health ${med(r.low)}%${r.level.length ? `  level at the end ${avg(r.level).toFixed(1)}` : ""}`); };
  console.log("zones"); show(zones); console.log("kinds"); show(kinds); console.log("heroes"); show(byHero); console.log("twists"); show(twists);
  console.log("hardest: " + Object.entries(stages).sort((a, b) => a[1].w / a[1].n - b[1].w / b[1].n).slice(0, 12).map(([k, r]) => `${k} ${Math.round((100 * r.w) / r.n)}%`).join("  "));
} else {
  const id = arg("--stage") ?? "brightvale-1", level = Number(arg("--level") ?? 1), n = Number(arg("--seeds") ?? 16);
  const stage = ZONES.flatMap((z) => z.stages).find((s) => s.id === id)!;
  for (const def of heroes) line(def.id, Array.from({ length: n }, (_, i) => { const h = newHero(def.id); h.level = level; return play(stageRun(def.id, h, id, 1000 + i * 77, false, undefined, { thin, quick: has("--first"), ...powers })); }), stage);
}
void ARENA; void dirOf;
