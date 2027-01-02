// How much JavaScript one frame of a Trash Pull fight costs, by kind of fight and party size, measured without a phone: the
// real engine, events, effects and drawing code over a drawing library that only counts (skia-stub.mjs). Run it interpreted
// (node --jitless), which is how Hermes runs the game on a phone; the times compare two versions of the code on the same
// computer, they are not a phone's times.
// Usage: node mobile/scripts/perf/run.mjs [--fights solo,party3,party5,raid5] [--label before] [--same] [--worn]
// --worn: every hero wears an outfit, wings, a companion, a finisher, a trail and a PULL from the shop (game/shop.ts)
import { SET_IDS } from "../../src/play/atlas-shop";
import { performance } from "node:perf_hooks";
import { canvas, count, image, reset, trace } from "./skia-stub.mjs";
import { HEROES, choose, pullReady, type HeroId, type RunState } from "../../src/play/engine";
import { Fx } from "../../src/play/fx";
import { decorFor, drawFrame } from "../../src/play/render";
import { Session } from "../../src/play/session";
import { HERO_LOOK, type Wear } from "../../src/play/looks";
import { idleStick } from "../../src/play/stick";
import { AllySession } from "../../src/coop/allies";
import { DUNGEONS, RAID_BOSSES, type Seat } from "../../src/coop/party";
import { newHero, stageRun, type HeroSave } from "../../src/campaign/progress";
import { SLOTS, lootRng, makeItem } from "../../src/campaign/gear";
import { ZONES, ensureCampaignContent } from "../../src/campaign/content";
import { kiter } from "../../../scripts/trash-pull-bots";

const arg = (name: string, fallback: string) => { const i = process.argv.indexOf(name); return i < 0 ? fallback : process.argv[i + 1]!; };
const fights = arg("--fights", "solo,party1,party3,party5,raid5,flame,court").split(","), seconds = Number(arg("--seconds", "60"));
let s = 12345;
Math.random = () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; };
ensureCampaignContent();

function geared(hero: HeroId, level: number, seed: number): HeroSave {
  const h = newHero(hero); h.level = level;
  const rng = lootRng(seed);
  SLOTS.forEach((slot, i) => { h.gear[slot] = makeItem(slot, i % 2 ? 4 : 3, level + 4, level > 55 ? 7 : 0, rng); });
  return h;
}
const seatOf = (i: number, level: number): Seat => { const hero = HEROES[(i * 2 + 3) % HEROES.length]!.id; return { name: `P${i}`, hero, save: geared(hero, level, i + 1) }; };

function sessionOf(fight: string): Session {
  const size = Number(fight.slice(-1)) || 1;
  if (fight.startsWith("party") || fight.startsWith("raid")) {
    const { stage } = fight.startsWith("raid") ? RAID_BOSSES[1]! : DUNGEONS[4]!;
    return new AllySession(stage.id, Array.from({ length: size }, (_, i) => seatOf(i, stage.level)), 7, false, {});
  }
  if (fight === "flame") { const z = ZONES[6]!, st = z.stages[z.stages.length - 1]!, sv = geared("warrior", st.level, 5); return new Session({ mode: "campaign", seed: 11, day: null, hero: "warrior", run: stageRun("warrior", sv, st.id, 11, true) }); }
  if (fight === "court") { const z = ZONES[1]!, st = z.stages[4]!, sv = geared("shaman", 40, 5); return new Session({ mode: "campaign", seed: 5, day: null, hero: "shaman", run: stageRun("shaman", sv, st.id, 5) }); }
  const stage = ZONES[4]!.stages.find((x) => x.kind === "dungeon") ?? ZONES[4]!.stages[2]!;
  const save = geared("mage", stage.level, 3), run = stageRun("mage", save, stage.id, 7);
  return new Session({ mode: "campaign", seed: 7, day: null, hero: "mage", run });
}
const pct = (a: number[], p: number) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(b.length * p))] ?? 0; };
const mean = (a: number[]) => a.reduce((n, x) => n + x, 0) / Math.max(1, a.length);
// --same: no times, one number for everything drawn: two versions that print the same number draw the same pictures
const same = process.argv.includes("--same");
// the small arrays and tables a frame leaves behind: on a phone each one is work for the garbage collector
let small = 0;
{
  const Floats = Float32Array, Tables = Map, Sets = Set;
  const counted = <T extends abstract new (...a: never[]) => object>(C: T) => new Proxy(C, { construct: (t, a, n) => { small++; return Reflect.construct(t as never, a, n === proxies.get(t) ? t as never : n) as object; } });
  const proxies = new Tables<unknown, unknown>();
  for (const C of [Floats, Tables, Sets]) proxies.set(C, counted(C as never));
  const of = Floats.of.bind(Floats);
  Floats.of = (...v: number[]) => { small++; return of(...v); };
  Object.assign(globalThis, { Float32Array: proxies.get(Floats), Map: proxies.get(Tables), Set: proxies.get(Sets) });
}
const WORN: Wear | null = process.argv.includes("--worn") ? { set: "gravekeeper", back: "ghostbone", pet: "scraps", finish: "grave_grab", trail: "trail_leaves", pull: "pull_leaf_storm" } : null;
const gc = (globalThis as { gc?: () => void }).gc;

for (const fight of fights) {
  const session = sessionOf(fight), run: RunState = session.run, fx = new Fx(run), decor = decorFor(run);
  const images = { atlas: image("atlas"), atlas2: image("atlas2"), atlas3: image("atlas3"), atlas4: image("atlas4"), atlas5: image("atlas5"), sets: SET_IDS.map((id) => image(id)), floor: image("floor"), wall: image("wall") } as never;
  if (WORN) HERO_LOOK.wear = () => WORN;
  const calls: number[] = [];
  const work: number[] = [], step: number[] = [], draw: number[] = [], objects: number[] = [], monsters: number[] = [], arrays: number[] = [];
  let now = 1000;
  gc?.();
  trace.on = same; trace.hash = 0; s = 12345;
  for (let f = 0; f < seconds * 60 && session.run.phase !== "done"; f++) {
    now += 1000 / 60;
    const me = session.run;
    if (me.phase === "levelup") choose(me, 0);
    if (me.blitz && me.offers.length && f % 60 === 0) session.take(0);
    if (session instanceof AllySession && session.offers.length && f % 40 === 0) session.choose(0);
    if (pullReady(me) && f % 90 === 0) session.pull();
    me.hp = Math.max(me.hp, Math.round(me.maxHp * 0.6)); // the bench hero stays up: every version plays the same minute
    if (session instanceof AllySession) for (const m of session.party.members) m.hp = Math.max(m.hp, Math.round(m.maxHp * 0.6));
    const stick = kiter(me);
    reset(); small = 0;
    const a = performance.now();
    const out = session.advance(1000 / 60, stick);
    if (out.events.length) fx.react(out.events, session.run, now, () => {});
    if (WORN) for (const p of session.partners) p.wear = WORN;
    const b = performance.now();
    fx.ambient(1 / 60, session.run, 200, 400);
    fx.update(1 / 60, session.run.x / 16, session.run.y / 16, session.run.face, session.run.moving);
    drawFrame(canvas as never, { images, session, fx, decor, now, lowEnd: false, stick: idleStick(), view: { width: 411, height: 860, top: 30, bottom: 20 } });
    const c = performance.now();
    if (f < 60) continue;
    work.push(c - a); if (out.steps) step.push(b - a); draw.push(c - b); objects.push(count.objects); calls.push(count.calls); arrays.push(small); monsters.push(session.run.monsters.length);
  }
  if (same) { console.log(`${fight.padEnd(7)} drawn ${(trace.hash >>> 0).toString(16)} in ${work.length} frames`); continue; }
  const ms = (x: number) => x.toFixed(2).padStart(6);
  console.log(`${arg("--label", "now").padEnd(7)} ${fight.padEnd(7)} frames ${String(work.length).padStart(4)}  monsters ${mean(monsters).toFixed(0).padStart(3)} (most ${Math.max(...monsters)})  frame ms: mean ${ms(mean(work))} p95 ${ms(pct(work, 0.95))} p99 ${ms(pct(work, 0.99))} worst ${ms(Math.max(...work))}`
    + `  | drawing calls ${mean(calls).toFixed(0)}  | step ${ms(mean(step))} draw ${ms(mean(draw))}  | native objects a frame ${mean(objects).toFixed(0)} (most ${Math.max(...objects)})  | small arrays a frame ${mean(arrays).toFixed(0)} (most ${Math.max(...arrays)})`);
}
