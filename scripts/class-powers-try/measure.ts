import { ALL_WEAPONS, POWERS, FEATS, HEROES, STEPS_PER_SECOND, choose, pull, pullNear, pullReady, step, weaponDef, passiveDef, type HeroId, type RunState } from "/home/claude/guilded/mobile/src/play/engine.ts";
import { dodger } from "/home/claude/guilded/scripts/trash-pull-bots.ts";
import { cardChanges } from "/home/claude/guilded/mobile/src/play/cards.ts";
import { ZONES, ensureCampaignContent } from "/home/claude/guilded/mobile/src/campaign/content.ts";
import { heroPower, heroSave, judge, newSave, reward, stageRun } from "/home/claude/guilded/mobile/src/campaign/progress.ts";
import { upkeep } from "/home/claude/guilded/scripts/trash-pull-balance-sim.ts";
import { writeFileSync } from "node:fs";
ensureCampaignContent();
const MODE = process.env.MODE ?? "";
export const POOL: Record<string, string[]> = {
  warrior: ["cleave", "bone_spear", "caltrops", "knives"], paladin: ["lantern", "cleave", "chain_spark", "frost_orbit"], hunter: ["bone_spear", "caltrops", "knives", "ember_bolt"],
  rogue: ["knives", "caltrops", "cleave", "chain_spark"], priest: ["frost_orbit", "lantern", "ember_bolt", "chain_spark"], shaman: ["chain_spark", "ember_bolt", "lantern", "cleave"],
  mage: ["ember_bolt", "frost_orbit", "chain_spark", "bone_spear"], warlock: ["caltrops", "ember_bolt", "bone_spear", "lantern"], druid: ["frost_orbit", "caltrops", "lantern", "knives"] };
const hero = process.argv[2] as HeroId, rounds = Number(process.argv[3] ?? 2), out: unknown[] = [];
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
for (let round = 0; round < rounds; round++) {
  const save = newSave(); let seed = 500_000 * (round + 1) + HEROES.findIndex((h) => h.id === hero) * 7919;
  ZONES.forEach((zone, zi) => zone.stages.forEach((stage) => {
    for (let tries = 1; tries <= 8; tries++) {
      upkeep(save, hero);
      const h = heroSave(save, hero), run = stageRun(hero, h, stage.id, seed++, false, undefined, {});
      if (MODE) { run.mods!.classPool = POOL[hero]!; if (!MODE.includes("s")) run.mods!.feats = [...POWERS.filter((f) => f.hero === hero).map((f) => f.id), ...run.mods!.feats!]; }
      if (process.env.CARDS) { run.mods!.blitz!.cards = JSON.parse(process.env.CARDS); run.xpNext = run.mods!.blitz!.cards[0]!; }
      let s = (seed * 2654435761) >>> 0; const rnd = () => { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0; return s / 4294967296; };
      let risen = !heroPower(hero, h).secondWind, seen = 0, stick = 0, look = 0, ready = 0, boss = 0; const hands: any[] = [];
      for (;;) {
        if (run.phase === "done") { if (run.alive || risen) break; risen = true; run.alive = true; run.hp = Math.round(run.maxHp * 0.4); run.phase = "play"; run.killedBy = ""; }
        if (run.offers.length) {
          if (!seen) { seen = run.tick; hands.push({ t: run.tick, o: run.offers.map((o) => ({ k: o.kind, id: o.id, lv: o.level, aw: !!(o as any).awake, rare: !!o.rare, w: words((o.kind === "weapon" ? weaponDef(o.id)!.name.en : o.kind === "passive" ? passiveDef(o.id)!.name.en : [...FEATS, ...POWERS].find((f) => f.id === o.id)!.name.en) + " " + ((o as any).awake ? "x x x" : cardChanges(o, run, "en").slice(0, 2).join(" ") || (o.kind === "weapon" ? weaponDef(o.id)!.text.en : ""))) })) }); }
          if (run.tick - seen >= 14) { const i = Math.floor(rnd() * run.offers.length); hands[hands.length - 1].pick = i; choose(run, i); seen = 0; }
        }
        if (pullReady(run)) { if (!ready) ready = run.tick; if (run.tick - ready >= 10 && (pullNear(run) >= 14 || run.tick - ready > 150 || run.hp * 3 < run.maxHp)) { pull(run); ready = 0; } }
        if (run.bossSpawned && !boss) boss = run.tick;
        if (run.tick >= look) { stick = dodger(run, rnd, 0.7); if (stick && rnd() < 0.3) stick = 1 + ((stick - 1 + (rnd() < 0.5 ? 1 : 15)) & 15); look = run.tick + 6 + Math.floor(rnd() * 5); }
        step(run, stick);
      }
      const r = judge(run, stage);
      out.push({ hero, id: stage.id, kind: stage.kind, tries, won: r.won, ticks: run.tick, kills: run.kills, pulls: run.blitz!.pulls, boss: run.bossDown ? run.bossTick - boss : 0, hands,
        weapons: run.weapons, passives: run.passives, feats: run.feats ?? [], did: run.featState?.pw?.did ?? 0, total: run.dealt.reduce((a, b) => a + b, 0), lastPull: run.blitz!.bigPull, dealt: Object.fromEntries(run.dealt.map((d, i) => [ALL_WEAPONS[i]!.id, d]).filter(([, d]) => d)) });
      reward(save, hero, stage.id, run, r);
      if (r.won) break;
    }
  }));
}
writeFileSync(`/home/claude/lab/${process.env.OUT ?? "rows"}-${hero}.json`, JSON.stringify(out));
