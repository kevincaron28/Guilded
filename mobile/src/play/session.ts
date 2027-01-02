// One run on the phone: the engine at 30 steps a second behind a time accumulator, the positions of the step before (so the
// picture can be drawn between two steps at 60 frames a second or more), the step events and when to save a checkpoint.
import {
  CARD_SHIELD, STEPS_PER_SECOND, choose, createDailyRun, decodeLog, encodeLog, pull, replay, reroll, step, type HeroId, type RunState
} from "./engine";
import { eventsOf, snapshot, type Before, type StepEvent } from "./events";
import { HERO_LOOK, type Wear } from "./looks";
import { ghostsFor, type Ghost, type GhostSource } from "./ghosts";

export type Mode = "daily" | "practice" | "campaign" | "coop";
export const STEP_MS = 1000 / STEPS_PER_SECOND;
/** Steps between two checkpoints: every 30 seconds of play. */
export const CHECKPOINT_STEPS = 30 * STEPS_PER_SECOND;
/** At most this many steps per frame: a long stall (a phone call, a slow frame) never fast-forwards the fight. */
const MAX_CATCH_UP = 4;

export interface SessionInit {
  mode: Mode; seed: number; day: string | null; hero: HeroId; log?: string | null;
  /** Daily runs: guildmates' finished runs of the same day, replayed beside mine (ghosts.ts). */
  ghosts?: GhostSource[];
  /** Campaign stages (Trash Pull): the run made by the campaign (never saved or sent), and two talents the session applies. */
  run?: RunState;
  /** Once a stage, rise again with 40% Health. */
  secondWind?: boolean;
  /** Elite chests heal 30 more. */
  chestHeal?: boolean;
  /** What the hero wears from the shop in the crypts (a campaign sets it with the rest of its look). */
  wear?: Wear;
}

/** A co-op partner as the screen draws them (coop/session.ts fills these; solo runs have none). */
export interface Partner {
  name: string; hero: HeroId; x: number; y: number; px: number; py: number; face: number; moving: boolean;
  hp: number; maxHp: number; alive: boolean; shots: RunState["shots"]; weapons: RunState["weapons"];
  /** 0 to 1 while a partner stands by them (a fallen hero being raised). */
  raise: number;
  /** What is left of the shield they choose a card behind, 0 to 1 (0: none). */
  guard: number;
  /** What their hero wears from the shop. */
  wear?: Wear | undefined;
  /** Their class power at work (engine PowerState), and the class cards they hold. */
  pow?: RunState["pow"]; feats?: RunState["feats"];
}

/** What is left of a hero's card shield, 0 to 1. */
export const guardOf = (m: { guard?: number; maxHp: number }): number => (m.guard ? Math.min(1, m.guard / Math.max(1, (m.maxHp * CARD_SHIELD.pct) / 100)) : 0);

export interface Advance { steps: number; events: StepEvent[]; checkpoint: boolean }

export class Session {
  readonly mode: Mode;
  readonly seed: number;
  readonly day: string | null;
  run: RunState;
  /** Real milliseconds not yet turned into steps. */
  protected acc = 0;
  /** Where the hero and each monster stood before the last step. */
  prevX: number; prevY: number;
  prevMonsters = new Map<number, number[]>();
  /** The snapshot of the step before, filled again each step (events.ts). */
  protected before: Before | undefined;
  private savedTick: number;
  readonly ghosts: Ghost[];
  private secondWind: boolean;
  private readonly chestHeal: boolean;
  /** The hero rose again this run (the Second Wind talent). */
  revived = false;
  /** Co-op partners, drawn beside my hero (none in a solo run). */
  partners: Partner[] = [];

  constructor(init: SessionInit) {
    this.mode = init.mode; this.seed = init.seed >>> 0; this.day = init.day;
    // only a campaign stage dresses the hero in its gear (the campaign sets HERO_LOOK just before)
    if (init.mode !== "campaign") { HERO_LOOK.tier = 0; HERO_LOOK.weapon = -1; HERO_LOOK.tint = null; HERO_LOOK.look = null; HERO_LOOK.pull = null; HERO_LOOK.skin = null; const worn = init.wear; HERO_LOOK.wear = worn ? () => worn : null; }
    this.secondWind = !!init.secondWind; this.chestHeal = !!init.chestHeal;
    if (init.run) this.run = init.run;
    else if (init.log) {
      const log = decodeLog(init.log);
      const run = log && log.hero === init.hero ? replay(this.seed, log) : null;
      if (!run) throw new Error("That saved run can no longer be played.");
      this.run = run;
    } else this.run = createDailyRun(this.seed, init.hero); // daily and practice: the one-minute crypt rush (engine 4)
    this.prevX = this.run.x; this.prevY = this.run.y;
    this.savedTick = this.run.tick;
    this.ghosts = init.mode === "daily" && init.ghosts ? ghostsFor(this.seed, init.ghosts) : [];
    for (const g of this.ghosts) g.catchUp(this.run.tick, 1_000_000);
  }

  get playing(): boolean { return this.run.phase === "play"; }

  /** Run the steps that `ms` real milliseconds hold with the stick at `stick` (0-16). */
  advance(ms: number, stick: number): Advance {
    const out: Advance = { steps: 0, events: [], checkpoint: false };
    if (this.run.phase !== "play") { this.acc = 0; return out; }
    this.acc = Math.min(this.acc + Math.max(0, ms), STEP_MS * MAX_CATCH_UP);
    while (this.acc >= STEP_MS && this.run.phase === "play") {
      this.acc -= STEP_MS;
      this.remember();
      const before = this.before = snapshot(this.run, this.before);
      const elites = this.run.elites;
      step(this.run, stick);
      out.steps++;
      if (this.chestHeal && this.run.elites > elites && this.run.alive) this.run.hp = Math.min(this.run.maxHp, this.run.hp + 30);
      if ((this.run.phase as RunState["phase"]) === "done" && !this.run.alive && this.secondWind) {
        // Second Wind: back on your feet with 40% Health, once
        this.secondWind = false; this.revived = true;
        this.run.alive = true; this.run.hp = Math.max(1, Math.round(this.run.maxHp * 0.4)); this.run.phase = "play"; this.run.killedBy = "";
        this.run.effects.push({ k: "heal", x: this.run.x, y: this.run.y, r: 0, d: 0, ttl: 30 }, { k: "levelup", x: this.run.x, y: this.run.y, r: 0, d: 0, ttl: 20 });
      }
      for (const e of eventsOf(before, this.run)) out.events.push(e);
      if (this.run.tick - this.savedTick >= CHECKPOINT_STEPS || this.run.phase !== "play") out.checkpoint = true;
    }
    if (this.run.phase !== "play") this.acc = 0;
    for (const g of this.ghosts) g.catchUp(this.run.tick);
    return out;
  }

  /** 0 to 1: how far the picture is between the step before and the current one. */
  get alpha(): number { return this.run.phase === "play" ? Math.min(1, this.acc / STEP_MS) : 1; }

  /** The run was saved here: the next checkpoint is 30 seconds of play away. */
  saved(): void { this.savedTick = this.run.tick; }

  choose(index: number): void {
    choose(this.run, index);
    this.prevX = this.run.x; this.prevY = this.run.y; this.prevMonsters.clear();
  }

  /** Take a card in a one-minute fight: what its burst did (the fight never stopped, so the picture goes on from where it is). */
  take(index: number): StepEvent[] {
    const before = snapshot(this.run);
    choose(this.run, index);
    return eventsOf(before, this.run);
  }

  reroll(): void { reroll(this.run); }

  /** One-minute fights: the PULL (false when it isn't charged). */
  pull(): boolean { return this.run.blitz ? pull(this.run) : false; }

  get log(): string { return encodeLog(this.run.log); }

  protected remember(): void {
    this.prevX = this.run.x; this.prevY = this.run.y;
    const map = this.prevMonsters;
    // each monster keeps its row from step to step; the rows of the slain go now and then (their ids never come back)
    if (map.size > this.run.monsters.length + 80) map.clear();
    for (const m of this.run.monsters) {
      const at = map.get(m.id);
      if (at) { at[0] = m.x; at[1] = m.y; } else map.set(m.id, [m.x, m.y]);
    }
  }
}

/** A random practice seed (practice never reaches the bot). */
export const practiceSeed = (): number => (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
