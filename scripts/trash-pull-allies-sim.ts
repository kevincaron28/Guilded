// Do AI allies (mobile/src/coop/allies.ts) spread out, and do they still win? Each class as the player (a scripted kiter, or
// standing still), every dungeon and raid boss with the party the game gives them. Reports, for heroes who are alive: how much
// of the fight two of them stood on each other (closer than two heroes' width), how much the allies steered the same way, how
// far they stand from the nearest other hero, and the wins, falls and length.
// Usage: npx tsx scripts/trash-pull-allies-sim.ts [--runs 1] [--raid] [--still] [--powers] [--allies FILE]  (FILE: another allies.ts, to compare)
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { HEROES, SUB, stepParty, viewAs, type HeroId, type PartyInput, type PartyRun } from "../mobile/src/play/engine.js";
import { DUNGEONS, RAID_BOSSES, partyRun, type Seat } from "../mobile/src/coop/party.js";
import { newHero } from "../mobile/src/campaign/progress.js";
import { SLOTS, lootRng, makeItem } from "../mobile/src/campaign/gear.js";
import { greedyPick, kiter } from "./trash-pull-bots.js";

const opt = (name: string): string | undefined => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1]; };
const runs = Number(opt("runs")) || 1, raid = process.argv.includes("--raid"), still = process.argv.includes("--still");
const allies = await import(opt("allies") ? pathToFileURL(resolve(opt("allies")!)).href : "../mobile/src/coop/allies.js") as { allyInput: (p: PartyRun, i: number) => PartyInput; allySeats: (me: Seat, size: number, name: (h: HeroId) => string) => Seat[] };

const total = { steps: 0, onTop: 0, onMe: 0, pairs: 0, same: 0, gap: 0, turns: 0, moves: 0, wins: 0, fights: 0, falls: 0, secs: 0 };
for (const hero of HEROES.map((h) => h.id)) {
  const t = { ...total }; for (const k of Object.keys(t) as (keyof typeof t)[]) t[k] = 0;
  for (const { stage } of raid ? RAID_BOSSES : DUNGEONS) for (let r = 0; r < runs; r++) {
    const seed = 1000 * (r + 1) + stage.level, save = { ...newHero(hero), level: stage.level }, rng = lootRng(seed);
    SLOTS.forEach((slot, i) => { save.gear[slot] = raid ? makeItem(slot, i % 2 ? 4 : 3, stage.level + 4, 7, rng) : makeItem(slot, i % 2 ? 3 : 2, stage.level, 0, rng); });
    const p = partyRun(stage.id, allies.allySeats({ name: "Me", hero, save, ...(process.argv.includes("--powers") ? { account: { hall: {}, renown: 0, powers: true } } : {}) }, raid ? 5 : 3, (h) => h), seed);
    const last: number[] = [], up = p.members.map(() => true);
    while (p.run.phase !== "done") {
      const inputs = p.members.map((m, i): PartyInput => {
        if (i) return allies.allyInput(p, i);
        if (!m.alive) return { stick: 0, pick: -1 };
        const view = viewAs(p, 0);
        return { stick: still ? 0 : kiter(view), pick: m.offers.length ? greedyPick(view) : -1 };
      });
      stepParty(p, inputs);
      const live = p.members.map((m, i) => ({ m, i })).filter(({ m }) => m.alive);
      p.members.forEach((m, i) => { if (up[i] && !m.alive) t.falls++; up[i] = m.alive; });
      t.steps++;
      const d = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) / SUB;
      for (const { m, i } of live) {
        if (!i) continue;
        const near = Math.min(...live.filter((o) => o.i !== i).map((o) => d(m, o.m)), 400);
        t.gap += near; t.moves++;
        if (last[i] !== undefined && last[i] && inputs[i]!.stick) { const turn = Math.abs(last[i]! - inputs[i]!.stick) % 16; if (Math.min(turn, 16 - turn) >= 6) t.turns++; }
        last[i] = inputs[i]!.stick;
        if (live[0]!.i === 0 && d(m, live[0]!.m) < 24) t.onMe++;
        for (const o of live) if (o.i > i) { t.pairs++; if (d(m, o.m) < 24) t.onTop++; if (inputs[i]!.stick && inputs[i]!.stick === inputs[o.i]!.stick) t.same++; }
      }
    }
    t.fights++; t.secs += p.run.tick / 30; if (p.run.won) t.wins++;
  }
  print(hero, t); for (const k of Object.keys(t) as (keyof typeof t)[]) total[k] += t[k];
}
print("ALL", total);

function print(name: string, t: typeof total): void {
  const pct = (a: number, b: number) => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`.padStart(6);
  console.log(`${name.padEnd(8)} allies on each other ${pct(t.onTop, t.pairs)}  on me ${pct(t.onMe, t.moves)}  same way ${pct(t.same, t.pairs)}  nearest hero ${(t.gap / Math.max(1, t.moves)).toFixed(0).padStart(3)}  hard turns ${pct(t.turns, t.moves)}  wins ${t.wins}/${t.fights}  falls ${(t.falls / t.fights).toFixed(1)}  ${(t.secs / t.fights).toFixed(0)} s`);
}
