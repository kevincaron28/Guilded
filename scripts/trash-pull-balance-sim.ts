// Balance rows for Trash Pull's one-minute fights: every class walks the campaign as an ordinary person would (a thumb that
// reacts late, cards taken at random), and at every stage other players try the same fight once with the same hero: a
// skilled one, a lazy one, one who stands still, one who pulls at once and one who times it. One JSON line per fight, for the balance
// report (docs/plans/TRASH_PULL_BALANCE.md). Usage:
//   npx tsx scripts/trash-pull-balance-sim.ts --heroes warrior,mage --seed 1 [--every 1] [--heroic] [--arsenal] [--tune '{...}'] > rows.jsonl
import { writeSync } from "node:fs";
import { BLITZ_TUNE, CARDS, CROWD_HP, PULLS, RING, ZONE_BOSS, ZONE_HIT } from "../mobile/src/campaign/blitz.js";
import { BLITZ_HERO, HEROES, STEPS_PER_SECOND, choose, pull, pullNear, pullReady, step, type HeroId, type RunState } from "../mobile/src/play/engine.js";
import { dodger, kiter } from "./trash-pull-bots.js";
import { ZONES, ensureCampaignContent } from "../mobile/src/campaign/content.js";
import { equip, heroPower, heroSave, judge, newSave, reward, stageRun, type CampaignSave } from "../mobile/src/campaign/progress.js";
import { SLOTS, itemScore } from "../mobile/src/campaign/gear.js";
import { TREES, canLearn } from "../mobile/src/campaign/talents.js";

const arg = (name: string) => (process.argv.indexOf(name) > 0 ? process.argv[process.argv.indexOf(name) + 1] : undefined);
ensureCampaignContent();
export function applyTune(json: string): void {
  for (const [k, v] of Object.entries(JSON.parse(json) as Record<string, Record<string, unknown>>)) {
    if (k === "hero") for (const [h, x] of Object.entries(v)) Object.assign(BLITZ_HERO[h as HeroId], x);
    else if (k === "all") for (const x of Object.values(BLITZ_TUNE)) Object.assign(x, v);
    else if (k === "cards") CARDS.splice(0, 99, ...(v as unknown as number[])); else if (k === "pulls") PULLS.splice(0, 99, ...(v as unknown as number[]));
    else if (k === "ring") RING.splice(0, 2, ...(v as unknown as [number, number]));
    else if (k === "zoneHit") ZONE_HIT.splice(0, 99, ...(v as unknown as number[])); else if (k === "zoneBoss") ZONE_BOSS.splice(0, 99, ...(v as unknown as number[]));
    else if (k === "hp") CROWD_HP.splice(0, 2, ...(v as unknown as [number, number]));
    else Object.assign(BLITZ_TUNE[k as "hunt"], v);
  }
}
applyTune(arg("--tune") ?? "{}");

/** person: looks again four times a second, a little off, and takes any card. good: reacts at once and takes the middle card.
 * lazy: wanders without looking. still: never moves. nopull: a person who never uses the PULL. early: a person who pulls the moment it is charged. timed: a person who keeps it for when it counts: hurt, or at the boss, with the horde close. flee: keeps away from everything. */
export type Skill = "person" | "good" | "lazy" | "still" | "nopull" | "early" | "timed" | "flee";
export interface Tale { low: number; end: number; hurtBefore: number; hurtBoss: number; blows: number; secs: number; bossSecs: number; bossLeft: number; pulls: number; big: number; kills: number; cards: string[]; by: string }

export function play(run: RunState, skill: Skill, seed: number, secondWind = false): Tale {
  let s = (seed * 2654435761) >>> 0;
  const rnd = () => { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0; return s / 4294967296; };
  const t: Tale = { low: 100, end: 0, hurtBefore: 0, hurtBoss: 0, blows: 0, secs: 0, bossSecs: 0, bossLeft: 0, pulls: 0, big: 0, kills: 0, cards: [], by: "" };
  let risen = !secondWind, seen = 0, stick = 0, boss = 0, look = 0, ready = 0;
  for (;;) {
    if (run.phase === "done") {
      if (run.alive || risen) break;
      risen = true; run.alive = true; run.hp = Math.round(run.maxHp * 0.4); run.phase = "play"; run.killedBy = "";
    }
    if (run.offers.length) {
      if (!seen) seen = run.tick;
      if (run.tick - seen >= 7) {
        const i = skill === "good" ? Math.min(1, run.offers.length - 1) : Math.floor(rnd() * run.offers.length), o = run.offers[i]!;
        t.cards.push(`${o.id}${o.kind === "weapon" && o.awake ? "*" : ""}`);
        choose(run, i); seen = 0;
      }
    }
    if (skill !== "nopull" && pullReady(run)) {
      if (!ready) ready = run.tick;
      const n = pullNear(run);
      const late = skill === "good" || skill === "early" ? 0 : 10, enough = skill === "good" || skill === "timed" ? 25 : skill === "person" ? 14 : 0;
      const go = skill === "timed" ? (run.hp * 10 < run.maxHp * 7 && n >= 12) || (run.bossSpawned && n >= 12) || run.tick - ready > 240 : n >= enough || run.tick - ready > 150;
      if (run.tick - ready >= late && (go || run.hp * 3 < run.maxHp)) { pull(run); ready = 0; }
    }
    if (run.bossSpawned && !boss) boss = run.tick;
    if (skill === "good") { if (run.tick % 3 === 0) stick = dodger(run, rnd); }
    else if (skill === "flee") stick = kiter(run);
    else if (skill === "still") stick = 0;
    else if (skill === "lazy") { if (run.tick >= look) { stick = 1 + Math.floor(rnd() * 16); look = run.tick + 20 + Math.floor(rnd() * 40); } }
    else if (run.tick >= look) { stick = dodger(run, rnd, 0.7); if (stick && rnd() < 0.3) stick = 1 + ((stick - 1 + (rnd() < 0.5 ? 1 : 15)) & 15); look = run.tick + 6 + Math.floor(rnd() * 5); }
    const hp = run.hp;
    step(run, stick);
    if (run.hp < hp) { t.blows++; if (run.bossSpawned) t.hurtBoss += hp - run.hp; else t.hurtBefore += hp - run.hp; }
    t.low = Math.min(t.low, Math.round((100 * run.hp) / run.maxHp));
  }
  t.hurtBefore = Math.round((100 * t.hurtBefore) / run.maxHp); t.hurtBoss = Math.round((100 * t.hurtBoss) / run.maxHp);
  t.secs = Math.round(run.tick / STEPS_PER_SECOND); t.end = Math.round((100 * run.hp) / run.maxHp);
  t.bossSecs = run.bossDown ? Math.round((10 * (run.bossTick - boss)) / STEPS_PER_SECOND) / 10 : 0;
  const m = run.monsters.find((x) => x.boss); t.bossLeft = m ? Math.round((100 * m.hp) / m.maxHp) : 0;
  t.pulls = run.blitz?.pulls ?? 0; t.big = run.blitz?.bigPull ?? 0; t.kills = run.kills; t.by = run.alive ? "" : run.killedBy;
  return t;
}

export function upkeep(save: CampaignSave, hero: HeroId): void {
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

if (process.argv[1]?.includes("trash-pull-balance-sim")) {
  const only = arg("--heroes")?.split(","), every = Number(arg("--every") ?? 1), others = (arg("--others") ?? "good,lazy,still,early,timed,flee").split(",").filter(Boolean) as Skill[];
  for (const def of HEROES.filter((h) => !only || only.includes(h.id))) {
    const save = newSave(), hero = def.id;
    let seed = Number(arg("--seed") ?? 1) * 100_000 + HEROES.indexOf(def) * 7919, n = 0;
    for (const heroic of process.argv.includes("--heroic") ? [false, true] : [false]) ZONES.forEach((zone, zi) => zone.stages.forEach((stage, si) => {
      const lines: string[] = [];
      const fight = (skill: Skill, tries: number) => {
        const h = heroSave(save, hero), run = stageRun(hero, h, stage.id, seed++, heroic, undefined, {});
        if (process.argv.includes("--arsenal")) run.mods!.arsenal = true; // the four weapons and two relics that join on their day
        const twist = run.mods?.twist ?? "calm", t = play(run, skill, seed, heroPower(hero, h).secondWind), result = judge(run, stage);
        lines.push(JSON.stringify({ hero, zone: zi, step: si + 1, id: stage.id, kind: stage.kind, level: h.level, skill, tries, heroic, gap: stage.level - h.level, twist, won: result.won, stars: result.stars, ...t }));
        return { run, result };
      };
      upkeep(save, hero);
      if (n++ % every === 0 && (!process.argv.includes("--heroic") || heroic)) for (const skill of others) fight(skill, 0);
      for (let tries = 1; tries <= 15; tries++) {
        upkeep(save, hero);
        const { run, result } = fight("person", tries);
        reward(save, hero, stage.id, run, result, heroic);
        if (result.won) break;
      }
      writeSync(1, `${lines.join("\n")}\n`);
    }));
  }
}
