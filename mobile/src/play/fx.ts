// The run's juice: particles, damage numbers, hit flashes, screen shake, the hurt and level-up glows and the camera. All of it
// is drawing only, in floating point and in engine units (1 unit = 16 sub-units); the rules never read it.
import { ATLAS } from "./atlas";
import { HEROES, MONSTERS, RING_R, SUB, type RunState } from "./engine";
import type { StepEvent } from "./events";
import { HEFT, castCue } from "./heft";
import { HERO_LOOK, pullLookOf } from "./looks";

export type Rgba = [number, number, number, number];

export interface Particle {
  /** Atlas sprite: fx:dot, fx:spark, fx:star, fx:puff, fx:ring. */
  sprite: string;
  x: number; y: number; vx: number; vy: number;
  /** Upward pull (negative) or gravity (positive), units / s². */
  ay: number;
  drag: number;
  life: number; max: number;
  size: number; grow: number;
  rot: number; spin: number;
  color: Rgba;
  additive: boolean;
  /** Spark sprites point along their motion. */
  align: boolean;
}

export interface Floater { x: number; y: number; vy: number; value: number; life: number; max: number; big: boolean; color: Rgba }

/** Death puff colours by monster (and "boss"). */
const BLOOD: Record<string, Rgba> = {
  crypt_rat: [0.55, 0.5, 0.48, 1], cinder_imp: [1, 0.55, 0.2, 1], bog_lurker: [0.45, 0.7, 0.3, 1], bone_archer: [0.9, 0.88, 0.8, 1],
  grave_hound: [0.4, 0.95, 0.55, 1], ash_cultist: [0.55, 0.52, 0.5, 1], rust_golem: [0.8, 0.45, 0.2, 1], storm_harpy: [0.6, 0.6, 1, 1],
  barrow_knight: [0.45, 1, 0.9, 1], ogre_brute: [0.6, 0.7, 0.4, 1], mire_hag: [0.7, 1, 0.35, 1], spiderling: [0.75, 0.25, 0.45, 1],
  bat: [0.45, 0.35, 0.6, 1], boss: [1, 0.8, 0.4, 1]
};

/** Each class's PULL ending (engine ENDINGS). */
const ENDING_COLOR: Record<string, Rgba> = {
  warrior: [1, 0.66, 0.25, 1], paladin: [1, 0.86, 0.4, 1], hunter: [0.65, 1, 0.4, 1], rogue: [0.42, 0.36, 0.55, 0.7], priest: [1, 0.96, 0.78, 1], shaman: [0.4, 0.7, 1, 1],
  mage: [0.6, 0.9, 1, 1], warlock: [0.68, 0.4, 1, 1], druid: [0.5, 0.95, 0.35, 1]
};

const BANNER_SPARKS: Rgba[] = [[1, 0.84, 0.43, 1], [0.75, 0.47, 1, 1], [1, 0.59, 0.24, 1]];

/** The painted hit spark, or the soft dot on a sheet without it. */
const HIT_PAINTED = "fx:hit" in ATLAS;
/** How long a chest stays (ms): 150 closed, 200 bursting open, then open, the last 400 fading. */
export const CHEST_MS = 2350;
/** How long a used shrine stays (ms), fading. */
export const SPENT_MS = 1500;
/** How long the breath and the shared blow show as they land (ms). */
export const LANDING_MS = 250;

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Where a hero's companion stands: it trots or flies (`up` off the ground) after the hero, drawing only. */
export interface Pet { x: number; y: number; side: "l" | "r"; at: number; up?: number }

/** What a hero's trail left: `n` counts them all, `drops` holds the last few. */
export interface Trail { x: number; y: number; n: number; drops: { x: number; y: number; at: number; bit: string; turn: number; size: number }[] }

export class Fx {
  particles: Particle[] = [];
  floaters: Floater[] = [];
  /** Monster id -> real time (ms) its white hit flash ends. */
  flashes = new Map<number, number>();
  heroFlashUntil = 0;
  /** 0-1: screen shake strength, falls by 1.8 a second. */
  trauma = 0;
  /** 0-1: the red edge after a hit. */
  hurt = 0;
  /** 0-1: the gold glow after a level-up. */
  glow = 0;
  /** Where and when the War Banner last hit (real time, ms), and the last PULL of any kind. */
  banner: { x: number; y: number; at: number } | null = null;
  boomAt = -1e9;
  /** The experience bar as drawn: eases toward the real value, so a shard fills it smoothly. */
  xpShown = 0;
  /** Loot beams where an elite or the boss fell (world units, real time ms): purple for epic, orange for legendary. */
  beams: { x: number; y: number; at: number; color: Rgba }[] = [];
  /** Chests opened where an elite fell or a shrine gave one (world units, real time ms). */
  chests: { x: number; y: number; at: number }[] = [];
  /** Shrines just taken. */
  spent: { x: number; y: number; at: number }[] = [];
  /** A breath (all but the safe circle) or a shared blow landing: its circle. The engine drops the hazard on the step it lands. */
  landings: { k: "breath" | "soak"; x: number; y: number; r: number; at: number }[] = [];
  private standing = new Set<number>();
  /** Real time the boss banner was raised (0: none). */
  bossAt = 0;
  /** The shop's companions, by whose they are, where each was last drawn (render.ts). */
  pets = new Map<string, Pet>();
  /** The shop's trails, by whose they are: where the last thing was left, and what still lies there (render.ts). */
  trails = new Map<string, Trail>();
  /** Fallen monsters, drawn toppling and fading where they died (world units, real time ms; `monster` is its id or "boss"). */
  corpses: { monster: string; x: number; y: number; at: number; side: "l" | "r"; big: number; boss: boolean }[] = [];
  /** Monster id -> where its last hit came from (unit vector, world units), for the recoil. */
  recoil = new Map<number, [number, number]>();
  /** The hero's own weapon striking: when (ms, 0: not yet), which way (null: all around), and the marks it leaves (render.ts). */
  cast: { at: number; dir: number | null } = { at: 0, dir: null };
  marks: { x: number; y: number; dir: number; at: number; turn: number }[] = [];
  /** The camera thrown along a heavy blow, easing back (world units). */
  kickX = 0; kickY = 0;
  private casts = 0;
  /** Monster id -> where it is drawn (eased toward the engine's spot so a packed crowd doesn't shiver) and the way it faces (held 140 ms before it turns, so it doesn't flicker while it jostles beside the hero). */
  shown = new Map<number, { x: number; y: number; side: "l" | "r"; want?: "l" | "r"; wantAt: number; seen: number }>();
  lastFrame = 0;
  camX: number; camY: number;
  focus: { x: number; y: number; left: number } | null = null;
  lowEnd = false;
  /** The player asked for a calmer picture (pause menu): a quarter of the shake, softer glows. */
  calm = false;
  private lastHitSound = 0;
  private shardNote = 0;
  private shardRun = 0;
  private lastShard = 0;
  private dustDebt = 0;

  constructor(run: RunState) {
    this.camX = run.x / SUB; this.camY = run.y / SUB;
  }

  get cap(): number { return this.lowEnd ? 140 : 420; }

  /** Sounds and haptics the events asked for this frame (the screen plays them). */
  react(events: StepEvent[], run: RunState, now: number, cue: (name: string, rate?: number) => void): void {
    let kills = 0;
    // a crowd being mown (one-minute fights): past this many blows in one frame, the rest flash but throw no sparks
    let shown = 0;
    const most = this.lowEnd ? 6 : 14;
    for (const e of events) {
      switch (e.k) {
        case "hit": {
          this.flashes.set(e.id, now + HIT_MS);
          { if (this.recoil.size > 300) this.recoil.clear(); const dx = e.x - run.x, dy = e.y - run.y, d = Math.hypot(dx, dy) || 1; this.recoil.set(e.id, [dx / d, dy / d]); }
          if (++shown > most && !e.big) break;
          if (e.amount >= 1) this.floater(e.x / SUB + rand(-6, 6), e.y / SUB - 14, e.amount, e.big);
          // the impact: a white-hot flash where the blow landed and sparks thrown off it (bigger on an elite or the boss)
          this.burst(e.x / SUB, e.y / SUB - 6, 1, HIT_PAINTED
            ? { sprite: "fx:hit", color: [1, 0.97, 0.85, 0.85], speed: [0, 0], life: [0.12, 0.15], size: e.big ? [38, 46] : [22, 28], additive: true, grow: 0.3 }
            : { sprite: "fx:dot", color: [1, 0.97, 0.85, 0.6], speed: [0, 0], life: [0.12, 0.15], size: e.big ? [30, 36] : [18, 22], additive: true, grow: -0.4 });
          this.burst(e.x / SUB, e.y / SUB, e.big ? 5 : 3, { sprite: "fx:spark", color: [1, 0.95, 0.7, 1], speed: [90, 190], life: [0.12, 0.24], size: [7, 11], additive: true, align: true });
          if (now - this.lastHitSound > 70) { cue("hit", 0.88 + Math.random() * 0.24); this.lastHitSound = now; }
          break;
        }
        case "cast": {
          const h = HEFT[run.hero], x = run.x / SUB, y = run.y / SUB - 10, dir = e.dir ?? (run.face / 64) * Math.PI * 2;
          this.cast = { at: now, dir: e.dir };
          this.marks = [...this.marks.filter((m) => now - m.at < 400), { x, y, dir, at: now, turn: this.casts++ }];
          const cx = Math.cos(dir), cy = Math.sin(dir), all = e.dir === null;
          if (!all && h.kick) { const n = this.calm ? 0.3 : 1; this.kickX += cx * h.kick * n; this.kickY += cy * h.kick * n; }
          // the heavier the blow, the more it throws: sparks fly along it, and a wide swing raises dust in front
          if (h.mark === "cut") {
            this.spray(x + cx * 46, y + cy * 46, dir, 0.9, 9, { sprite: "fx:spark", color: h.color, speed: [160, 380], life: [0.16, 0.32], size: [9, 15], additive: true, align: true, drag: 3 });
            this.spray(x + cx * 40, y + 12 + cy * 40, dir, 0.7, 4, { sprite: "fx:puff", color: [0.55, 0.46, 0.36, 0.5], speed: [50, 150], life: [0.3, 0.5], size: [14, 24], grow: 1.3, drag: 3 });
            if (e.hits >= 4) this.trauma = Math.min(0.45, Math.max(this.trauma, 0.3));
          } else if (h.mark === "claws") this.spray(x + cx * 34, y + cy * 34, dir, 0.8, 6, { sprite: "fx:spark", color: h.color, speed: [90, 240], life: [0.18, 0.34], size: [7, 12], additive: true, align: true, drag: 3 });
          else if (h.mark === "flash") this.spray(x + cx * 24, y + cy * 24, dir, 0.5, 5, { sprite: "fx:spark", color: h.color, speed: [120, 300], life: [0.12, 0.26], size: [6, 11], additive: true, align: true, drag: 3 });
          else if (h.mark === "ring") this.burst(x, y, 5, { sprite: "fx:star", color: h.color, speed: [30, 90], life: [0.35, 0.6], size: [6, 10], additive: true, ay: -90, spin: 4 });
          cue(castCue(run.hero), 0.95 + Math.random() * 0.1);
          break;
        }
        case "kill": {
          kills++;
          if (this.corpses.length > 40) this.corpses.shift();
          // the body falls where it was drawn, facing the way it faced (no jump from the engine's last spot)
          const seen = this.shown.get(e.id);
          this.shown.delete(e.id);
          this.corpses.push({ monster: e.monster, x: seen?.x ?? e.x / SUB, y: seen?.y ?? e.y / SUB, at: now, side: seen?.side ?? (e.x < run.x ? "r" : "l"), big: e.boss ? 1 : e.elite ? 0.5 : 0, boss: e.boss });
          if (kills > most && !e.elite && !e.boss) break;
          const c = BLOOD[e.monster] ?? [0.8, 0.8, 0.8, 1];
          this.burst(e.x / SUB, e.y / SUB - 6, 1, { sprite: "fx:ring", color: [1, 0.95, 0.8, 0.55], speed: [0, 0], life: [0.24, 0.3], size: [10, 12], additive: true, grow: 2.2 });
          const big = e.boss ? 4 : e.elite ? 2.2 : Math.max(0.8, e.size / 12);
          this.burst(e.x / SUB, e.y / SUB, Math.round(3 * big), { sprite: "fx:puff", color: [c[0] * 0.6, c[1] * 0.6, c[2] * 0.6, 0.75], speed: [20, 60 * big], life: [0.35, 0.6], size: [10 * big, 18 * big], grow: 1.6, drag: 3 });
          this.burst(e.x / SUB, e.y / SUB, Math.round(4 * big), { sprite: "fx:spark", color: c, speed: [100, 220 * Math.sqrt(big)], life: [0.3, 0.5], size: [8, 13], additive: true, align: true, drag: 3 });
          this.burst(e.x / SUB, e.y / SUB, 1, { sprite: "fx:dot", color: [0.6, 0.85, 1, 0.8], speed: [5, 15], life: [0.7, 0.9], size: [10, 14], additive: true, ay: -90 });
          if (e.elite || e.boss) {
            this.ring(e.x / SUB, e.y / SUB, e.boss ? 260 : 140, [1, 0.85, 0.5, 0.9], 0.5);
            this.burst(e.x / SUB, e.y / SUB, e.boss ? 60 : 26, { sprite: "fx:star", color: [1, 0.85, 0.4, 1], speed: [120, e.boss ? 520 : 320], life: [0.4, 0.9], size: [8, 16], additive: true, drag: 1.6, spin: 6 });
            if (e.boss && run.blitz) {
              this.focus = { x: e.x / SUB, y: e.y / SUB, left: 1.6 }; this.glow = 1;
              for (const [q, t] of [[520, 0.9], [340, 0.7], [190, 0.5]] as const) this.ring(e.x / SUB, e.y / SUB, q, [1, 0.8, 0.35, 1], t);
              this.burst(e.x / SUB, e.y / SUB, 1, { sprite: "fx:dot", color: [1, 0.92, 0.7, 1], speed: [0, 0], life: [0.3, 0.34], size: [340, 360], additive: true, grow: 0.8 });
              this.burst(e.x / SUB, e.y / SUB, 90, { sprite: "fx:star", color: [1, 0.8, 0.25, 1], speed: [120, 520], life: [0.8, 1.6], size: [10, 22], additive: true, ay: 160, spin: 7, drag: 1.6 });
              this.burst(e.x / SUB, e.y / SUB, 40, { sprite: "fx:puff", color: [0.5, 0.36, 0.28, 0.7], speed: [60, 300], life: [0.6, 1.2], size: [30, 60], grow: 1.5, drag: 2.4 });
            }
            this.trauma = Math.min(1, this.trauma + (e.boss ? 0.9 : 0.45));
            cue(e.boss ? "bossdown" : "elite");
            this.beams.push({ x: e.x / SUB, y: e.y / SUB, at: now, color: e.boss ? [1, 0.5, 0, 1] : [0.64, 0.21, 0.93, 1] });
          }
          break;
        }
        case "hurt":
          this.trauma = Math.min(1, this.trauma + 0.28 + Math.min(0.4, e.amount / 50));
          this.hurt = 1; this.heroFlashUntil = now + 140;
          this.burst(run.x / SUB, run.y / SUB - 8, 6, { sprite: "fx:spark", color: [1, 0.35, 0.3, 1], speed: [80, 180], life: [0.15, 0.3], size: [8, 12], additive: true, align: true });
          cue("hurt");
          break;
        case "heal":
          if (e.amount >= 5) {
            this.burst(run.x / SUB, run.y / SUB, 10, { sprite: "fx:star", color: [0.5, 1, 0.55, 1], speed: [20, 60], life: [0.5, 0.9], size: [6, 10], additive: true, ay: -120, spin: 4 });
            cue("heal");
          }
          break;
        case "shard":
          this.burst(run.x / SUB, run.y / SUB - 6, 2 * Math.min(4, e.count), { sprite: "fx:star", color: [0.7, 0.9, 1, 1], speed: [30, 80], life: [0.25, 0.4], size: [5, 8], additive: true, ay: -60, spin: 5 });
          // a run of pickups climbs in pitch (it resets after a short pause), so sweeping up a pile of shards sings
          this.shardRun = now - this.lastShard < 900 ? Math.min(14, this.shardRun + 1) : 0;
          this.lastShard = now;
          cue(`shard${this.shardNote++ % 3}`, 1 + this.shardRun * 0.05);
          break;
        case "levelup":
          this.glow = 1;
          this.ring(run.x / SUB, run.y / SUB, 160, [1, 0.85, 0.45, 1], 0.55);
          this.burst(run.x / SUB, run.y / SUB, 30, { sprite: "fx:star", color: [1, 0.85, 0.4, 1], speed: [40, 120], life: [0.6, 1.1], size: [6, 12], additive: true, ay: -200, spin: 5, drag: 1 });
          cue("levelup");
          break;
        case "boss":
          this.bossAt = now; this.trauma = Math.min(1, this.trauma + 0.6);
          { const m = run.blitz ? run.monsters.find((o) => o.boss) : undefined; if (m) { this.trauma = 1; this.focus = { x: m.x / SUB, y: m.y / SUB, left: 1.3 }; this.ring(m.x / SUB, m.y / SUB, 360, [1, 0.4, 0.2, 1], 0.7); this.burst(m.x / SUB, m.y / SUB, 40, { sprite: "fx:puff", color: [0.5, 0.38, 0.28, 0.7], speed: [80, 320], life: [0.5, 1], size: [28, 54], grow: 1.5, drag: 2.4 }); } }
          cue("horn"); cue("boss");
          break;
        case "chest":
          cue("chest");
          break;
        case "ready":
          this.ring(run.x / SUB, run.y / SUB, 110, [1, 0.62, 0.2, 1], 0.4);
          cue("ready");
          break;
        case "boom": {
          const x = run.x / SUB, y = run.y / SUB;
          this.trauma = 1; this.glow = 1; this.boomAt = now;
          const art = pullLookOf(run.hero);
          if (art) {
            // a PULL of the shop: its own colour, and its own things flying out (as many pieces as the usual one)
            const [r, g, b] = art.color, room = this.cap - (this.lowEnd ? 50 : 100);
            // the blows before it may have filled the screen: the oldest sparks make room, unseen in the flash
            if (this.particles.length > room) this.particles.splice(0, this.particles.length - Math.max(0, room));
            this.ring(x, y, 420, [r, g, b, 1], 0.55); this.ring(x, y, 260, [1, 1, 1, 1], 0.4);
            this.burst(x, y, 1, { sprite: "fx:dot", color: [r * 0.5 + 0.5, g * 0.5 + 0.5, b * 0.5 + 0.5, 0.8], speed: [0, 0], life: [0.2, 0.22], size: [260, 280], additive: true, grow: 0.8 });
            this.burst(x, y, 36, { sprite: "fx:spark", color: [r, g, b, 1], speed: [220, 620], life: [0.3, 0.7], size: [12, 22], additive: true, align: true, drag: 2.2 });
            for (const bit of art.bits) this.burst(x, y, Math.ceil(36 / art.bits.length), { sprite: `shop:bit:${bit}`, color: [1, 1, 1, 1], speed: [150, 520], life: [0.7, 1.3], size: [15, 27], spin: 4, drag: 2.1 });
            this.burst(x, y, 20, { sprite: "fx:puff", color: [r * 0.45, g * 0.45, b * 0.45, 0.5], speed: [60, 260], life: [0.4, 0.8], size: [24, 44], grow: 1.4, drag: 2.6 });
            cue("boom");
            break;
          }
          if (HERO_LOOK.pull === "banner") {
            // the War Banner hits: dust off the ground, gold and violet sparks and torn cloth; the waves and the cracks are render.ts's
            const few = this.lowEnd ? 0.6 : 1, room = this.cap - Math.ceil(100 * few);
            if (this.particles.length > room) this.particles.splice(0, this.particles.length - Math.max(0, room));
            this.trauma = 0; this.glow = 0.5; this.banner = { x, y, at: now };
            this.burst(x, y, 1, { sprite: "fx:dot", color: [1, 0.89, 0.67, 0.65], speed: [0, 0], life: [0.12, 0.14], size: [130, 140], additive: true, grow: 1.2 });
            for (const c of BANNER_SPARKS) this.burst(x, y, Math.ceil(16 * few), { sprite: "fx:spark", color: c, speed: [160, 560], life: [0.35, 0.9], size: [9, 18], additive: true, align: true, drag: 1.6, ay: 260 });
            for (let i = 0; i < 4; i++) this.burst(x, y - 72, Math.ceil(5 * few), { sprite: `wb:rag${i}`, color: [1, 1, 1, 1], speed: [70, 330], life: [0.9, 1.7], size: [8, 14], spin: 7, drag: 2.4, ay: 90 });
            this.burst(x, y + 6, Math.ceil(26 * few), { sprite: "fx:puff", color: [0.73, 0.66, 0.55, 0.55], speed: [60, 250], life: [0.45, 0.95], size: [20, 40], grow: 1.5, drag: 2.8 });
            cue("boom");
            break;
          }
          this.ring(x, y, 420, [1, 0.8, 0.35, 1], 0.55); this.ring(x, y, 260, [1, 0.95, 0.75, 1], 0.4);
          this.burst(x, y, 1, { sprite: "fx:dot", color: [1, 0.9, 0.6, 0.9], speed: [0, 0], life: [0.2, 0.22], size: [260, 280], additive: true, grow: 0.8 });
          this.burst(x, y, 70, { sprite: "fx:spark", color: [1, 0.75, 0.3, 1], speed: [220, 620], life: [0.3, 0.7], size: [12, 22], additive: true, align: true, drag: 2.2 });
          this.burst(x, y, 26, { sprite: "fx:puff", color: [0.5, 0.38, 0.28, 0.6], speed: [60, 260], life: [0.4, 0.8], size: [24, 44], grow: 1.4, drag: 2.6 });
          cue("boom");
          break;
        }
        case "combo":
          break;
        case "end":
          break;
      }
    }
    if (kills >= 1) cue("kill", 0.9 + Math.random() * 0.2);
  }

  /** Where my hunter's wolf is drawn: eased behind the engine like the crowd. */
  wolfAt(x: number, y: number, ease: number): { x: number; y: number } {
    let at = this.wolf;
    if (!at || Math.abs(at.x - x) + Math.abs(at.y - y) > 160) at = this.wolf = { x, y };
    at.x += (x - at.x) * ease * 0.6; at.y += (y - at.y) * ease * 0.6;
    return at;
  }
  private wolf: { x: number; y: number } | undefined;
  /** The colour of the PULL I wear from the shop, if any: my class's ending throws that one, so the two read as one blast. */
  pullColor: readonly number[] | null = null;
  /** My PULL is the War Banner. */
  planted = false;
  private ended: { x: number; y: number; at: number }[] = [];

  /** A class's PULL leaves something behind: its colours thrown out once, over the blast. */
  private ending(x: number, y: number, hero: string, now: number): void {
    this.ended = this.ended.filter((e) => now - e.at < 900); // two heroes' endings can be on the screen together
    if (this.ended.some((e) => e.x === x && e.y === y)) return;
    this.ended.push({ x, y, at: now });
    const w = this.pullColor, c: Rgba = w ? [w[0]!, w[1]!, w[2]!, 1] : ENDING_COLOR[hero] ?? [1, 0.85, 0.4, 1];
    // the War Banner has waves of its own: the class adds one soft ring to them
    if (this.planted) this.ring(x, y, 300, [c[0], c[1], c[2], 0.35], 0.42); else { this.ring(x, y, 480, c, 0.6); this.ring(x, y, 300, c, 0.42); }
    this.burst(x, y, 26, { sprite: hero === "rogue" ? "fx:puff" : "fx:star", color: c, speed: [140, 460], life: [0.5, 1], size: hero === "rogue" ? [30, 54] : [12, 22], additive: hero !== "rogue", spin: 5, drag: 2 });
    if (hero === "priest" || hero === "druid") this.burst(x, y, 16, { sprite: "fx:star", color: [0.55, 1, 0.6, 1], speed: [20, 90], life: [0.7, 1.2], size: [8, 14], additive: true, ay: -130, spin: 4 });
  }

  /** Read once a frame: chests as they open, shrines as they are taken, and the breath and shared blow as they land. Drawing only. */
  watch(run: RunState, now: number): void {
    const near = (a: { x: number; y: number }, x: number, y: number) => a.x === x && a.y === y;
    this.chests = this.chests.filter((c) => now - c.at < CHEST_MS);
    this.spent = this.spent.filter((c) => now - c.at < SPENT_MS);
    this.landings = this.landings.filter((c) => now - c.at < LANDING_MS);
    for (const e of run.effects) {
      const x = e.x / SUB, y = e.y / SUB;
      if (e.k === "ending") { this.ending(x, y, HEROES[e.d]?.id ?? "", now); continue; }
      if (e.k === "chest" && !this.chests.some((c) => near(c, x, y))) this.chests.push({ x, y, at: now });
      // `d` marks the gap of a boss's closing ring, which is no breath
      else if ((e.k === "soak" || (e.k === "safe" && !e.d)) && e.ttl <= 3 && !this.landings.some((l) => near(l, x, y))) this.landings.push({ k: e.k === "soak" ? "soak" : "breath", x, y, r: e.r / SUB, at: now + (e.ttl / 30) * 1000 });
    }
    run.shrines?.forEach((s, i) => {
      if (!s.got) { this.standing.add(i); return; }
      if (this.standing.delete(i)) this.spent.push({ x: s.x / SUB, y: s.y / SUB, at: now });
    });
  }

  /** A weapon awakened: a double golden ring, a fountain of stars and a jolt around the hero. */
  awaken(run: RunState): void {
    const x = run.x / SUB, y = run.y / SUB;
    this.glow = 1;
    this.trauma = Math.min(1, this.trauma + 0.5);
    this.ring(x, y, 220, [1, 0.8, 0.35, 1], 0.6);
    this.ring(x, y, 120, [1, 0.95, 0.7, 1], 0.4);
    this.burst(x, y, 48, { sprite: "fx:star", color: [1, 0.78, 0.3, 1], speed: [80, 320], life: [0.6, 1.2], size: [8, 16], additive: true, ay: -160, spin: 6, drag: 1.4 });
  }

  /** The scare springs: earth thrown up all around the ring as the monsters climb out. */
  sprung(run: RunState): void {
    const b = run.blitz;
    if (!b) return;
    const x = b.ringX / SUB, y = b.ringY / SUB;
    this.trauma = Math.min(1, this.trauma + 0.7);
    this.ring(x, y, RING_R + 60, [1, 0.35, 0.15, 1], 0.45);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2, px = x + Math.cos(a) * RING_R, py = y + Math.sin(a) * RING_R;
      this.burst(px, py, 2, { sprite: "fx:puff", color: [0.36, 0.26, 0.2, 0.85], speed: [30, 120], life: [0.4, 0.8], size: [18, 34], grow: 1.5, drag: 2.6 });
      this.burst(px, py, 1, { sprite: "fx:spark", color: [1, 0.55, 0.2, 1], speed: [120, 260], life: [0.25, 0.5], size: [9, 14], additive: true, align: true });
    }
  }

  /** The boss is down: the whole horde falls with it, a wave running out from the hero (the fight is over; only the picture changes). */
  rout(run: RunState, now: number): void {
    const near = run.monsters.map((m) => ({ m, d: Math.hypot(m.x - run.x, m.y - run.y) / SUB })).sort((a, b) => a.d - b.d);
    const fallen: Fx["corpses"] = [];
    near.forEach(({ m, d }, i) => {
      const at = this.shown.get(m.id), x = at?.x ?? m.x / SUB, y = at?.y ?? m.y / SUB, def = MONSTERS[m.k];
      if (d > 560 || !def) return;
      fallen.push({ monster: def.id, x, y, at: now + d * 0.9, side: at?.side ?? (m.x < run.x ? "r" : "l"), big: m.elite ? 0.5 : 0, boss: false });
      if (i < 44) this.burst(x, y - 6, 1, { sprite: "fx:puff", color: [0.55, 0.42, 0.34, 0.7], speed: [20, 90], life: [0.4, 0.8], size: [16, 28], grow: 1.6, drag: 2.6 });
    });
    this.corpses = [...fallen, ...this.corpses]; // the boss lies on top
    this.ring(run.x / SUB, run.y / SUB, 520, [1, 0.85, 0.45, 0.9], 0.7);
    // time has stopped for the engine: its circles and shots would hang in the air
    run.monsters = []; run.effects = []; run.hazards = []; run.shots = [];
  }

  /** The hero goes down: a red burst and a hard shake before the result. */
  fallen(run: RunState): void {
    const x = run.x / SUB, y = run.y / SUB;
    this.trauma = 1; this.hurt = 1.6;
    this.ring(x, y, 200, [1, 0.2, 0.12, 1], 0.6);
    this.burst(x, y, 26, { sprite: "fx:puff", color: [0.6, 0.12, 0.1, 0.8], speed: [40, 220], life: [0.5, 1], size: [16, 34], grow: 1.5, drag: 2.6 });
  }

  /** Advance by dt seconds and follow the hero (world units). */
  update(dt: number, heroX: number, heroY: number, face: number, moving: boolean): void {
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
    this.hurt = Math.max(0, this.hurt - dt * 2.2);
    this.glow = Math.max(0, this.glow - dt * 1.4);
    // the camera leads a little in the direction of travel and eases after the hero
    const lead = moving ? 36 : 0, a = (face / 64) * Math.PI * 2;
    let tx = heroX + Math.cos(a) * lead, ty = heroY + Math.sin(a) * lead;
    // the boss's landing and its fall pull the view toward it for a moment
    if (this.focus) { this.focus.left -= dt; tx = heroX + (this.focus.x - heroX) * 0.7; ty = heroY + (this.focus.y - heroY) * 0.7; if (this.focus.left <= 0) this.focus = null; }
    const k = 1 - Math.exp(-dt * 6);
    this.camX += (tx - this.camX) * k; this.camY += (ty - this.camY) * k;
    const back = Math.exp(-dt * 13);
    this.kickX *= back; this.kickY *= back;
    const ps = this.particles;
    let j = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i]!;
      p.life -= dt;
      if (p.life <= 0) continue;
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag; p.vy = p.vy * drag + p.ay * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.spin * dt;
      ps[j++] = p;
    }
    ps.length = j;
    const fs = this.floaters;
    j = 0;
    for (let i = 0; i < fs.length; i++) {
      const f = fs[i]!;
      f.life -= dt;
      if (f.life <= 0) continue;
      f.y += f.vy * dt; f.vy *= Math.exp(-4 * dt);
      fs[j++] = f;
    }
    fs.length = j;
  }

  /** Dust in the air near the camera and embers rising from the torches on screen. */
  ambient(dt: number, run: RunState, halfW: number, halfH: number): void {
    const rate = this.lowEnd ? 2 : 7;
    this.dustDebt += dt * rate;
    while (this.dustDebt >= 1) {
      this.dustDebt--;
      const life = rand(3, 5);
      this.add({ sprite: "fx:dot", x: this.camX + rand(-halfW, halfW), y: this.camY + rand(-halfH, halfH), vx: rand(-6, 6), vy: rand(-10, -2), ay: 0, drag: 0, life, max: life,
        size: rand(3, 6), grow: 0, rot: 0, spin: 0, color: [1, 0.9, 0.7, 0.35], additive: true, align: false });
    }
    if (this.lowEnd) return;
    for (const tc of run.torches) {
      const x = tc.x / SUB, y = tc.y / SUB;
      if (Math.abs(x - this.camX) > halfW + 40 || Math.abs(y - this.camY) > halfH + 60) continue;
      if (Math.random() < dt * 4) {
        const life = rand(0.6, 1.2);
        this.add({ sprite: "fx:spark", x: x + rand(-4, 4), y: y - 12, vx: rand(-12, 12), vy: rand(-60, -35), ay: -10, drag: 0.5, life, max: life,
          size: rand(4, 6), grow: -0.5, rot: 0, spin: 0, color: [1, 0.6, 0.2, 1], additive: true, align: true });
      }
    }
  }

  /** Screen shake offset in points for this moment. */
  shake(now: number): [number, number] {
    const t = this.trauma * this.trauma * (this.calm ? 3.5 : 14);
    if (t < 0.05) return [0, 0];
    return [Math.sin(now * 0.071) * t + Math.sin(now * 0.153) * t * 0.5, Math.cos(now * 0.083) * t + Math.sin(now * 0.131) * t * 0.5];
  }

  floater(x: number, y: number, value: number, big: boolean): void {
    if (this.floaters.length >= (this.lowEnd ? 16 : 40)) this.floaters.shift();
    this.floaters.push({ x, y, vy: -70, value: Math.round(value), life: 0.7, max: 0.7, big, color: big ? [1, 0.85, 0.35, 1] : [1, 1, 1, 1] });
  }

  ring(x: number, y: number, size: number, color: Rgba, life: number): void {
    this.add({ sprite: "fx:ring", x, y, vx: 0, vy: 0, ay: 0, drag: 0, life, max: life, size: size * 0.2, grow: 5, rot: 0, spin: 0, color, additive: true, align: false });
  }

  burst(x: number, y: number, count: number, o: {
    sprite: string; color: Rgba; speed: [number, number]; life: [number, number]; size: [number, number];
    additive?: boolean; align?: boolean; drag?: number; ay?: number; grow?: number; spin?: number;
  }): void {
    if (this.lowEnd) count = Math.ceil(count / 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, s = rand(o.speed[0], o.speed[1]), life = rand(o.life[0], o.life[1]);
      this.add({
        sprite: o.sprite, x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, ay: o.ay ?? 0, drag: o.drag ?? 0, life, max: life,
        size: rand(o.size[0], o.size[1]), grow: o.grow ?? 0, rot: a, spin: o.spin ? rand(-o.spin, o.spin) : 0, color: o.color,
        additive: o.additive ?? false, align: o.align ?? false
      });
    }
  }

  /** A burst thrown one way: `width` radians to each side of `dir`. */
  private spray(x: number, y: number, dir: number, width: number, count: number, o: Parameters<Fx["burst"]>[3]): void {
    const from = this.particles.length;
    this.burst(x, y, count, o);
    for (let i = from; i < this.particles.length; i++) {
      const p = this.particles[i]!, a = dir + rand(-width, width), s = Math.hypot(p.vx, p.vy);
      p.vx = Math.cos(a) * s; p.vy = Math.sin(a) * s; p.rot = a;
    }
  }

  private add(p: Particle): void {
    // full: the new spark is skipped (cutting the oldest made sparks on screen vanish mid-flight in a big swarm)
    if (this.particles.length >= this.cap) return;
    this.particles.push(p);
  }
}

/**
 * Frame time watch: below about 45 frames a second for 3 seconds, the game turns on its low-end mode (fewer particles, no light
 * flicker), and keeps it for the run.
 */
/** How long a struck monster flashes, swells and recoils (ms). */
export const HIT_MS = 130;

export class FrameWatch {
  private slowFor = 0;
  constructor(public low = false) {}
  tick(dt: number): boolean {
    if (this.low) return true;
    if (dt > 1 / 45 && dt < 0.25) this.slowFor += dt; else this.slowFor = Math.max(0, this.slowFor - dt * 0.5);
    if (this.slowFor >= 3) this.low = true;
    return this.low;
  }
}

/**
 * Holds the fight back until the phone shows it evenly: the first picture unpacks the sheets, and a one-minute fight that ran on
 * behind that freeze had lost its first second. Open after four frames in a row came on time, or after a second and a half.
 */
export class StartGate {
  private from = 0;
  private even = 0;
  private opened = false;
  open(now: number, dtMs: number): boolean {
    if (this.opened) return true;
    if (!this.from) { this.from = now; return false; }
    this.even = dtMs < 40 ? this.even + 1 : 0;
    return (this.opened = this.even >= 4 || now - this.from > 1500);
  }
}

/**
 * Frame pacing on fast screens: a 90/120 Hz phone that cannot keep up alternates long and short frames, which looks worse
 * than a steady 60. After two seconds in which a fifth of the frames missed a 120 Hz budget, frames are drawn at most 60
 * times a second for the rest of the run.
 */
export class FramePace {
  private fast = 0;
  private late = 0;
  private seen = 0;
  private lastDrawn = 0;
  cap60 = false;
  /** Whether this display frame should be drawn (false: skip it, the next one comes soon). */
  draw(now: number, dt: number, workMs: number): boolean {
    if (!this.cap60 && dt > 0 && dt < 0.25) {
      this.seen += dt;
      if (dt < 1 / 90) this.fast++;
      if (workMs > 7 || dt > 1 / 75) this.late++;
      if (this.seen >= 2) {
        const total = Math.max(1, this.fast + this.late);
        if (this.fast > 30 && this.late / total > 0.2) this.cap60 = true;
        this.seen = 0; this.fast = 0; this.late = 0;
      }
    }
    if (this.cap60 && now - this.lastDrawn < 1000 / 60 - 2) return false;
    this.lastDrawn = now;
    return true;
  }
}

/** The frame meter: frames a second, the slowest frame and the JS time a frame took, over the last second. */
export class FrameMeter {
  private frames = 0;
  private worst = 0;
  private work = 0;
  private since = 0;
  text = "";
  /** Adds a drawn frame; true when the text changed (once a second). */
  add(now: number, dtMs: number, workMs: number, capped: boolean): boolean {
    if (!this.since) this.since = now;
    this.frames++;
    this.worst = Math.max(this.worst, dtMs);
    this.work += workMs;
    if (now - this.since < 1000) return false;
    const secs = (now - this.since) / 1000;
    this.text = `${Math.round(this.frames / secs)} fps${capped ? " (60 cap)" : ""} · slowest ${Math.round(this.worst)} ms · JS ${(this.work / this.frames).toFixed(1)} ms`;
    this.frames = 0; this.worst = 0; this.work = 0; this.since = now;
    return true;
  }
}
