// Draws one frame of a run with react-native-skia: the floor and walls, decals, pillars and graves, every sprite from one
// texture atlas, the effects, the particles, the torch light and the screen-space bars. Called on the JS thread each frame to
// record a picture that the Canvas shows (docs/plans/DAILY_DUNGEON_RUN.md, section 7b).
import { Platform } from "react-native";
import {
  BlendMode, FilterMode, MipmapMode, PaintStyle, Skia, StrokeCap, TileMode,
  type SkCanvas, type SkColor, type SkImage, type SkPaint, type SkRSXform, type SkRect, type SkShader
} from "@shopify/react-native-skia";
import { ATLAS, PX } from "./atlas";
import { CAMPAIGN_ATLAS, CAMPAIGN_LOW_PX, CAMPAIGN_PX } from "./atlas-campaign";
import { RAID_ATLAS, RAID_PX } from "./atlas-raid";
import { FOES_ATLAS, FOES_PX } from "./atlas-foes";
import { BANNER_ATLAS, CLOTH_AT, CRACK_AT, CROWN_SIZE, FALL_MS, GONE_AT, POLE_AT } from "./atlas-banner";
import { GONE_MS, STAND_MS, bannerAt, crownFlare, crownSpot, crownTurn } from "./banner";
import { SET_CELL, SET_IDS, SET_PITCH, SHOP_ATLAS, SHOP_PX } from "./atlas-shop";
import { ARENA_THEMES, BOSS_LOOKS, FINISH_MOVES, HERO_LOOK, PET_MOVES, SKIN_CELL, SKIN_PITCH, SKIN_PX, TRAIL_LOOKS, pullLookOf, type ArenaTheme, type Wear } from "./looks";
import { ALL_WEAPONS, ARENA_UNITS, BLITZ_HERO, LIGHT_R, PULL_BLAST, PULL_REACH, PULL_STEPS, RING_R, RING_WARN, STAR_FALL, SUN_R, BOSSES, HEROES, MONSTERS, SHRINE_LIFE, STEPS_PER_SECOND, SUB, weaponStats, type HeroId, type PowerState, type RunState, type Shot, type ShrineKind } from "./engine";

/** Each shrine's light (campaign/twists.ts SHRINES has the same colours for the words). */
const SHRINE_RGB: Record<ShrineKind, [number, number, number]> = { fury: [1, 0.35, 0.23], storm: [0.44, 0.72, 1], greed: [0.95, 0.79, 0.3], blood: [0.82, 0.19, 0.29], chance: [0.69, 0.42, 1] };
import { CHEST_MS, HIT_MS, LANDING_MS, SPENT_MS, type Fx } from "./fx";
import { HEFT, MARK_MS, facesBlow, type Heft } from "./heft";
import { guardOf, type Session } from "./session";
import { STICK_RADIUS, type StickState } from "./stick";

/** `atlas3` is the raid bosses' sheet, loaded only for a raid. `atlas2` is the campaign's own sheet (its monsters, named foes and zone props), loaded only for a campaign stage.
 * `atlas4` is the sheet of the zone whose painted named foe the run fights (atlas-foes.ts), loaded only for that run.
 * `atlas5` is the shop's wings, companions, finishers and the small things of its trails and PULLs (atlas-shop.ts), loaded only while one is worn.
 * `sets` are the sheets of the outfits worn in this fight, by their place in atlas-shop.ts SET_IDS: until one is read, the hero's own clothes stand in.
 * The last of `sets` is the War Banner pack's (atlas-banner.ts), while its crown or its PULL is worn.
 * `skin` is the small sheet of the painted set my hero wears (looks.ts SKIN_CELL), loaded only while it is worn. */
export interface Images { atlas: SkImage; atlas2?: SkImage | null; atlas3?: SkImage | null; atlas4?: SkImage | null; atlas5?: SkImage | null; sets?: readonly (SkImage | null | undefined)[]; skin?: SkImage | null; floor: SkImage; wall: SkImage }

/** Every sprite of both sheets: which sheet, its box in pixels and its pixels per engine unit. */
/** Sheet 0 to 5 as in Images, then one for each outfit of the shop. */
type Sprite = { sheet: number; w: number; h: number; px: number; /** Its box on the sheet, once Skia is ready. */ rect?: SkRect };
const SPRITES = new Map<string, Sprite>();
for (const [k, [, , w, h]] of Object.entries(ATLAS)) SPRITES.set(k, { sheet: 0, w, h, px: PX });
for (const [k, [, , w, h]] of Object.entries(CAMPAIGN_ATLAS)) if (!SPRITES.has(k)) SPRITES.set(k, { sheet: 1, w, h, px: CAMPAIGN_LOW_PX[k] ?? CAMPAIGN_PX });
// the raid sheet wins for its bosses (their own painted art replaces the stand-in)
for (const [k, [, , w, h]] of Object.entries(RAID_ATLAS)) SPRITES.set(k, { sheet: 2, w, h, px: RAID_PX });
// the named foes' painted sheets: a run fights one named foe, and only its zone's sheet is loaded (keys are per foe, so they never clash)
for (const [k, [, , w, h]] of Object.entries(FOES_ATLAS)) if (!SPRITES.has(k)) SPRITES.set(k, { sheet: 3, w, h, px: FOES_PX });
for (const [k, [, , w, h]] of Object.entries(SHOP_ATLAS)) SPRITES.set(k, { sheet: 4, w, h, px: SHOP_PX });
// a painted set's sheet holds one hero, so its names carry none: skin:<side><0-3, a the strike>
const SKIN_AT: [string, number, number][] = ["r", "l"].flatMap((side, row) => ["0", "1", "2", "3", "a"].map((f, i): [string, number, number] => [`skin:${side}${f}`, i * SKIN_PITCH, row * SKIN_PITCH]));
for (const [k] of SKIN_AT) SPRITES.set(k, { sheet: 5, w: SKIN_CELL, h: SKIN_CELL, px: SKIN_PX });
const SET_SHEET = 6;
const CELLS: [string, number, number][] = ["r", "l"].flatMap((side, row) => ["0", "1", "2", "3", "a"].map((f, i): [string, number, number] => [`${side}${f}`, i * SET_PITCH, row * SET_PITCH]));
SET_IDS.forEach((id, i) => { for (const [f] of CELLS) SPRITES.set(`shop:${id}:${f}`, { sheet: SET_SHEET + i, w: SET_CELL, h: SET_CELL, px: SHOP_PX }); });
const BANNER_SHEET = SET_SHEET + SET_IDS.length;
for (const [k, [, , w, h, px]] of Object.entries(BANNER_ATLAS)) SPRITES.set(k, { sheet: BANNER_SHEET, w, h, px });
/** Whether a sprite exists in either sheet. */
export const hasSprite = (key: string): boolean => SPRITES.has(key);
/** A sprite's natural width in engine units. */
const unitsOf = (key: string): number => { const e = SPRITES.get(key)!; return e.w / e.px; };
export interface View { width: number; height: number; top: number; bottom: number }

/** World units visible across the screen's width. */
export const VIEW_UNITS = 400;
/** A one-minute fight stands closer on a tall phone, so the crowd fills the screen: about the same field on every phone. */
export const viewUnits = (view: { width: number; height: number }, blitz: boolean): number =>
  blitz && view.height > 0 ? Math.min(385, Math.max(340, (view.width / view.height) * 760)) : VIEW_UNITS;
const AREA_PCT = (run: RunState) => 100 + 10 * (run.passives.find((p) => p.id === "grave_dust")?.level ?? 0) + (run.blitz ? BLITZ_HERO[run.hero].area : 0);

// ---- lazily made Skia objects (Skia is ready only once the module loaded, on the web after LoadSkiaWeb) ----

let made: ReturnType<typeof make> | null = null;
function make() {
  const paint = (f?: (p: SkPaint) => void) => { const p = Skia.Paint(); p.setAntiAlias(true); f?.(p); return p; };
  const rects = new Map<string, SkRect>();
  for (const [k, [x, y, w, h]] of Object.entries(ATLAS)) rects.set(k, Skia.XYWHRect(x, y, w, h));
  for (const [k, [x, y, w, h]] of Object.entries(CAMPAIGN_ATLAS)) if (!rects.has(k)) rects.set(k, Skia.XYWHRect(x, y, w, h));
  for (const [k, [x, y, w, h]] of Object.entries(RAID_ATLAS)) rects.set(k, Skia.XYWHRect(x, y, w, h));
  for (const [k, [x, y, w, h]] of Object.entries(FOES_ATLAS)) if (!rects.has(k)) rects.set(k, Skia.XYWHRect(x, y, w, h));
  for (const [k, [x, y, w, h]] of Object.entries(SHOP_ATLAS)) rects.set(k, Skia.XYWHRect(x, y, w, h));
  for (const [k, x, y] of SKIN_AT) rects.set(k, Skia.XYWHRect(x, y, SKIN_CELL, SKIN_CELL));
  for (const [f, x, y] of CELLS) { const box = Skia.XYWHRect(x, y, SET_CELL, SET_CELL); for (const id of SET_IDS) rects.set(`shop:${id}:${f}`, box); }
  for (const [k, [x, y, w, h]] of Object.entries(BANNER_ATLAS)) rects.set(k, Skia.XYWHRect(x, y, w, h));
  // each sprite knows its own box: a frame draws hundreds, and looked every one up by name three times
  for (const [k, e] of SPRITES) { const r = rects.get(k); if (r) e.rect = r; }
  return {
    rects,
    plain: paint(),
    add: paint((p) => p.setBlendMode(BlendMode.Plus)),
    fill: paint(),
    stroke: paint((p) => { p.setStyle(PaintStyle.Stroke); p.setStrokeCap(StrokeCap.Round); }),
    glowStroke: paint((p) => { p.setStyle(PaintStyle.Stroke); p.setStrokeCap(StrokeCap.Round); p.setBlendMode(BlendMode.Plus); }),
    erase: paint((p) => p.setBlendMode(BlendMode.DstOut)),
    glow: paint((p) => p.setBlendMode(BlendMode.Plus)),
    ghost: paint((p) => p.setAlphaf(0.5)),
    shader: paint(),
    sampling: { filter: FilterMode.Linear, mipmap: MipmapMode.None } as const,
    shaders: new Map<string, SkShader>()
  };
}
/**
 * Colours are reused from frame to frame, like the sprite transforms below: a big fight made six hundred small arrays a frame for
 * them, and collecting that garbage showed as short stops. Skia copies a colour as it is given, so one is only good for the frame
 * it was made in: never keep one.
 */
const COLORS: Float32Array[] = [];
let colorAt = 0;
const c4 = (r: number, g: number, b: number, a: number): SkColor => {
  let c = COLORS[colorAt];
  if (!c) { c = new Float32Array(4); COLORS[colorAt] = c; }
  colorAt++;
  c[0] = r; c[1] = g; c[2] = b; c[3] = a;
  return c;
};
const HEX = new Map<string, SkColor>();
const col = (hex: string, a = 1): SkColor => {
  let v = HEX.get(hex);
  if (!v) { v = Skia.Color(hex); HEX.set(hex, v); }
  return c4(v[0]!, v[1]!, v[2]!, a);
};

/**
 * Sprite transforms are reused from frame to frame: a fresh Skia.RSXform per sprite made hundreds of native objects a frame
 * (tens of thousands a second) and the garbage collector's pauses showed as stutter. drawAtlas copies the values into the
 * recorded picture, so a transform can be set again on the next frame.
 */
const XFORMS: SkRSXform[] = [];
let xformAt = 0;
const xform = (scos: number, ssin: number, tx: number, ty: number): SkRSXform => {
  let x = XFORMS[xformAt];
  if (!x) { x = Skia.RSXform(scos, ssin, tx, ty); XFORMS[xformAt] = x; } else x.set(scos, ssin, tx, ty);
  xformAt++;
  return x;
};

/**
 * Radial glows drawn from a cached gradient of radius 1, moved and scaled into place: making a new gradient shader for every
 * light, every frame, was the other big source of throwaway native objects. Colours are rounded to 1/64 so pulsing alphas
 * reuse a handful of shaders.
 */
const RADIALS = new Map<string, SkShader>();
/** A colour's part in 64ths. */
const q64 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 64 : Math.round(v * 64));
function radial(canvas: SkCanvas, paint: SkPaint, x: number, y: number, r: number, colors: SkColor[], pos: number[] | null): void {
  if (!(r > 0)) return;
  let key = pos ? `${pos[1]}` : "-";
  for (let i = 0; i < colors.length; i++) { const c = colors[i]!; key += `|${((q64(c[0]!) * 128 + q64(c[1]!)) * 128 + q64(c[2]!)) * 128 + q64(c[3]!)}`; }
  let sh = RADIALS.get(key);
  if (!sh) {
    if (RADIALS.size > 600) RADIALS.clear();
    sh = Skia.Shader.MakeRadialGradient(Skia.Point(0, 0), 1, colors.map((c) => Float32Array.of(q64(c[0]!) / 64, q64(c[1]!) / 64, q64(c[2]!) / 64, q64(c[3]!) / 64)), pos, TileMode.Clamp);
    RADIALS.set(key, sh);
  }
  paint.setShader(sh);
  canvas.save();
  canvas.translate(x, y);
  canvas.scale(r, r);
  canvas.drawCircle(0, 0, 1, paint);
  canvas.restore();
}

/**
 * The darkness: night colour at `amount`, multiplied down by every light's soft hole (fully open at the centre, 75% open at
 * 0.4 of its radius, closed at the edge). It used to be a saveLayer (a full-screen offscreen buffer) with one erasing gradient
 * per light, drawn twice a frame: the heaviest thing a frame asked of a phone's GPU. The lights come packed at the front: the loop
 * stops at the first empty one (most fights have three to six on screen, and every pixel used to look at all sixteen).
 */
const MAX_LIGHTS = 16;
const DARK_SKSL = `
uniform float4 night;
uniform float3 lights[${MAX_LIGHTS}];
half4 main(float2 p) {
  float a = night.a;
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    float3 l = lights[i];
    if (l.z <= 0.0) break;
    {
      float d = distance(p, l.xy) / l.z;
      if (d < 1.0) {
        float e = d < 0.4 ? mix(1.0, 0.75, d / 0.4) : mix(0.75, 0.0, (d - 0.4) / 0.6);
        a *= 1.0 - e;
      }
    }
  }
  return half4(half3(night.rgb * a), half(a));
}`;
let darkEffect: ReturnType<typeof Skia.RuntimeEffect.Make> | undefined;
const darkUniforms = new Float32Array(4 + MAX_LIGHTS * 3);
const darkPlain: number[] = new Array<number>(4 + MAX_LIGHTS * 3).fill(0);
function darkShader(night: readonly number[], amount: number, lights: [number, number, number][]): SkShader {
  if (darkEffect === undefined) darkEffect = Skia.RuntimeEffect.Make(DARK_SKSL);
  darkUniforms[0] = night[0]!; darkUniforms[1] = night[1]!; darkUniforms[2] = night[2]!; darkUniforms[3] = amount;
  for (let i = 0; i < MAX_LIGHTS; i++) {
    const l = lights[i];
    darkUniforms[4 + i * 3] = l ? l[0] : 0; darkUniforms[5 + i * 3] = l ? l[1] : 0; darkUniforms[6 + i * 3] = l ? l[2] : 0;
  }
  // Native Skia reads uniforms as a plain JS array (a Float32Array throws "not an array" inside the canvas and the whole fight
  // goes grey); the web build wants the Float32Array.
  if (Platform.OS !== "web") { for (let i = 0; i < darkUniforms.length; i++) darkPlain[i] = darkUniforms[i]!; return darkEffect!.makeShader(darkPlain); }
  return darkEffect!.makeShader(darkUniforms as unknown as number[]);
}
/** The lights that touch the screen, the hero's first, at most MAX_LIGHTS. */
function pickLights(all: [number, number, number][], onScreen: (x: number, y: number, pad?: number) => boolean): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const l of all) if (out.length < MAX_LIGHTS && onScreen(l[0], l[1], l[2])) out.push(l);
  return out;
}

/** A glowing stroke from three additive passes, wide and faint to thin and bright (a blur mask filter cost far more). */
function softStroke(paint: SkPaint, r: number, g: number, b: number, a: number, width: number, draw: (p: SkPaint) => void): void {
  for (const [wm, am] of SOFT) { paint.setColor(c4(r, g, b, a * am)); paint.setStrokeWidth(width * wm); draw(paint); }
}
const SOFT: [number, number][] = [[2.6, 0.18], [1.6, 0.35], [0.8, 0.8]];

/** A shader made once (the walls' fixed shadow gradients). */
const once = (k: { shaders: Map<string, SkShader> }, key: string, makeIt: () => SkShader): SkShader => {
  let sh = k.shaders.get(key);
  if (!sh) { sh = makeIt(); k.shaders.set(key, sh); }
  return sh;
};

/** A sprite batch: one drawAtlas call per run of sprites from the same sheet (so the drawing order is kept). */
type Segment = { sheet: number; srcs: SkRect[]; dsts: SkRSXform[]; colors: SkColor[] };
class Batch {
  private segs: Segment[] = [];
  private n = 0;
  /** Empty again, keeping its arrays (a frame makes about ten batches; new ones each frame were garbage). */
  reset(): this { this.n = 0; return this; }
  /** Draw a sprite centred at (x, y) world units, `scale` times its sheet size (PX px per unit), rotated `a`. */
  put(key: string | Sprite, x: number, y: number, scale = 1, a = 0, color?: SkColor, anchorY = 0.5): boolean {
    const e = typeof key === "string" ? SPRITES.get(key) : key;
    if (!e?.rect) return false;
    const s = scale / e.px, w = e.w, h = e.h;
    const sc = a === 0 ? s : s * Math.cos(a), ss = a === 0 ? 0 : s * Math.sin(a);
    let seg = this.n ? this.segs[this.n - 1] : undefined;
    if (!seg || seg.sheet !== e.sheet) {
      seg = this.segs[this.n];
      if (seg) { seg.sheet = e.sheet; seg.srcs.length = 0; seg.dsts.length = 0; seg.colors.length = 0; }
      else { seg = { sheet: e.sheet, srcs: [], dsts: [], colors: [] }; this.segs.push(seg); }
      this.n++;
    }
    seg.srcs.push(e.rect);
    seg.dsts.push(xform(sc, ss, x - (sc * w * 0.5 - ss * h * anchorY), y - (ss * w * 0.5 + sc * h * anchorY)));
    if (color) seg.colors.push(color);
    return true;
  }
  /** Fit a sprite to `units` wide. */
  fit(key: string | Sprite, x: number, y: number, units: number, a = 0, color?: SkColor, anchorY = 0.5): boolean {
    const e = typeof key === "string" ? SPRITES.get(key) : key;
    if (!e) return false;
    return this.put(e, x, y, (units * e.px) / e.w, a, color, anchorY);
  }
  draw(canvas: SkCanvas, images: Images, paint: SkPaint, sampling: { filter: FilterMode; mipmap: MipmapMode }, mode?: BlendMode): void {
    for (let i = 0; i < this.n; i++) {
      const seg = this.segs[i]!;
      const image = seg.sheet >= SET_SHEET ? images.sets?.[seg.sheet - SET_SHEET] : seg.sheet === 5 ? images.skin : seg.sheet === 4 ? images.atlas5 : seg.sheet === 3 ? images.atlas4 : seg.sheet === 2 ? images.atlas3 : seg.sheet ? images.atlas2 : images.atlas;
      if (!image || !seg.srcs.length) continue;
      if (seg.colors.length === seg.srcs.length) canvas.drawAtlas(image, seg.srcs, seg.dsts, paint, mode ?? BlendMode.Modulate, seg.colors, sampling);
      else canvas.drawAtlas(image, seg.srcs, seg.dsts, paint, undefined, undefined, sampling);
    }
  }
}

const BATCHES: Batch[] = [];
let batchAt = 0;
const batch = (): Batch => { let b = BATCHES[batchAt]; if (!b) { b = new Batch(); BATCHES[batchAt] = b; } batchAt++; return b.reset(); };

/** One picture of a monster or a boss: its sprite, its natural width (units), and whether the sheet has exactly this one. */
interface Pose { sprite: Sprite | undefined; units: number | undefined; own: boolean }
/** The frames a monster or a boss can have: two walking steps, struck, attacking, winding up, fallen. */
type PoseId = 0 | 1 | "h" | "a" | "w" | "d";
const POSE_AT: Record<PoseId, number> = { 0: 0, 1: 2, h: 4, a: 6, w: 8, d: 10 };
const MONSTER_POSES = new Map<string, Pose[]>(), BOSS_POSES = new Map<string, Pose[]>();
/** A monster's or boss's picture for a side and frame, worked out once each (a crowd asked for hundreds of names a frame). */
function poseOf(isBoss: boolean, id: string, side: "l" | "r", fr: PoseId): Pose {
  const all = isBoss ? BOSS_POSES : MONSTER_POSES;
  let list = all.get(id);
  if (!list) { list = []; all.set(id, list); }
  const at = POSE_AT[fr] + (side === "r" ? 1 : 0);
  let pose = list[at];
  if (!pose) {
    const own = SPRITES.get(`${isBoss ? "boss" : "m"}:${id}:${side}${fr}`);
    const look = isBoss && !own ? BOSS_LOOKS[id] : undefined, sprite = look ? SPRITES.get(`m:${look.sprite}:${side}${fr}`) : own;
    pose = { sprite, units: sprite ? (sprite.w / sprite.px) * (look ? look.scale : 1) : undefined, own: !!own };
    list[at] = pose;
  }
  return pose;
}

/** The War Banner's two waves: seconds late, how far, how wide, their colour and how long they run. */
const BANNER_LIGHT = [0.68, 0.42, 1] as const;
const BANNER_WAVES = [[0, 1, 12, 1, 0.8, 0.39, 0.42], [0.07, 0.86, 8, 0.67, 0.35, 1, 0.5]] as const;

/** The weapon glow by item quality (2 green, 3 blue, 4 purple). */
const WEAPON_GLOW: Record<number, [number, number, number]> = { 2: [0.2, 1, 0.1], 3: [0.1, 0.5, 1], 4: [0.7, 0.3, 1] };

/** Everyone's shots: mine, then each partner's (one list, filled again each frame). */
const SHOTS: Shot[] = [];
function shotsOf(session: Session): readonly Shot[] {
  if (!session.partners.length) return session.run.shots;
  SHOTS.length = 0;
  for (const s of session.run.shots) SHOTS.push(s);
  for (const p of session.partners) for (const s of p.shots) SHOTS.push(s);
  return SHOTS;
}

/** Each spell's trail colour (additive, so these are light colours). */
const TRAIL: Record<string, [number, number, number]> = {
  ember_bolt: [1, 0.55, 0.2], knives: [0.85, 0.9, 1], bone_spear: [1, 0.95, 0.8], chain_spark: [0.5, 0.75, 1], frost_orbit: [0.55, 0.9, 1], cleave: [0.8, 0.9, 1], lantern: [1, 0.85, 0.4], caltrops: [0.8, 0.8, 0.8],
  rime_glaive: [0.6, 0.88, 1], hunting_spirits: [0.45, 1, 0.75]
};

/** An arrow beside the hero pointing along `ang`, in the goal's colour: the painted arrowhead, or a plain triangle without it. */
function drawArrow(canvas: SkCanvas, k: NonNullable<typeof made>, images: Images, x: number, y: number, ang: number, scale: number, color: SkColor): void {
  const head = batch();
  if (head.fit("fx:arrow", x, y, 32 * scale, ang, color)) { head.draw(canvas, images, k.plain, k.sampling, BlendMode.Modulate); return; }
  const tip = (d: number, a: number): [number, number] => [x + Math.cos(ang + a) * d * scale, y + Math.sin(ang + a) * d * scale];
  const [x1, y1] = tip(16, 0), [x2, y2] = tip(11, 2.5), [x3, y3] = tip(11, -2.5);
  k.fill.setColor(color);
  const pb = Skia.PathBuilder.Make(); pb.moveTo(x1, y1); pb.lineTo(x2, y2); pb.lineTo(x3, y3); pb.close();
  canvas.drawPath(pb.detach(), k.fill);
}

/** A storm totem: its shadow, the painted post (fading as it crumbles) and the glow of its orb, which flares when it strikes. */
function drawTotem(canvas: SkCanvas, k: NonNullable<typeof made>, images: Images, s: Shot, t: number): void {
  const x = s.x / SUB, y = s.y / SUB, left = 1 - s.age / s.life, fade = Math.min(1, left * 4);
  const zapped = s.a && s.a.zap >= s.a.every - 4 ? 1 : 0; // just struck: the orb flares
  k.fill.setColor(c4(0, 0, 0, 0.35 * fade)); canvas.drawOval(Skia.XYWHRect(x - 13, y - 4, 26, 9), k.fill);
  const post = batch(), painted = post.fit("shot:storm_totem", x, y, 52, 0, c4(1, 1, 1, fade), 0.96);
  if (painted) post.draw(canvas, images, k.plain, k.sampling);
  else {
    k.fill.setColor(c4(0.36, 0.23, 0.13, fade)); canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(x - 6, y - 30, 12, 31), 3, 3), k.fill);
    k.stroke.setColor(c4(0.09, 0.06, 0.05, fade)); k.stroke.setStrokeWidth(2); canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(x - 6, y - 30, 12, 31), 3, 3), k.stroke);
    k.stroke.setColor(c4(0.5, 0.78, 1, 0.8 * fade)); k.stroke.setStrokeWidth(1.6);
    canvas.drawLine(x - 6, y - 20, x + 6, y - 20, k.stroke); canvas.drawLine(x - 6, y - 10, x + 6, y - 10, k.stroke);
  }
  const pulse = 0.75 + 0.25 * Math.sin(t * 11 + s.x), glow = (0.35 + 0.45 * zapped) * fade * pulse;
  const orb = y - (painted ? 44 : 36);
  radial(canvas, k.glow, x, orb, 16 + 10 * zapped, [c4(0.85, 0.95, 1, glow), c4(0.3, 0.55, 1, glow * 0.6), c4(0.2, 0.4, 1, 0)], [0, 0.45, 1]);
  k.glow.setShader(null);
  if (!painted) { k.fill.setColor(c4(0.85, 0.95, 1, fade)); canvas.drawCircle(x, orb, 4.5, k.fill); }
}

/** One hero whose class power is on screen: mine, or a partner's. */
interface Powered { hero: HeroId; pow: PowerState; x: number; y: number; feats: RunState["feats"]; face: number; me: boolean; maxHp: number }
const POWERED: Powered[] = [];
/** Whether they hold their class's signature. */
const holds = (h: Powered, id: string): boolean => { if (h.feats) for (const f of h.feats) if (f.id === id) return true; return false; };

/** A circle of light on the floor: a warm disc, its rim and slow rays (Circle of Light, and the sunrise a paladin's PULL leaves). */
function drawLight(canvas: SkCanvas, k: NonNullable<typeof made>, x: number, y: number, r: number, a: number, t: number, hot: boolean, lowEnd: boolean): void {
  const g = hot ? 0.62 : 0.84, b = hot ? 0.2 : 0.42;
  radial(canvas, k.glow, x, y, r, [c4(1, g + 0.08, b + 0.2, 0.34 * a), c4(1, g, b, 0.22 * a), c4(1, g, b, 0.05 * a)], [0, 0.75, 1]);
  k.glow.setShader(null);
  softStroke(k.glowStroke, 1, g, b, 0.75 * a, 6, (p) => canvas.drawCircle(x, y, r, p));
  if (lowEnd) return;
  k.stroke.setColor(c4(1, 0.95, 0.75, 0.4 * a)); k.stroke.setStrokeWidth(2);
  for (let i = 0; i < 12; i++) { const d = i * 0.5236 + t * (hot ? 0.9 : 0.35), from = r * 0.62, to = r * (i % 2 ? 0.82 : 0.94); canvas.drawLine(x + Math.cos(d) * from, y + Math.sin(d) * from, x + Math.cos(d) * to, y + Math.sin(d) * to, k.stroke); }
}

/** What the class powers lay on the floor: lights, traps, the marks of falling stars, and the glow of a warlock's toll. */
function drawPowersOnFloor(canvas: SkCanvas, k: NonNullable<typeof made>, images: Images, run: RunState, t: number, lowEnd: boolean): void {
  const traps = batch();
  for (const h of POWERED) {
    const p = h.pow, tick = run.tick;
    if (tick < p.groundEnd) drawLight(canvas, k, p.gx / SUB, p.gy / SUB, LIGHT_R, Math.min(1, (p.groundEnd - tick) / 15) * (h.me ? 1 : 0.6), t, false, lowEnd);
    if (tick < p.sunEnd) drawLight(canvas, k, p.sx / SUB, p.sy / SUB, SUN_R, Math.min(1, (p.sunEnd - tick) / 20) * (h.me ? 1 : 0.6), t, true, lowEnd);
    for (const q of p.traps) {
      const x = q.x / SUB, y = q.y / SUB;
      radial(canvas, k.glow, x, y, 30, [c4(0.6, 1, 0.35, 0.4 + 0.12 * Math.sin(t * 7 + x)), c4(0.4, 0.9, 0.2, 0)], null);
      traps.fit("shot:caltrops", x, y, 46, 0);
    }
    for (const s of p.stars) {
      if (h.hero !== "mage") continue;
      const x = s.x / SUB, y = s.y / SUB, done = 1 - Math.max(0, s.at - tick) / STAR_FALL;
      k.stroke.setColor(c4(1, 0.5, 0.15, 0.35 + 0.5 * done)); k.stroke.setStrokeWidth(3);
      canvas.drawCircle(x, y, s.r * (1.25 - 0.45 * done), k.stroke);
    }
    if (p.toll && h.me) radial(canvas, k.glow, h.x, h.y + 6, 34 + p.toll, [c4(0.62, 0.3, 1, 0.2 + p.toll / 80), c4(0.4, 0.15, 0.9, 0)], null);
    k.glow.setShader(null);
  }
  traps.draw(canvas, images, k.plain, k.sampling);
}

/** What holds or rots a monster: stars round a stunned head, roots at the feet, a warlock's green rot and the threads it creeps along. */
function drawBindings(canvas: SkCanvas, k: NonNullable<typeof made>, images: Images, run: RunState, fx: Fx, onScreen: (x: number, y: number, pad?: number) => boolean, t: number, lowEnd: boolean): void {
  const marks = batch(), rot = batch();
  let cursed = 0, lastX = 0, lastY = 0;
  const most = lowEnd ? 20 : 60;
  for (const m of run.monsters) {
    const held = m.bind !== undefined && m.frozen !== undefined && m.frozen > run.tick, rots = m.curse !== undefined && m.curse > run.tick;
    if (!held && !rots) continue;
    const at = fx.shown.get(m.id), x = at?.x ?? m.x / SUB, y = at?.y ?? m.y / SUB, r = m.r / SUB;
    if (!onScreen(x, y, r)) continue;
    if (held && m.bind === 1) for (let i = 0; i < 3; i++) { const a = t * 5 + i * 2.094; marks.fit("fx:star", x + Math.cos(a) * r * 1.1, y - r * 2.1 + Math.sin(a) * r * 0.35, 16 + r * 0.3, a, c4(1, 0.86, 0.3, 1)); }
    else if (held) {
      k.stroke.setColor(c4(0.3, 0.2, 0.08, 0.95)); k.stroke.setStrokeWidth(4);
      for (let i = 0; i < 3; i++) { const a = i * 2.094 + m.id, w = r * 1.25; canvas.drawLine(x + Math.cos(a) * w, y + r * 0.7 + Math.sin(a) * w * 0.4, x + Math.cos(a + 0.7) * r * 0.35, y - r * 0.5, k.stroke); }
      k.stroke.setColor(c4(0.45, 0.85, 0.3, 0.95)); k.stroke.setStrokeWidth(1.8);
      for (let i = 0; i < 3; i++) { const a = i * 2.094 + m.id, w = r * 1.25; canvas.drawLine(x + Math.cos(a) * w, y + r * 0.7 + Math.sin(a) * w * 0.4, x + Math.cos(a + 0.7) * r * 0.35, y - r * 0.5, k.stroke); }
    }
    if (rots && cursed < most) {
      rot.fit("fx:dot", x, y - r * 0.4, r * 3, 0, c4(0.35, 1, 0.3, 0.42 + 0.16 * Math.sin(t * 9 + m.id)));
      // a thread from one to the next, when they stand close enough for it to creep
      if (cursed && !lowEnd && Math.abs(x - lastX) + Math.abs(y - lastY) < 110) { k.stroke.setColor(c4(0.5, 1, 0.35, 0.5)); k.stroke.setStrokeWidth(2); canvas.drawLine(lastX, lastY, x, y - r * 0.4, k.stroke); }
      cursed++; lastX = x; lastY = y - r * 0.4;
    }
  }
  rot.draw(canvas, images, k.add, k.sampling, BlendMode.Modulate);
  marks.draw(canvas, images, k.plain, k.sampling, BlendMode.Modulate);
}

/** What flies or shines over the fighters: falling stars, a priest's shield of light, a rogue's smoke, the bolt from the sky. */
function drawPowersAbove(canvas: SkCanvas, k: NonNullable<typeof made>, images: Images, run: RunState, fx: Fx, t: number, alpha: number): void {
  const glow = batch(), veil = batch();
  for (const h of POWERED) {
    const p = h.pow;
    if (h.hero === "mage") for (const s of p.stars) {
      const left = Math.max(0, s.at - run.tick - alpha) / STAR_FALL, x = s.x / SUB + 150 * left, y = s.y / SUB - 330 * left;
      for (let i = 5; i >= 1; i--) glow.fit("fx:dot", x + 11 * i, y - 24 * i, 58 - i * 8, 0, c4(1, 0.45, 0.12, 0.6 - i * 0.09));
      glow.fit("fx:dot", x, y, 74, 0, c4(1, 0.62, 0.22, 1)); glow.fit("fx:star", x, y, 60, t * 9, c4(1, 0.95, 0.75, 1));
    }
    if (p.shield > 0) {
      const full = Math.min(1, p.shield / Math.max(1, h.maxHp * 0.2)), beat = Math.sin(t * 4);
      radial(canvas, k.glow, h.x, h.y - 12, 40 + beat, [c4(1, 0.9, 0.5, 0), c4(1, 0.88, 0.45, 0.12 * full), c4(1, 0.95, 0.7, 0.5 * full)], [0, 0.6, 1]);
      k.glow.setShader(null);
      softStroke(k.glowStroke, 1, 0.88, 0.45, (h.me ? 0.35 : 0.2) + 0.55 * full, 5, (q) => canvas.drawCircle(h.x, h.y - 12, 39 + beat, q));
    }
    if (run.tick < p.smoke) for (let i = 0; i < 7; i++) { const a = t * 1.7 + i * 0.9, d = 12 + 9 * Math.sin(t * 3 + i * 2); veil.fit("fx:puff", h.x + Math.cos(a) * d, h.y - 12 + Math.sin(a) * d * 0.8, 40 + 8 * Math.sin(t * 4 + i), a, c4(0.42, 0.38, 0.52, 0.42)); }
  }
  veil.draw(canvas, images, k.plain, k.sampling, BlendMode.Modulate);
  for (const e of run.effects) {
    const x = e.x / SUB, y = e.y / SUB, r = e.r / SUB;
    if (e.k === "star" || e.k === "shatter") {
      const life = e.ttl / (e.k === "star" ? 12 : 10), trap = e.k === "star" && e.d === 1, light = e.k === "shatter", rr = r * (1.05 - 0.6 * life * life);
      k.fill.setColor(light ? c4(1, 0.92, 0.6, 0.3 * life) : trap ? c4(0.6, 1, 0.35, 0.22 * life) : c4(1, 0.45, 0.12, 0.34 * life));
      canvas.drawCircle(x, y, rr, k.fill);
      softStroke(k.glowStroke, trap ? 0.65 : 1, trap ? 1 : light ? 0.9 : 0.55, trap ? 0.35 : light ? 0.55 : 0.15, life, trap ? 6 : 12, (q) => canvas.drawCircle(x, y, rr, q));
    } else if (e.k === "bolt") {
      const life = Math.min(1, e.ttl / 9), path = Skia.PathBuilder.Make();
      path.moveTo(x + 40, y - 460);
      for (let i = 1; i <= 7; i++) path.lineTo(x + 40 * (1 - i / 8) + (Math.random() - 0.5) * 46, y - 460 * (1 - i / 8));
      path.lineTo(x, y);
      const built = path.detach();
      softStroke(k.glowStroke, 0.45, 0.7, 1, life, 26, (q) => canvas.drawPath(built, q));
      k.stroke.setColor(c4(1, 1, 1, life)); k.stroke.setStrokeWidth(6); canvas.drawPath(built, k.stroke);
      glow.fit("fx:dot", x, y, 190 * life + 40, 0, c4(0.55, 0.78, 1, 0.8 * life));
    } else if (e.k === "ending") {
      // the ground answers a warrior's slam and a druid's call: cracks, or roots, running out from the hero
      const root = HEROES[e.d]?.id === "druid", ice = HEROES[e.d]?.id === "mage", life = e.ttl / 20, far = r * Math.min(1, 1.25 - life);
      if (ice) { if (!glow.fit("fx:frost", x, y, (far * 2) / 0.96, 0, c4(0.7, 0.92, 1, fx.pullColor ? life * 0.55 : life))) softStroke(k.glowStroke, 0.6, 0.9, 1, life, 8, (q) => canvas.drawCircle(x, y, far, q)); }
      else if (root || (HEROES[e.d]?.id === "warrior" && !fx.planted)) { // the War Banner cracks the ground itself
        const path = Skia.PathBuilder.Make(); // one path for all of them
        for (let i = 0; i < 11; i++) {
          const a = i * 0.571 + 0.2 * Math.sin(i * 5);
          path.moveTo(x, y);
          for (let j = 1; j <= 4; j++) { const d = (far * j) / 4, b = a + (root ? 0.3 : 0.16) * Math.sin(i * 3 + j * 2.4); path.lineTo(x + Math.cos(b) * d, y + Math.sin(b) * d); }
        }
        const built = path.detach();
        k.stroke.setColor(root ? c4(0.22, 0.14, 0.05, 0.9 * life) : c4(0.06, 0.02, 0, 0.9 * life)); k.stroke.setStrokeWidth(9); canvas.drawPath(built, k.stroke);
        k.stroke.setColor(root ? c4(0.45, 0.9, 0.3, life) : c4(1, 0.66, 0.2, life)); k.stroke.setStrokeWidth(3); canvas.drawPath(built, k.stroke);
      }
    }
  }
  glow.draw(canvas, images, k.add, k.sampling, BlendMode.Modulate);
}

/** A damage number's figures, as sprites (the last few hundred numbers are remembered). */
const DIGITS = new Map<number, Sprite[]>();
function digitsOf(value: number): Sprite[] {
  let out = DIGITS.get(value);
  if (!out) {
    if (DIGITS.size > 400) DIGITS.clear();
    out = [...String(value)].flatMap((d) => SPRITES.get(`digit:${d}`) ?? []);
    DIGITS.set(value, out);
  }
  return out;
}

const themeOf = (arena: string): ArenaTheme => ARENA_THEMES[arena] ?? ARENA_THEMES.crypt!;

/** The arena's decoration, placed once per run (drawing only, any random is fine). */
export interface Decor { decals: { key: string; x: number; y: number; s: number; a: number }[] }
export function decorFor(run: RunState): Decor {
  let s = run.seed ^ 0x9e3779b9;
  const r = () => { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) | 0; return ((s >>> 0) % 100000) / 100000; };
  const kinds = themeOf(run.arena).decals;
  const decals: Decor["decals"] = [];
  for (let i = 0; i < 90; i++) {
    const x = 40 + r() * (ARENA_UNITS - 80), y = 40 + r() * (ARENA_UNITS - 80);
    const cx = Math.floor((x * SUB) / 1024), cy = Math.floor((y * SUB) / 1024);
    if (run.blocked[cy * 25 + cx]) continue;
    decals.push({ key: `decal:${kinds[Math.floor(r() * kinds.length)]!}`, x, y, s: 0.7 + r() * 0.7, a: (r() - 0.5) * 1.2 });
  }
  return { decals };
}

/** The shop's companion trots after its hero (drawing only: it blocks nothing and nothing sees it). */
function companion(fx: Fx, whose: string, id: string, x: number, y: number, face: number, t: number, now: number): void {
  const back = Math.cos((face / 64) * Math.PI * 2) < -0.05 ? 1 : -1, tx = x + back * 34, ty = y + 12;
  let pet = fx.pets.get(whose);
  if (!pet || Math.hypot(tx - pet.x, ty - pet.y) > 260) { pet = { x: tx, y: ty, side: back > 0 ? "l" : "r", at: now }; fx.pets.set(whose, pet); }
  const gap = Math.hypot(tx - pet.x, ty - pet.y), pull = 1 - Math.exp(-Math.min(0.05, Math.max(0, (now - pet.at) / 1000)) * 6);
  if (gap > 14) { if (Math.abs(tx - pet.x) > 6) pet.side = tx < pet.x ? "l" : "r"; pet.x += (tx - pet.x) * pull; pet.y += (ty - pet.y) * pull; }
  pet.at = now;
  const runs = gap > 18, move = PET_MOVES[id], leap = move?.leaps ?? 0;
  let up = 0, pose = runs ? 1 : 0, turn = runs ? Math.sin(t * 11) * 0.05 : 0;
  if (move?.high) {
    // a flyer rises and settles instead of jumping between the ground and the air
    pet.up = (pet.up ?? 0) + ((runs || !move.perches ? move.high : 0) - (pet.up ?? 0)) * pull;
    up = pet.up + (pet.up > 3 ? Math.sin(t * (runs ? 9 : 3.4)) * 2 : 0);
    pose = move.flaps ? frameOf(t, runs ? 13 : 7, 2) : pet.up > 3 ? 1 : 0;
    turn = move.flaps ? 0 : turn * 1.6;
  } else if (runs) { up = Math.abs(Math.sin(t * (leap ? 7 : 11))) * (leap || 3); if (leap) { pose = up > leap * 0.3 ? 1 : 0; turn = 0; } }
  const s = SPRITES.get(`shop:${id}:${pet.side}${pose}`);
  if (!s) return;
  const wide = s.w / s.px, tall = s.h / s.px;
  stand(SPRITES.get("fx:shadow"), pet.y - 0.01, pet.x, pet.y + 8, 24 - Math.min(8, up * 0.5));
  stand(s, pet.y, pet.x, pet.y + 8 - tall / 2 - up, wide, turn);
}
/** The frame of the shop's wings: folding a little with each step, a slow beat at rest. */
const wingFrame = (moving: boolean, t: number): number => (moving ? [0, 1, 2, 1][frameOf(t, 7, 4)]! : Math.sin(t * 2) > 0.3 ? 1 : 0);
/** The outfits' sheets of the frame being drawn. */
const NO_SETS: NonNullable<Images["sets"]> = [];
let worn = NO_SETS;
/** The outfit a hero wears, once its sheet is here (null: none, or this version has no picture of it). */
const outfit = (wear: Wear | null | undefined): string | null => (wear?.set && worn[SET_IDS.indexOf(wear.set)] ? wear.set : null);

/** What a walking hero leaves behind (the shop's trails): a few dozen small things a hero, used again and again. */
const TRAIL_MS = 1500, TRAIL_MOST = 30;
function leaveTrail(fx: Fx, whose: string, id: string, x: number, y: number, now: number, lights: Batch, out: Batch): void {
  const look = TRAIL_LOOKS[id];
  if (!look) return;
  let at = fx.trails.get(whose);
  if (!at) { at = { x, y, n: 0, drops: [] }; fx.trails.set(whose, at); }
  const dx = x - at.x, dy = y - at.y, gone = Math.hypot(dx, dy), gap = (look.steps ? 23 : 14) * (fx.lowEnd ? 2 : 1);
  if (gone > 260) { at.x = x; at.y = y; }
  else if (gone >= gap) {
    const i = at.n % TRAIL_MOST, side = at.n % 2 ? 1 : -1, off = look.steps ? side * 9 : (Math.random() - 0.5) * 18;
    const d = at.drops[i] ??= { x: 0, y: 0, at: 0, bit: "", turn: 0, size: 0 };
    d.x = x - (dy / gone) * off; d.y = y + 11 + (dx / gone) * off * (look.steps ? 0.7 : 1); d.at = now;
    d.bit = `shop:bit:${look.bits[Math.floor(Math.random() * look.bits.length)]!}`;
    d.turn = look.steps ? Math.atan2(dy, dx) + Math.PI / 2 : look.turns ? Math.random() * 6.28 : (Math.random() - 0.5) * 0.7;
    d.size = look.steps ? 22 : 21 + Math.random() * 9;
    at.x = x; at.y = y; at.n++;
  }
  for (const d of at.drops) {
    const p = (now - d.at) / TRAIL_MS;
    if (p >= 1) continue;
    const [r, g, b] = look.light, a = p < 0.12 ? p / 0.12 : Math.min(1, (1 - p) * 2.4);
    lights.fit("fx:dot", d.x, d.y, d.size * 3.1 * (1 - 0.35 * p), 0, c4(r, g, b, 0.6 * a));
    out.fit(d.bit, d.x, look.steps ? d.y : d.y - 5 * p, d.size * (look.steps ? 1 : 1 - 0.3 * p), d.turn, c4(1, 1, 1, a));
  }
}

/** What stands on the ground this frame, back to front: reused from frame to frame like the colours. */
interface Item { y: number; sprite: Sprite | undefined; x: number; dy: number; units: number; a: number; hero: boolean; flash: boolean; tint: SkColor | undefined; rim: 0 | 1 | 2 }
const ITEMS: Item[] = [], SPARE: Item[] = [];
let itemAt = 0;
function stand(sprite: Sprite | undefined, y: number, x: number, dy: number, units: number, a = 0, hero = false, flash = false, tint?: SkColor, rim: 0 | 1 | 2 = 0): void {
  let it = SPARE[itemAt];
  if (it) { it.y = y; it.sprite = sprite; it.x = x; it.dy = dy; it.units = units; it.a = a; it.hero = hero; it.flash = flash; it.tint = tint; it.rim = rim; }
  else { it = { y, sprite, x, dy, units, a, hero, flash, tint, rim }; SPARE[itemAt] = it; }
  itemAt++;
  ITEMS.push(it);
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const frameOf = (t: number, fps: number, n: number, offset = 0) => Math.floor(t * fps + offset) % n;

export interface FrameInput {
  images: Images; session: Session; fx: Fx; decor: Decor; view: View; stick: StickState; now: number; lowEnd: boolean;
}

export function drawFrame(canvas: SkCanvas, input: FrameInput): void {
  const k = (made ??= make());
  xformAt = 0;
  batchAt = 0;
  colorAt = 0;
  const { images, session, fx, decor, view, stick, now, lowEnd } = input;
  const run = session.run, alpha = session.alpha, t = now / 1000;
  worn = images.sets ?? NO_SETS;
  const heroWear = HERO_LOOK.wear?.(run.hero), pullArt = run.blitz ? pullLookOf(run.hero) : null;
  const zoom = view.width / viewUnits(view, !!run.blitz);
  // the War Banner: how long ago the PULL was pressed and the banner hit (ms; not yet: negative)
  const warPull = !!run.blitz && !pullArt && HERO_LOOK.pull === "banner", falling = warPull && run.blitz?.pullAt ? ((run.blitz.pullAt - run.tick - alpha) / STEPS_PER_SECOND) * 1000 : null;
  const bannerHit = falling !== null ? -falling : fx.banner ? now - fx.banner.at : Infinity;
  const pullPress = run.blitz?.pullAt ? (PULL_STEPS / STEPS_PER_SECOND) * 1000 - ((run.blitz.pullAt - run.tick - alpha) / STEPS_PER_SECOND) * 1000 : now - fx.boomAt + (PULL_STEPS / STEPS_PER_SECOND) * 1000;
  const flareHit = pullPress - (PULL_STEPS / STEPS_PER_SECOND) * 1000, flare = pullPress < 5000 ? crownFlare(pullPress, flareHit) : 0, turned = crownTurn(now, pullPress < 5000 ? pullPress : 0, pullPress < 5000 ? flareHit : 0);
  const halfW = view.width / 2 / zoom, halfH = view.height / 2 / zoom;
  // camera, clamped so a little wall shows at the edges
  const camX = fx.kickX + Math.min(Math.max(fx.camX, halfW - 70), ARENA_UNITS - halfW + 70);
  // (a one-minute fight has panels at the top and cards at the bottom: the view goes further out there, so the hero never stands behind them)
  const beyond = run.blitz ? Math.max(0, halfH - 300) : 0, under = run.blitz ? Math.max(0, halfH - 265) : 0;
  const camY = fx.kickY + Math.min(Math.max(fx.camY, halfH - 110 - beyond), ARENA_UNITS - halfH + 70 + under);
  const [sx, sy] = fx.shake(now);
  const left = camX - halfW - 80, right = camX + halfW + 80, top = camY - halfH - 120, bottom = camY + halfH + 80;
  const lantern = run.weapons.find((w) => w.id === "lantern");
  const heroX = lerp(session.prevX, run.x, alpha) / SUB, heroY = lerp(session.prevY, run.y, alpha) / SUB;
  const onScreen = (x: number, y: number, pad = 0) => x > left - pad && x < right + pad && y > top - pad && y < bottom + pad;

  canvas.clear(c4(0.03, 0.03, 0.05, 1));
  canvas.save();
  canvas.translate(view.width / 2 + sx, view.height / 2 + sy);
  canvas.scale(zoom, zoom);
  canvas.translate(-camX, -camY);

  // ---- floor and walls ----
  const tileShader = (key: string, image: SkImage, scale: number) => {
    let sh = k.shaders.get(key);
    if (!sh) { sh = image.makeShaderOptions(TileMode.Repeat, TileMode.Repeat, FilterMode.Linear, MipmapMode.None, Skia.Matrix().scale(scale, scale)); k.shaders.set(key, sh); }
    return sh;
  };
  k.shader.setShader(tileShader(`wall:${run.arena}`, images.wall, 0.5));
  k.shader.setAlphaf(1);
  canvas.drawRect(Skia.XYWHRect(-300, -600, ARENA_UNITS + 600, ARENA_UNITS + 1100), k.shader);
  k.shader.setShader(tileShader(`floor:${run.arena}`, images.floor, 0.55));
  canvas.drawRect(Skia.XYWHRect(0, 0, ARENA_UNITS, ARENA_UNITS), k.shader);
  // a one-minute fight is packed: the ground steps back so the monsters stand out
  if (run.blitz) { k.fill.setShader(null); k.fill.setColor(c4(0.02, 0.01, 0.06, 0.36)); canvas.drawRect(Skia.XYWHRect(0, 0, ARENA_UNITS, ARENA_UNITS), k.fill); }
  // the top wall's face and soft shadows along every wall
  k.fill.setShader(once(k, "wall1", () => Skia.Shader.MakeLinearGradient(Skia.Point(0, -70), Skia.Point(0, 30), [c4(0, 0, 0, 0.0), c4(0, 0, 0, 0.75), c4(0, 0, 0, 0)], [0, 0.7, 1], TileMode.Clamp)));
  canvas.drawRect(Skia.XYWHRect(-200, -70, ARENA_UNITS + 400, 100), k.fill);
  k.fill.setShader(once(k, "wall2", () => Skia.Shader.MakeLinearGradient(Skia.Point(0, 0), Skia.Point(0, 40), [c4(0, 0, 0, 0.55), c4(0, 0, 0, 0)], null, TileMode.Clamp)));
  canvas.drawRect(Skia.XYWHRect(0, 0, ARENA_UNITS, 40), k.fill);
  k.fill.setShader(once(k, "wall3", () => Skia.Shader.MakeLinearGradient(Skia.Point(0, 0), Skia.Point(30, 0), [c4(0, 0, 0, 0.5), c4(0, 0, 0, 0)], null, TileMode.Clamp)));
  canvas.drawRect(Skia.XYWHRect(0, 0, 30, ARENA_UNITS), k.fill);
  k.fill.setShader(once(k, "wall4", () => Skia.Shader.MakeLinearGradient(Skia.Point(ARENA_UNITS, 0), Skia.Point(ARENA_UNITS - 30, 0), [c4(0, 0, 0, 0.5), c4(0, 0, 0, 0)], null, TileMode.Clamp)));
  canvas.drawRect(Skia.XYWHRect(ARENA_UNITS - 30, 0, 30, ARENA_UNITS), k.fill);
  k.fill.setShader(null);
  k.fill.setColor(c4(0, 0, 0, 0.45));
  canvas.drawRect(Skia.XYWHRect(-200, ARENA_UNITS, ARENA_UNITS + 400, 4), k.fill);

  // ---- ground: decals, slowing hazards, ground shots, warnings, auras ----
  const ground = batch();
  // decals sit back a little (dimmer, slightly see-through) so a skull on the floor never reads as a monster
  const decalTint = c4(0.78, 0.78, 0.84, 0.82);
  for (const d of decor.decals) if (onScreen(d.x, d.y, 60)) ground.put(d.key, d.x, d.y, d.s, d.a, decalTint);
  ground.draw(canvas, images, k.plain, k.sampling);

  // ---- light: the floor goes dark outside the torches and the hero's own light (units are drawn after, so they stay readable) ----
  const flicker = lowEnd ? 1 : 0.94 + 0.06 * Math.sin(t * 13) * Math.sin(t * 7.3);
  // stage twists (campaign/twists.ts): a blood moon turns the night red; fog closes in around the hero in grey
  // (1.3) the winter event's frost: a cold blue night
  const twist = run.mods?.twist, fog = twist === "fog", bloodMoon = twist === "blood_moon", frost = twist === "frost";
  const theme = themeOf(run.arena), dark = fog ? Math.max(0.86, theme.dark) : bloodMoon || frost ? Math.max(0.5, Math.min(0.75, theme.dark + 0.08)) : theme.dark;
  const lights: [number, number, number][] = [];
  lights.push([heroX, heroY, (fog ? 165 : 230) + (lantern ? 70 : 0)]);
  for (const tc of run.torches) lights.push([tc.x / SUB, tc.y / SUB, (tc.r / SUB) * 1.15 * flicker]);
  for (const s of run.shots) if (!s.ground && ALL_WEAPONS[s.w]!.id === "ember_bolt") lights.push([s.x / SUB, s.y / SUB, 80]);
  for (const s of run.shots) if (s.a?.k === "totem") lights.push([s.x / SUB, s.y / SUB - 30, 60]);
  for (const h of run.hazards) if (h.k === "fire" || h.k === "hex") lights.push([h.x / SUB, h.y / SUB, 70]);
  const enraged = run.tick >= (run.mods ? run.mods.endAt - 60 * STEPS_PER_SECOND : 300 * STEPS_PER_SECOND);
  // one full-screen pass of a small shader (no offscreen layer): the night colour, opened up around each light
  const lit = pickLights(lights, onScreen);
  const night = enraged ? [0.08, 0.01, 0.02] : fog ? [0.2, 0.22, 0.25] : bloodMoon ? [0.32, 0.02, 0.03] : frost ? [0.08, 0.16, 0.3] : theme.night;
  const darkness = (amount: number) => {
    k.fill.setColor(c4(1, 1, 1, 1)); // the paint's alpha would scale the shader's
    k.fill.setShader(darkShader(night, amount, lit));
    canvas.drawRect(Skia.XYWHRect(left - 300, top - 300, right - left + 600, bottom - top + 600), k.fill);
    k.fill.setShader(null);
  };
  darkness(dark);
  // warm pools of light on the floor
  for (const tc of run.torches) {
    const x = tc.x / SUB, y = tc.y / SUB, r = (tc.r / SUB) * 0.9 * flicker;
    if (!onScreen(x, y, r)) continue;
    radial(canvas, k.glow, x, y, r, [c4(1, 0.55, 0.2, 0.22), c4(1, 0.45, 0.15, 0.08), c4(1, 0.4, 0.1, 0)], [0, 0.5, 1]);
  }
  radial(canvas, k.glow, heroX, heroY, 200, [c4(0.55, 0.6, 0.8, 0.1), c4(0.5, 0.55, 0.8, 0)], null);
  // the weapon's quality glows softly around the hero (green, blue, purple)
  const wq = WEAPON_GLOW[HERO_LOOK.weapon];
  if (wq) radial(canvas, k.glow, heroX, heroY - 10, 46, [c4(wq[0], wq[1], wq[2], 0.22 + 0.06 * Math.sin(t * 3)), c4(wq[0], wq[1], wq[2], 0)], null);
  // a painted set is dark and red like much of the crowd: a warm light on the ground keeps its hero easy to find
  if (images.skin && !(session.partners.length && !run.alive)) radial(canvas, k.glow, heroX, heroY + 4, 52, [c4(1, 0.72, 0.28, 0.42), c4(1, 0.5, 0.15, 0.16), c4(1, 0.4, 0.1, 0)], [0, 0.55, 1]);
  k.glow.setShader(null);


  fx.pullColor = pullArt?.color ?? (warPull ? BANNER_LIGHT : null); fx.planted = warPull;
  fx.watch(run, now);
  const groundFx = batch();
  for (const h of run.hazards) if (h.slow) { const x = h.x / SUB, y = h.y / SUB; if (onScreen(x, y, h.r / SUB)) groundFx.fit(`hz:${h.k}`, x, y, (h.r / SUB) * 2.1, h.k === "web" ? 0 : t * 0.2); }
  const everyShot = shotsOf(session);
  for (const s of everyShot) if (s.ground && !s.a) { const x = s.x / SUB, y = s.y / SUB; if (onScreen(x, y, 60)) groundFx.fit(`shot:${ALL_WEAPONS[s.w]!.id}`, x, y, Math.max(40, (s.r / SUB) * 2.2), 0); }
  groundFx.draw(canvas, images, k.plain, k.sampling);
  POWERED.length = 0;
  if (run.pow) {
    if (run.alive) POWERED.push({ hero: run.hero, pow: run.pow, x: heroX, y: heroY, feats: run.feats, face: run.face, me: true, maxHp: run.maxHp });
    for (const p of session.partners) if (p.pow && p.alive) POWERED.push({ hero: p.hero, pow: p.pow, x: lerp(p.px, p.x, alpha) / SUB, y: lerp(p.py, p.y, alpha) / SUB, feats: p.feats, face: p.face, me: false, maxHp: p.maxHp });
    drawPowersOnFloor(canvas, k, images, run, t, lowEnd);
  }
  for (const s of everyShot) if (s.a?.k === "totem" && onScreen(s.x / SUB, s.y / SUB, 60)) drawTotem(canvas, k, images, s, t);

  // the War Banner's ground: the light where it will land, then the cracks, glowing and cooling, and two waves of dust and light
  if (falling !== null && falling < FALL_MS) {
    const q = 1 - falling / FALL_MS;
    k.fill.setColor(c4(0.02, 0, 0.05, 0.4 * q)); canvas.drawOval(Skia.XYWHRect(heroX - 72 + 34 * q, heroY - 48 + 21 * q, 144 - 68 * q, 90 - 42 * q), k.fill);
    softStroke(k.glowStroke, 0.74, 0.47, 1, 0.8 * q, 4, (p) => canvas.drawOval(Skia.XYWHRect(heroX - 74 + 44 * q, heroY - 49 + 27 * q, 148 - 88 * q, 92 - 54 * q), p));
  } else if (fx.banner && bannerHit < STAND_MS + GONE_MS && onScreen(fx.banner.x, fx.banner.y, 240)) {
    const { x, y } = fx.banner, s = bannerHit / 1000, there = Math.min(1, (STAND_MS + GONE_MS - bannerHit) / GONE_MS), grow = 0.45 + 0.55 * Math.min(1, s / 0.12);
    const ground = batch(), light = batch(), wide = unitsOf("wb:crack") * grow, hot = Math.max(0, 1 - s / 1.5);
    ground.fit("wb:crack", x + CRACK_AT[0], y + CRACK_AT[1], wide, 0, c4(1, 1, 1, there));
    light.fit("wb:light", x + CRACK_AT[0], y + CRACK_AT[1], wide, 0, c4(1, 1, 1, Math.min(1, hot + 0.2 * (1 + 0.25 * Math.sin(t * 7))) * there));
    ground.draw(canvas, images, k.plain, k.sampling, BlendMode.Modulate); light.draw(canvas, images, k.add, k.sampling, BlendMode.Modulate);
    for (const [late, far, width, r, g, b, long] of BANNER_WAVES) {
      const u = (s - late) / long;
      if (u <= 0 || u >= 1) continue;
      const rr = 20 + 205 * far * (1 - (1 - u) ** 2.6);
      softStroke(k.glowStroke, r, g, b, (1 - u) ** 0.8, width * (1 - 0.5 * u), (p) => canvas.drawOval(Skia.XYWHRect(x - rr, y - rr * 0.62, rr * 2, rr * 1.24), p));
    }
  }

  // lantern aura and the engine's pulses, swings and warnings
  if (lantern) {
    const r = (weaponStats("lantern", lantern.level, lantern.awake).area * AREA_PCT(run)) / 100;
    radial(canvas, k.glow, heroX, heroY, r, [c4(1, 0.8, 0.35, 0), c4(1, 0.75, 0.3, 0.10 + 0.04 * Math.sin(t * 5)), c4(1, 0.6, 0.2, 0)], [0, 0.85, 1]);
    k.glow.setShader(null);
  }
  // the scare: the ground cracks in a ring around the hero, brighter until the monsters climb out of it
  if (run.blitz?.ringAt) {
    const p = Math.min(1, 1 - (run.blitz.ringAt - run.tick) / RING_WARN), x = run.blitz.ringX / SUB, y = run.blitz.ringY / SUB;
    k.stroke.setColor(c4(0.05, 0, 0.02, 0.55 * p)); k.stroke.setStrokeWidth(46);
    canvas.drawCircle(x, y, RING_R, k.stroke);
    k.stroke.setColor(c4(1, 0.16, 0.08, 0.2 + 0.5 * p * (0.6 + 0.4 * Math.sin(t * 22)))); k.stroke.setStrokeWidth(5);
    canvas.drawCircle(x, y, RING_R + 22, k.stroke); canvas.drawCircle(x, y, RING_R - 22, k.stroke);
    for (let i = 0; i < 28; i++) {
      const a = i * 0.2244 + 0.09 * Math.sin(i * 7), d = RING_R + 14 * Math.sin(i * 5.3), s = (9 + 7 * Math.abs(Math.sin(i * 3.1))) * p;
      radial(canvas, k.glow, x + Math.cos(a) * d, y + Math.sin(a) * d, s * 2, [c4(1, 0.35, 0.1, 0.8 * p), c4(1, 0.1, 0.05, 0)], null);
    }
    k.glow.setShader(null);
  }
  // the painted circles, drawn at the effect's real reach (their rim is at 98% of the picture); the plain ones stay for a sheet without them
  const rings = batch(), ringUnits = (r: number) => (r * 2) / 0.96;
  for (const e of run.effects) {
    const x = e.x / SUB, y = e.y / SUB, r = e.r / SUB;
    if (e.k === "warn") {
      const pulse = 0.5 + 0.5 * Math.sin(t * 18);
      const painted = hasSprite("fx:warn");
      k.fill.setColor(c4(0.9, 0.12, 0.08, 0.16 + 0.12 * pulse));
      canvas.drawCircle(x, y, r, k.fill);
      if (painted) rings.fit("fx:warn", x, y, ringUnits(r), 0, c4(1, 1, 1, 0.75 + 0.25 * pulse));
      k.stroke.setColor(c4(1, 0.3, 0.2, 0.6 + 0.3 * pulse)); k.stroke.setStrokeWidth(3);
      canvas.drawCircle(x, y, r * (1 - (e.ttl % 15) / 30), k.stroke);
      if (!painted) canvas.drawCircle(x, y, r, k.stroke);
    } else if (e.k === "safe" || e.k === "soak") {
      // stand here when it lands: the safe circle (green) from a breath that burns everything else, the soak (gold) to share
      const pulse = 0.5 + 0.5 * Math.sin(t * 10), safe = e.k === "safe";
      k.fill.setColor(safe ? c4(0.3, 1, 0.45, 0.14 + 0.08 * pulse) : c4(1, 0.8, 0.2, 0.16 + 0.1 * pulse));
      canvas.drawCircle(x, y, r, k.fill);
      k.stroke.setColor(safe ? c4(0.5, 1, 0.6, 0.85) : c4(1, 0.85, 0.3, 0.9)); k.stroke.setStrokeWidth(4);
      if (hasSprite(`fx:${e.k}`)) rings.fit(`fx:${e.k}`, x, y, ringUnits(r), 0, c4(1, 1, 1, 0.8 + 0.2 * pulse));
      else canvas.drawCircle(x, y, r, k.stroke);
      k.stroke.setStrokeWidth(3);
      canvas.drawCircle(x, y, r * (e.ttl / 90), k.stroke);
    } else if (e.k === "ring") {
      k.stroke.setColor(c4(1, 0.55, 0.25, (e.ttl / 10) * 0.8)); k.stroke.setStrokeWidth(6);
      canvas.drawCircle(x, y, r * (1.1 - e.ttl / 40), k.stroke);
    } else if (e.k === "pulse") {
      const rr = r * (1 - e.ttl / 24);
      softStroke(k.glowStroke, 1, 0.85, 0.45, (e.ttl / 6) * 0.7, 5, (p) => canvas.drawCircle(x, y, rr, p));
    } else if (e.k === "boom" && pullArt) {
      // a PULL of the shop: its big sign grows out over the ground, under everyone's feet, inside a ring of its colour; what it throws are particles (fx.ts)
      const life = e.ttl / 16, rr = r * (1.08 - 0.8 * life * life), [cr, cg, cb] = pullArt.color, sign = batch();
      k.fill.setColor(c4(cr, cg, cb, 0.2 * life));
      canvas.drawCircle(x, y, rr, k.fill);
      softStroke(k.glowStroke, cr, cg, cb, life, 14, (p) => canvas.drawCircle(x, y, rr, p));
      sign.fit(`shop:sign:${pullArt.sign}`, x, y, rr * 1.9, (pullArt.turn ?? 0) * (1 - life * life), c4(1, 1, 1, Math.min(1, life * 2.2)));
      sign.draw(canvas, images, k.plain, k.sampling);
    } else if (e.k === "boom" && warPull && images.sets?.[SET_IDS.length]) {
      // the War Banner draws its own blast, above
    } else if (e.k === "boom" || e.k === "burst") {
      // one-minute fights: the PULL's blast (gold) and a card's burst (blue-white; gold when it evolved a spell), racing out
      const full = e.k === "boom" ? 16 : 12, life = e.ttl / full, rr = r * (1.08 - 0.8 * life * life), gold = e.k === "boom" || e.d === 1;
      k.fill.setColor(gold ? c4(1, 0.7, 0.25, 0.26 * life) : c4(0.6, 0.85, 1, 0.2 * life));
      canvas.drawCircle(x, y, rr, k.fill);
      softStroke(k.glowStroke, 1, gold ? 0.75 : 0.95, gold ? 0.3 : 1, life, e.k === "boom" ? 16 : 9, (p) => canvas.drawCircle(x, y, rr, p));
    } else if (e.k === "frost") {
      // the arsenal's Frost Nova: an icy ring racing out to its reach over a pale blue wash (Absolute Zero: brighter, white edged)
      const life = e.ttl / 14, rr = r * (1.05 - 0.75 * life * life);
      k.fill.setColor(c4(0.55, 0.85, 1, 0.16 * life + (e.d ? 0.08 : 0)));
      canvas.drawCircle(x, y, rr, k.fill);
      if (hasSprite("fx:frost")) rings.fit("fx:frost", x, y, ringUnits(rr), 0, c4(1, 1, 1, Math.min(1, life * 1.3)));
      else softStroke(k.glowStroke, 0.6, 0.9, 1, life * 0.9, e.d ? 9 : 6, (p) => canvas.drawCircle(x, y, rr, p));
      if (e.d) { k.stroke.setColor(c4(1, 1, 1, life)); k.stroke.setStrokeWidth(2); canvas.drawCircle(x, y, rr, k.stroke); }
    }
  }
  // the breath and the shared blow as they land (fx.landings): the breath burns all around the safe circle, never on it
  for (const l of fx.landings) {
    const p = Math.max(0, (now - l.at) / LANDING_MS), fade = c4(1, 1, 1, 1 - p * p), grow = 0.75 + 0.25 * p;
    if (l.k === "soak") { if (hasSprite("hz:soak")) rings.fit("hz:soak", l.x, l.y, l.r * 2.3 * grow, 0, fade); }
    else if (hasSprite("hz:breath")) for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, d = l.r + 105;
      if (onScreen(l.x + Math.cos(a) * d, l.y + Math.sin(a) * d, 110)) rings.fit("hz:breath", l.x + Math.cos(a) * d, l.y + Math.sin(a) * d, 200 * grow, a, fade);
    }
  }
  rings.draw(canvas, images, k.plain, k.sampling, BlendMode.Modulate);

  // the PULL in progress: rings closing on the hero and streaks of dust pointing in, while the crowd is dragged
  if (run.blitz?.pullAt) {
    const done = Math.min(1, Math.max(0, 1 - (run.blitz.pullAt - run.tick - alpha) / PULL_STEPS)), star = warPull, [pr, pg, pb] = pullArt?.color ?? [1, 0.6, 0.2];
    for (let i = 0; i < 3; i++) {
      const p = (done * 1.6 + i / 3) % 1, rr = PULL_REACH * (1 - p) + 14;
      softStroke(k.glowStroke, star ? 0.62 : pr, star ? 0.36 : pg, star ? 1 : pb, 0.75 * Math.min(1, p * 3), 8, (paint) => canvas.drawCircle(heroX, heroY, rr, paint));
    }
    k.stroke.setColor(pullArt ? c4(pr * 0.6 + 0.4, pg * 0.6 + 0.4, pb * 0.6 + 0.4, 0.55) : star ? c4(0.9, 0.8, 1, 0.6) : c4(1, 0.85, 0.5, 0.5)); k.stroke.setStrokeWidth(3);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + done * 1.4, far = PULL_REACH * (1 - ((done * 1.3 + (i % 5) / 5) % 1)) + 20;
      canvas.drawLine(heroX + Math.cos(a) * far, heroY + Math.sin(a) * far, heroX + Math.cos(a + 0.05) * (far + 34), heroY + Math.sin(a + 0.05) * (far + 34), k.stroke);
    }
    k.stroke.setColor(pullArt ? c4(pr, pg, pb, 0.35 + 0.4 * done) : star ? c4(0.7, 0.45, 1, 0.35 + 0.4 * done) : c4(1, 0.5, 0.2, 0.35 + 0.4 * done)); k.stroke.setStrokeWidth(3);
    canvas.drawCircle(heroX, heroY, PULL_BLAST, k.stroke);
  }

  // a shielded boss: a violet bubble and a beam to each ward crystal
  if (run.wards) {
    const bm = run.monsters.find((m) => m.boss);
    if (bm) {
      const bx = bm.x / SUB, by = bm.y / SUB, br = bm.r / SUB;
      k.stroke.setColor(c4(0.75, 0.5, 1, 0.5 + 0.2 * Math.sin(t * 6))); k.stroke.setStrokeWidth(2);
      for (const w of run.monsters) if (w.ward) canvas.drawLine(bx, by - br * 0.5, w.x / SUB, w.y / SUB - 14, k.stroke);
      if (!hasSprite("fx:bubble")) {
        k.fill.setColor(c4(0.6, 0.35, 1, 0.16 + 0.06 * Math.sin(t * 5)));
        canvas.drawCircle(bx, by - br * 0.4, br * 1.5, k.fill);
        k.stroke.setStrokeWidth(4); canvas.drawCircle(bx, by - br * 0.4, br * 1.5, k.stroke);
      }
    }
  }
  // the way to the next objective: a gold arrow beside the hero while it is off screen
  const goal = run.objs?.find((o) => !o.got) ?? null;
  if (goal && run.alive && !onScreen(goal.x / SUB, goal.y / SUB, 0)) {
    const dx = goal.x / SUB - heroX, dy = goal.y / SUB - heroY, ang = Math.atan2(dy, dx);
    const ax = heroX + Math.cos(ang) * 58, ay = heroY - 10 + Math.sin(ang) * 58, s2 = 1 + 0.12 * Math.sin(t * 6);
    drawArrow(canvas, k, images, ax, ay, ang, s2, c4(1, 0.82, 0.3, 0.95));
  }

  // ---- the shop's trails, on the ground under everyone ----
  if (heroWear?.trail || session.partners.some((p) => p.wear?.trail)) {
    // the lights first and the things after: two sheets, so two calls and not one a piece
    const lights = batch(), trails = batch();
    if (heroWear?.trail && run.alive) leaveTrail(fx, "me", heroWear.trail, heroX, heroY, now, lights, trails);
    for (const [i, p] of session.partners.entries()) if (p.wear?.trail && p.alive) leaveTrail(fx, `partner ${i}`, p.wear.trail, lerp(p.px, p.x, alpha) / SUB, lerp(p.py, p.y, alpha) / SUB, now, lights, trails);
    lights.draw(canvas, images, k.plain, k.sampling, BlendMode.Modulate);
    trails.draw(canvas, images, k.plain, k.sampling, BlendMode.Modulate);
  }

  // ---- shadows ----
  const shadows = batch();
  for (const m of run.monsters) {
    const x = m.x / SUB, y = m.y / SUB, r = m.r / SUB;
    if (onScreen(x, y, r * 3)) shadows.fit("fx:shadow", x, y + r * 0.7, r * 2.4);
  }
  shadows.fit("fx:shadow", heroX, heroY + 10, 30);
  for (const s of run.shards) { const x = s.x / SUB, y = s.y / SUB; if (onScreen(x, y)) shadows.fit("fx:shadow", x, y + 6, 12); }
  shadows.draw(canvas, images, k.plain, k.sampling);

  // ---- y-sorted: pillars, graves, shards, monsters, the hero, torch sconces ----
  // a monster's own slam or rush (d 1) does not make the boss glow
  const winding = run.effects.some((e) => e.k === "warn" && e.d !== 1);
  let warnLeft = -1;
  for (const e of run.effects) if (e.k === "warn" && e.d !== 1 && (warnLeft < 0 || e.ttl < warnLeft)) warnLeft = e.ttl;
  const windTint = c4(1, 0.2, 0.1, 0.45), iceTint = c4(0.6, 0.88, 1, 0.6);
  const heft = HEFT[run.hero], wear = heroWear;
  const items = ITEMS;
  items.length = 0;
  itemAt = 0;
  for (const o of run.obstacles) {
    const x = (o.x + o.w / 2) / SUB, w = o.w / SUB, yb = (o.y + o.h) / SUB;
    if (!onScreen(x, yb, w * 1.5)) continue;
    // the art's box is 1.4 times as tall as wide; its footprint is the bottom square
    const propArena = hasSprite(`env:${o.k}:${run.arena}`) ? run.arena : theme.props ?? "crypt";
    const envKey = hasSprite(`env:${o.k}:${propArena}`) ? `env:${o.k}:${propArena}` : `env:${o.k}:crypt`;
    stand(SPRITES.get(envKey), yb - 2, x, yb - (w * 1.4) / 2 + (o.k === "pillar" ? 4 : 2), o.k === "pillar" ? w * 1.04 : w * 1.1);
  }
  // objective stages: the gate across the map, the rune stones (glowing until claimed)
  for (const o of run.objs ?? []) {
    const x = o.x / SUB, y = o.y / SUB, key = `obj:${o.k}`;
    if (!hasSprite(key) || !onScreen(x, y, 140)) continue;
    const units = unitsOf(key);
    if (!o.got) radial(canvas, k.glow, x, y, units * 0.75, [o.k === "gate" ? c4(1, 0.75, 0.3, 0.35 + 0.1 * Math.sin(t * 3)) : c4(1, 0.85, 0.35, 0.3 + 0.12 * Math.sin(t * 4)), c4(1, 0.7, 0.3, 0)], null);
    stand(SPRITES.get(key), y + units * 0.3, x, y - units * 0.2 - (o.k === "relic" && !o.got ? 3 * Math.sin(t * 3) : 0), units);
  }
  k.glow.setShader(null);
  run.shards.forEach((s, i) => {
    const x = s.x / SUB, y = s.y / SUB;
    if (!onScreen(x, y)) return;
    const key = s.v >= 20 ? "shard:large" : s.v >= 2 ? "shard:medium" : "shard:small";
    stand(SPRITES.get(key), y, x, y - 6 - 3 * Math.sin(t * 4 + i * 1.7), unitsOf(key));
  });
  const boss = BOSSES.find((b) => b.id === run.boss)!;
  const frameDt = fx.lastFrame ? Math.min(0.05, Math.max(0, (now - fx.lastFrame) / 1000)) : 0;
  fx.lastFrame = now;
  const ease = 1 - Math.exp(-frameDt * 28);
  if (fx.shown.size > 600) for (const [id, s] of fx.shown) if (now - s.seen > 1000) fx.shown.delete(id);
  for (const m of run.monsters) {
    const prev = session.prevMonsters.get(m.id);
    const tx = (prev ? lerp(prev[0]!, m.x, alpha) : m.x) / SUB, ty = (prev ? lerp(prev[1]!, m.y, alpha) : m.y) / SUB;
    // drawn a hair behind the engine, eased: the crowd's push-apart no longer shivers; a jump (charge, a new run) snaps
    let shown = fx.shown.get(m.id);
    if (!shown || Math.abs(tx - shown.x) + Math.abs(ty - shown.y) > 60) { shown = { x: tx, y: ty, side: shown?.side ?? (m.vx < 0 ? "l" : "r"), wantAt: now, seen: now }; fx.shown.set(m.id, shown); }
    else { shown.x += (tx - shown.x) * ease; shown.y += (ty - shown.y) * ease; shown.seen = now; }
    // it turns only once it has wanted to for 140 ms (beside the hero the engine flips its step every tick)
    const want = m.vx < 0 ? "l" : m.vx > 0 ? "r" : shown.side;
    if (want === shown.side) shown.want = undefined;
    else if (shown.want !== want) { shown.want = want; shown.wantAt = now; }
    else if (now - shown.wantAt > 140) { shown.side = want; shown.want = undefined; }
    const x = shown.x, y = shown.y;
    const r = m.r / SUB;
    if (!onScreen(x, y, r * 3)) continue;
    const side = shown.side;
    const id = m.boss ? boss.id : MONSTERS[m.k]!.id;
    const fr: PoseId = frameOf(t, m.boss ? 3 : 7, 2, m.id * 0.37) ? 1 : 0;
    // a raid boss with its own sheet shows its wind-up while the warning circles grow, and the blow as they land
    const warnTtl = m.boss ? warnLeft : -1;
    const pose = warnTtl > 10 ? "w" : warnTtl >= 0 ? "a" : "";
    const flashEnd = fx.flashes.get(m.id) ?? 0, hitNow = flashEnd > now;
    // a regular monster's painted poses: hurt while struck, its attack while it is on the hero (in bursts, not frozen mid-bite)
    const mPose = m.boss ? "" : hitNow ? "h" : Math.hypot(x - heroX, y - heroY) < r + 18 && Math.sin(t * 7 + m.id) > -0.3 ? "a" : "";
    let look = pose ? poseOf(true, id, side, pose) : mPose ? poseOf(false, id, side, mPose) : undefined;
    if (!look?.own) look = poseOf(m.boss, id, side, fr);
    const pearl = m.ward && boss.id === "queen_velassa" && hasSprite("env:ward_pearl");
    const units = pearl ? unitsOf("env:ward_pearl") : look.units ?? r * 4;
    const moving = m.vx !== 0 || m.vy !== 0;
    const hop = m.boss ? 0 : moving ? Math.abs(Math.sin(t * 9 + m.id)) * 1.5 : 0;
    // alive: a waddle while walking, breathing while still, a recoil away from the blow when struck
    // hitF runs 1 -> 0 over the hit; kick rises and falls back (a smooth bump, not a jump out and a snap back)
    const hitF = hitNow ? (flashEnd - now) / HIT_MS : 0, kick = hitNow ? Math.sin(Math.PI * (1 - hitF)) : 0;
    const away = hitNow ? fx.recoil.get(m.id) : undefined;
    const push = heft.push * (m.boss ? 0.25 : m.elite ? 0.6 : 1);
    let ox = away ? away[0] * push * kick : 0;
    const oy = away ? away[1] * push * kick : 0;
    let a = (moving ? Math.sin(t * 9 + m.id) * (m.boss ? 0.035 : 0.06) : 0) + (away ? Math.sign(away[0] || 1) * 0.12 * kick : 0);
    let breathe = 1 + (m.boss ? 0.035 : 0.025) * Math.sin(t * 2.6 + m.id);
    let tint: SkColor | undefined;
    // frozen solid by the arsenal's Absolute Zero: an icy blue cast, and no waddle
    if (m.frozen !== undefined && m.frozen > run.tick) { if (!m.bind) tint = iceTint; a = 0; }
    if (m.boss) {
      // a telegraphed blow: the boss swells and glows red while the warning circles are down; enraged, it trembles
      if (winding) { breathe *= 1.06 + 0.03 * Math.sin(t * 20); if (Math.sin(t * 16) > 0.2) tint = windTint; }
      if (enraged) { ox += Math.sin(t * 57) * 1.4; a += Math.sin(t * 41) * 0.02; }
    }
    // the boss crashes down from above when it arrives (0.7 s, eased), landing big and settling to size
    const enter = m.boss && fx.bossAt ? Math.min(1, (now - fx.bossAt) / 700) : 1;
    const drop = enter < 1 ? (1 - enter) * (1 - enter) * 140 : 0;
    const grow = enter < 1 ? 1 + 0.35 * Math.sin(enter * Math.PI) : 1;
    // a struck monster swells for a moment (the painted sprites read the hit better with a punch than a flash alone)
    stand(pearl ? SPRITES.get("env:ward_pearl") : look.sprite, y, x + ox, y - r * 0.25 - hop - drop + oy, units * (m.elite ? 1.1 : 1) * (1 + 0.08 * kick) * grow * breathe, a, false,
      hitNow || (enter < 1 && enter > 0.85) || !!tint, tint ?? (hitNow ? c4(1, 1, 1, 0.85 * hitF) : undefined), m.elite && !m.boss ? 2 : 1);
  }
  let crownX: number | null = null, crownY = 0;
  {
    const age = now - fx.cast.at, strike = fx.cast.at && age >= 0 && age < heft.pose ? 1 - age / heft.pose : 0;
    const side = Math.cos(strike > 0 && fx.cast.dir !== null && facesBlow(heft) ? fx.cast.dir : (run.face / 64) * Math.PI * 2) < -0.05 ? "l" : "r";
    const fr = run.moving ? frameOf(t, 9, 4) : 0;
    const breathe = run.moving ? 0 : Math.sin(t * 3) * 0.8;
    // walking: a waddle and a lean into the step; attacking: a lunge toward the swing; struck: a jolt
    let hx = 0, hy = 0, ha = run.moving ? Math.sin(t * 18) * 0.06 + Math.cos((run.face / 64) * Math.PI * 2) * 0.06 : 0;
    let lunge = 0, aim = 0;
    for (const e of run.effects) if (e.k === "swing" && e.ttl / 8 > lunge && Math.abs(e.x / SUB - heroX) + Math.abs(e.y / SUB - heroY) < 24) { lunge = e.ttl / 8; aim = e.d; }
    if (lunge > 0) {
      const ang = aim < 0 ? 0 : (aim / 64) * Math.PI * 2, f = Math.sin(lunge * Math.PI);
      if (aim >= 0) { hx += Math.cos(ang) * 6 * f; hy += Math.sin(ang) * 6 * f; ha += Math.cos(ang) * 0.22 * f; }
      else ha += Math.sin(lunge * Math.PI * 2) * 0.3; // a spin attack whirls
    }
    if (fx.heroFlashUntil > now) { const f = (fx.heroFlashUntil - now) / 140; ha -= 0.15 * f * (side === "r" ? 1 : -1); hy += 2 * f; }
    // the hero's own weapon striking: its pose, a step into the blow (or thrown back by the shot), a lean, a rise for a spell
    if (strike > 0) {
      const f = Math.sin(Math.sqrt(1 - strike) * Math.PI), ang = fx.cast.dir ?? (side === "r" ? 0 : Math.PI), cx = Math.cos(ang);
      if (fx.cast.dir !== null) { hx = cx * heft.lunge * f; hy += Math.sin(ang) * heft.lunge * f; }
      ha = (cx < 0 ? -1 : 1) * heft.lean * f; hy -= heft.rise * f;
    }
    // co-op: my fallen hero lies faded until a partner raises them
    // a painted attack pose while the swing is strongest, and the gear tier's painted variant, when the sheet has them
    const look = HERO_LOOK.tier > 0 && hasSprite(`hero:${run.hero}_t${HERO_LOOK.tier}:${side}0`) ? `${run.hero}_t${HERO_LOOK.tier}` : run.hero;
    const heroKey = images.skin ? `skin:${side}${lunge > 0.35 || strike > 0 ? "a" : fr}` : (lunge > 0.35 || strike > 0) && hasSprite(`hero:${look}:${side}a`) ? `hero:${look}:${side}a` : `hero:${look}:${side}${fr}`;
    // the class powers: a druid is a bear for a while, and a rogue who keeps moving leaves shadows behind
    const bear = !!run.pow && run.tick < run.pow.bear, bearKey = `m:thicket_bear:${side}${strike > 0 || (run.pow?.claw ?? 0) > 5 ? "a" : run.moving ? frameOf(t, 7, 2) : 0}`;
    if (run.pow && run.pow.run > 20 && run.alive) {
      const back = (run.face / 64) * Math.PI * 2 + Math.PI, full = run.pow.run / 120;
      const shades = batch();
      const worn = outfit(wear), shade = worn ? `shop:${worn}:${side}${heroKey.endsWith("a") ? "a" : fr}` : heroKey;
      for (let i = 3; i >= 1; i--) shades.fit(shade, heroX + Math.cos(back) * i * 17, heroY - (worn ? 18 : 12) + Math.sin(back) * i * 17, worn ? 72 : 60, ha, c4(0.62, 0.5, 1, full * (0.6 - i * 0.14)));
      shades.draw(canvas, images, k.plain, k.sampling, BlendMode.SrcIn);
    }
    // the season's hero look (1.3): a colour wash over the hero, under the red flash of a hit
    const set = outfit(wear);
    const wash = set ? null : HERO_LOOK.tint, struck = fx.heroFlashUntil > now;
    if (bear && run.alive && hasSprite(bearKey)) {
      // the bear is the class's own shape: outfit and wings come back with the hero
      radial(canvas, k.glow, heroX, heroY, 74, [c4(0.45, 1, 0.35, 0.5), c4(0.3, 0.8, 0.2, 0)], null); k.glow.setShader(null);
      stand(SPRITES.get(bearKey), heroY, heroX + hx, heroY - 14 + hy, 98, ha, true, struck);
    } else if (!(session.partners.length && !run.alive)) {
      // the shop's wings sit behind the shoulders, folding a little with each step; its outfit takes the plain hero's place, a fifth larger in its box so the body keeps its size
      if (wear?.back) stand(SPRITES.get(`shop:${wear.back}:${wingFrame(run.moving, t)}`), heroY - 0.01, heroX + hx, heroY - 21 + breathe + hy, 82, ha * 0.6);
      stand(SPRITES.get(set ? `shop:${set}:${side}${heroKey.endsWith("a") ? "a" : fr}` : heroKey), heroY, heroX + hx, heroY - (set ? 18 : 12) + breathe + hy, set ? 72 : 60, ha, true, struck || !!wash, wash && !struck ? c4(wash[0], wash[1], wash[2], wash[3]) : undefined);
      if (wear?.crown) {
        const wide = CROWN_SIZE[0] * (1 + 0.08 * flare), on = crownSpot(set ?? (images.skin ? `skin-${run.hero}` : hasSprite(heroKey) ? look : run.hero), heroKey.endsWith("a") ? 4 : fr, side === "l", heroX + hx, heroY - (set ? 18 : 12) + breathe + hy, set ? 72 : 60, ha, wide);
        if (on) {
          radial(canvas, k.glow, on.x, on.y, 15 + 17 * flare, [c4(1, 0.78, 0.35, 0.3 + 0.5 * flare), c4(1, 0.7, 0.3, 0)], null); k.glow.setShader(null);
          crownX = on.x; crownY = on.y - 1.6 * flare; stand(SPRITES.get(`wb:crown${turned}`), heroY + 0.01, crownX, crownY, wide, ha);
        }
      }
    }
  }
  // the War Banner: falling behind the hero, planted where it hit, then burning away
  const war = bannerHit < STAND_MS + GONE_MS ? bannerAt(bannerHit) : null;
  if (war) {
    const bx = falling !== null ? heroX : fx.banner!.x, by = (falling !== null ? heroY : fx.banner!.y) - 3, foot = by - war.up, z = by - 0.5;
    if (war.gone) stand(SPRITES.get(war.gone), z, bx + GONE_AT[0], by + GONE_AT[1], unitsOf(war.gone));
    else {
      const lit = war.white > 0 ? c4(1, 0.93, 0.78, 0.75 * war.white) : undefined;
      stand(SPRITES.get("wb:pole"), z, bx + POLE_AT[0], foot + POLE_AT[1], unitsOf("wb:pole"), 0, false, !!lit, lit);
      stand(SPRITES.get(war.cloth!), z + 0.001, bx + CLOTH_AT[0], foot + CLOTH_AT[1], unitsOf(war.cloth!), 0, false, !!lit, lit);
    }
  }
  if (wear?.pet && run.alive) companion(fx, "me", wear.pet, heroX, heroY, run.face, t, now);
  // the fallen: they topple away from the hero, sink and fade (a boss slowly, with a last flash)
  const corpses = batch(), corpseFlash = batch();
  fx.corpses = fx.corpses.filter((c) => now - c.at < (c.boss ? 1600 : c.big ? 950 : 650));
  for (const c of fx.corpses) {
    if (!onScreen(c.x, c.y, 80)) continue;
    const dur = c.boss ? 1600 : c.big ? 950 : 650, p = Math.max(0, now - c.at) / dur;
    const fallen = c.boss && poseOf(true, boss.id, c.side, "d").own;
    // a regular monster topples in its painted hurt pose when it has one
    const hurt = !c.boss && poseOf(false, c.monster, c.side, "h").own;
    const { sprite: body, units: natural } = poseOf(c.boss, c.boss ? boss.id : c.monster, c.side, fallen ? "d" : hurt ? "h" : 0);
    const units = (natural ?? 40) * (c.big && !c.boss ? 1.1 : 1);
    const fall = Math.min(1, p * (c.boss ? 1.4 : 1.7)), ease = 1 - (1 - fall) * (1 - fall) * (1 - fall);
    const ang = fallen ? 0 : (c.side === "r" ? -1 : 1) * (Math.PI / 2) * ease;
    const shake = c.boss && p < 0.5 ? Math.sin(now * 0.08) * 2 * (1 - p * 2) : 0;
    const q = Math.max(0, (p - 0.5) / 0.5), fade = 1 - q * q * (3 - 2 * q); // holds, then eases out to nothing
    const cy = fallen ? c.y - units * 0.2 : c.y - units * 0.15 * (1 - ease) + 6 * p;
    if (!body) continue;
    corpses.fit(body, c.x + shake, cy, units, ang, c4(1, 1, 1, fade));
    // the death flash fades out over 160 ms (300 for a boss) instead of blinking on and off
    const flashMs = c.boss ? 300 : 160, fl = now < c.at ? 0 : 1 - (now - c.at) / flashMs;
    if (fl > 0) corpseFlash.fit(body, c.x + shake, cy, units, ang, c4(1, 1, 1, 0.8 * fl * fl));
  }
  // the shop's finisher (mine, else a partner's): it takes the fallen boss away (looks.ts FINISH_MOVES)
  const hands = batch();
  const finish = wear?.finish ?? session.partners.find((p) => p.wear?.finish)?.wear?.finish;
  if (finish) for (const c of fx.corpses) {
    if (!c.boss || now < c.at || !onScreen(c.x, c.y, 160)) continue;
    const p = Math.min(1, (now - c.at) / 1600), rise = 1 - (1 - Math.min(1, p / 0.22)) ** 3, sink = Math.max(0, (p - 0.68) / 0.32);
    const full = Math.max(120, (poseOf(true, boss.id, c.side, 0).units ?? 80) * 1.15), seen = Math.min(1, p / 0.06) * (1 - sink * sink);
    const how = FINISH_MOVES[finish];
    if (how === "falls") {
      // dropped from above, one small bounce, then it swings as it tolls and goes out
      const drop = Math.min(1, p / 0.16), land = Math.max(0, p - 0.16);
      const high = drop < 1 ? 190 * (1 - drop * drop) : land < 0.09 ? Math.sin((land / 0.09) * Math.PI) * 9 : 0;
      hands.fit(`shop:${finish}`, c.x, c.y + 26 - high, full, drop < 1 ? 0 : Math.sin(land * 42) * 0.09 * Math.max(0, 1 - land * 1.7), c4(1, 1, 1, seen), 1);
    } else if (how === "lifts") {
      // gathers round the fallen, then away into the sky with it
      const away = Math.max(0, (p - 0.3) / 0.7);
      hands.fit(`shop:${finish}`, c.x + Math.sin(p * 13) * 7, c.y + 30 - 170 * away * away, full * (0.5 + 0.5 * rise + 0.12 * away), Math.sin(p * 13) * 0.07, c4(1, 1, 1, Math.min(1, p / 0.06) * (1 - away ** 3)), 1);
    } else {
      const gulp = how === "gulps" && p > 0.3 && p < 0.5 ? Math.sin(((p - 0.3) / 0.2) * Math.PI) * 0.12 : 0;
      hands.fit(`shop:${finish}`, c.x, c.y + 26 + 22 * sink, full * (0.35 + 0.65 * rise) * (1 - 0.55 * sink * sink) * (1 + gulp), 0, c4(1, 1, 1, seen), 1);
    }
  }
  const ghosts = batch();
  // co-op partners: solid, with a ring in their class colour; a fallen one lies faded with the raise filling around them
  const partnerAt = (p: Session["partners"][number]) => [lerp(p.px, p.x, alpha) / SUB, lerp(p.py, p.y, alpha) / SUB] as const;
  if (session.partners.length && !run.alive) { const set = outfit(wear); ghosts.fit(set ? `shop:${set}:r0` : `hero:${run.hero}:r0`, heroX, heroY - 2, set ? 58 : 48, Math.PI / 2); }
  for (const [i, p] of session.partners.entries()) {
    const [px, py] = partnerAt(p);
    if (!onScreen(px, py, 60)) continue;
    const def = HEROES.find((h) => h.id === p.hero)!;
    radial(canvas, k.glow, px, py + 8, 26, [col(def.color, p.alive ? 0.45 : 0.2), col(def.color, 0)], null);
    const side = Math.cos((p.face / 64) * Math.PI * 2) < -0.05 ? "l" : "r";
    const set = outfit(p.wear), sprite = set ? `shop:${set}` : `hero:${p.hero}`;
    if (!p.alive) { ghosts.fit(`${sprite}:${side}0`, px, py - 2, set ? 55 : 46, Math.PI / 2); continue; }
    const asBear = `m:thicket_bear:${side}${p.moving ? frameOf(t, 7, 2) : 0}`;
    if (p.pow && run.tick < p.pow.bear && hasSprite(asBear)) stand(SPRITES.get(asBear), py, px, py - 14, 90, 0, true);
    else {
      if (p.wear?.back) stand(SPRITES.get(`shop:${p.wear.back}:${wingFrame(p.moving, t)}`), py - 0.01, px, py - 20, 79);
      const step = p.moving ? frameOf(t, 9, 4) : 0;
      stand(SPRITES.get(`${sprite}:${side}${step}`), py, px, py - (set ? 18 : 12), set ? 69.6 : 58, 0, true);
      const on = p.wear?.crown ? crownSpot(set ?? p.hero, step, side === "l", px, py - (set ? 18 : 12), set ? 69.6 : 58, 0, CROWN_SIZE[0]) : null;
      if (on) stand(SPRITES.get(`wb:crown${turned}`), py + 0.01, on.x, on.y, CROWN_SIZE[0]);
    }
    if (p.wear?.pet) companion(fx, `partner ${i}`, p.wear.pet, px, py, p.face, t, now);
  }
  k.glow.setShader(null);
  // guildmates' ghosts: their own run of today, see-through, with a soft halo in their class colour
  for (const g of session.ghosts) {
    const gx = g.run.x / SUB, gy = g.run.y / SUB;
    if (!onScreen(gx, gy, 60) || !g.alive) continue;
    const def = HEROES.find((h) => h.id === g.hero)!;
    radial(canvas, k.glow, gx, gy, 34, [col(def.color, 0.28), col(def.color, 0)], null);
    const side = Math.cos((g.run.face / 64) * Math.PI * 2) < -0.05 ? "l" : "r";
    ghosts.fit(`hero:${g.hero}:${side}${g.run.moving ? frameOf(t, 9, 4) : 0}`, gx, gy - 10, 48);
  }
  k.glow.setShader(null);
  ghosts.draw(canvas, images, k.ghost, k.sampling);

  // a hunter's wolf, in a green glow of its own so nobody takes it for a foe
  for (const h of POWERED) {
    if (h.hero !== "hunter" || !holds(h, "loyal_wolf")) continue;
    const p = h.pow, seen = h.me ? fx.wolfAt(p.wx / SUB, p.wy / SUB, ease) : { x: p.wx / SUB, y: p.wy / SUB }, side = p.wvx < 0 ? "l" : "r", biting = p.bite > 5;
    if (!onScreen(seen.x, seen.y, 60)) continue;
    radial(canvas, k.glow, seen.x, seen.y + 6, 40, [c4(0.55, 1, 0.4, 0.6), c4(0.3, 0.9, 0.2, 0)], null); k.glow.setShader(null);
    stand(SPRITES.get(`m:meadow_wolf:${side}${biting ? "a" : frameOf(t, 9, 2)}`) ?? SPRITES.get(`shot:hunting_spirits:${side}${frameOf(t, 9, 2)}`), seen.y, seen.x, seen.y - 10, 62, biting ? (side === "r" ? 0.12 : -0.12) : 0);
  }
  corpses.draw(canvas, images, k.plain, k.sampling, BlendMode.Modulate);
  corpseFlash.draw(canvas, images, k.plain, k.sampling, BlendMode.SrcIn);
  hands.draw(canvas, images, k.plain, k.sampling, BlendMode.Modulate);
  items.sort((a, b) => a.y - b.y);
  const bodies = batch(), flashes = batch(), outlines = batch();
  const white = c4(1, 1, 1, 0.92), red = c4(1, 0.25, 0.2, 0.75);
  // readability: every monster sits on a dark rim (an elite on a pulsing gold one), so painted foes never melt into the floor
  const rim = c4(0.03, 0.02, 0.02, 0.9), eliteRim = c4(1, 0.78, 0.3, 0.65 + 0.25 * Math.sin(t * 6));
  for (const it of items) if (it.rim && it.sprite) outlines.fit(it.sprite, it.x, it.dy + 1, it.units * (it.rim === 2 ? 1.13 : 1.08), it.a, it.rim === 2 ? eliteRim : rim);
  outlines.draw(canvas, images, k.plain, k.sampling, BlendMode.SrcIn);
  for (const it of items) {
    if (!it.sprite) continue;
    bodies.fit(it.sprite, it.x, it.dy, it.units, it.a);
    if (it.flash) flashes.fit(it.sprite, it.x, it.dy, it.units, it.a, it.tint ?? (it.hero ? red : white));
  }
  // chests where an elite fell (or a shrine gave one): closed with a bounce, bursting open, open, gone; and the level-up burst behind the hero
  const chests = batch();
  for (const c of fx.chests) {
    if (!hasSprite("obj:chest") || !onScreen(c.x, c.y, 60)) continue;
    const age = now - c.at, bounce = age < 150 ? 0.7 + 0.3 * Math.sin((age / 150) * Math.PI * 0.5) + 0.12 * Math.sin((age / 150) * Math.PI) : 1;
    const key = age < 150 ? "obj:chest" : age < 350 && hasSprite("obj:chest_opening") ? "obj:chest_opening" : hasSprite("obj:chest_open") ? "obj:chest_open" : "obj:chest";
    chests.fit(key, c.x, c.y - 16, 60 * bounce, 0, c4(1, 1, 1, age > CHEST_MS - 400 ? Math.max(0, (CHEST_MS - age) / 400) : 1));
  }
  if (hasSprite("fx:levelup")) for (const e of run.effects) if (e.k === "levelup" && e.ttl > 15) {
    const life = (e.ttl - 15) / 15;
    chests.fit("fx:levelup", heroX, heroY - 10, 150 - 60 * life, 0, c4(1, 1, 1, Math.min(1, life * 1.8)));
  }
  chests.draw(canvas, images, k.plain, k.sampling, BlendMode.Modulate);
  bodies.draw(canvas, images, k.plain, k.sampling);
  flashes.draw(canvas, images, k.plain, k.sampling, BlendMode.SrcIn);
  // glints on the crown's stones, more and larger at the PULL
  if (crownX !== null) {
    const glints = batch();
    for (let i = 0; i < 3; i++) {
      const p = t * 0.8 + i / 3, u = p % 1, n = Math.floor(p) * 3 + i, s = Math.sin(u * Math.PI) ** 2 * (4 + 8 * flare);
      if (s > 0.8) glints.fit("fx:star", crownX + Math.sin(n * 2.4) * 8, crownY + Math.cos(n * 3.7) * 4, s, 0, c4(1, 0.96, 0.8, 0.9));
    }
    glints.draw(canvas, images, k.add, k.sampling, BlendMode.Modulate);
  }
  if (run.pow) drawBindings(canvas, k, images, run, fx, onScreen, t, lowEnd);
  // choosing a card behind a shield (a party of real players): the hero stands in a bubble that thins as it takes
  // harm, clear enough to see through where five stand together
  const guards = batch(), bubbleOn = (x: number, y: number, left: number, mine = false) => {
    const beat = 0.5 + 0.5 * Math.sin(t * 9);
    if (!guards.fit("fx:bubble", x, y - 12, 74 + 2 * beat, 0, c4(0.6, 0.88, 1, (mine ? 0.32 : 0.2) + 0.28 * left + 0.08 * beat))) {
      softStroke(k.glowStroke, 0.45, 0.8, 1, 0.35 + 0.5 * left, 5, (p) => canvas.drawCircle(x, y - 12, 34 + beat, p));
    }
  };
  if (session.partners.length) {
    if (run.alive && run.guard) bubbleOn(heroX, heroY, guardOf(run), true);
    for (const p of session.partners) if (p.alive && p.guard) { const [px, py] = partnerAt(p); if (onScreen(px, py, 60)) bubbleOn(px, py, p.guard); }
    guards.draw(canvas, images, k.plain, k.sampling, BlendMode.Modulate);
  }
  // the shielded boss inside its painted bubble
  const shielded = run.wards && hasSprite("fx:bubble") ? run.monsters.find((m) => m.boss) : undefined;
  if (shielded) {
    const bubble = batch(), at = fx.shown.get(shielded.id), br = shielded.r / SUB;
    bubble.fit("fx:bubble", at?.x ?? shielded.x / SUB, (at?.y ?? shielded.y / SUB) - br * 0.4, br * 3.6 * (1 + 0.02 * Math.sin(t * 5)), 0, c4(1, 1, 1, 0.75 + 0.15 * Math.sin(t * 5)));
    bubble.draw(canvas, images, k.plain, k.sampling, BlendMode.Modulate);
  }

  // elite and boss health under them
  for (const m of run.monsters) {
    if (!m.elite || m.boss) continue;
    const x = m.x / SUB, y = m.y / SUB + m.r / SUB + 8;
    if (!onScreen(x, y)) continue;
    bar(canvas, k.fill, x - 24, y, 48, 5, m.hp / m.maxHp, c4(0.9, 0.3, 0.25, 1));
  }

  // ---- in the air: shots, hazards, orbit shards, swings, chains ----
  const air = batch(), trail = batch();
  for (const s of everyShot) {
    if (s.ground) continue;
    const x = (s.x + s.vx * alpha) / SUB, y = (s.y + s.vy * alpha) / SUB;
    if (!onScreen(x, y, 40)) continue;
    const id = ALL_WEAPONS[s.w]!.id;
    const a = Math.atan2(s.vy, s.vx) + (id === "chain_spark" ? t * 10 : 0);
    const size = Math.max(32, (s.r / SUB) * (id === "bone_spear" ? 3.4 : 3.1));
    // a fading trail of the spell's own colour behind it (two steps back along its flight), skipped on a struggling phone
    if (!lowEnd) {
      const tc = TRAIL[id] ?? TRAIL.ember_bolt!;
      for (let i = 1; i <= 3; i++) trail.fit("fx:dot", x - (s.vx / SUB) * i * 0.55, y - (s.vy / SUB) * i * 0.55, size * (1 - i * 0.2), 0, c4(tc[0], tc[1], tc[2], 0.5 - i * 0.13));
    }
    // the arsenal: the glaive spins; a spirit is a wolf running in its own glow (mirrored for the way left, so it is never upside down)
    if (s.a?.k === "glaive") air.fit(hasSprite("shot:rime_glaive") ? "shot:rime_glaive" : "shot:cleave", x, y, size * 1.1, t * 22 + s.w);
    else if (s.a?.k === "spirit") {
      const left = s.vx < 0, wolf = `shot:hunting_spirits:${left ? "l" : "r"}${Math.floor(t * 9 + s.x) & 1}`;
      if (hasSprite(wolf)) { trail.fit("fx:dot", x, y, size * 1.5, 0, c4(0.45, 1, 0.75, 0.45)); air.fit(wolf, x, y, Math.max(40, size * 1.25), left ? a + Math.PI : a); }
      else { trail.fit("fx:dot", x, y, size * 1.5, 0, c4(0.45, 1, 0.75, 0.7)); trail.fit("fx:dot", x, y, size * 0.6, 0, c4(1, 1, 1, 0.9)); }
    }
    else air.fit(`shot:${id}`, x, y, size, a);
  }
  for (const h of run.hazards) {
    if (h.slow) continue;
    const x = (h.x + h.vx * alpha) / SUB, y = (h.y + h.vy * alpha) / SUB;
    if (!onScreen(x, y, 60)) continue;
    const a = h.vx || h.vy ? Math.atan2(h.vy, h.vx) : t * 3;
    if (h.delay > 0) continue;
    // readability: whatever hurts the hero glows hot red under it, so an enemy shot never reads as one of my spells
    radial(canvas, k.glow, x, y, Math.max(20, (h.r / SUB) * 2.6), [c4(1, 0.18, 0.1, 0.55), c4(1, 0.1, 0.05, 0)], null);
    air.fit(`hz:${h.k}`, x, y, Math.max(26, (h.r / SUB) * 2.6), a);
  }
  k.glow.setShader(null);
  const orbit = run.weapons.find((w) => w.id === "frost_orbit");
  if (orbit) {
    const st = weaponStats("frost_orbit", orbit.level, orbit.awake);
    const radius = (st.area * AREA_PCT(run)) / 100;
    const tick = run.tick + alpha;
    for (let i = 0; i < st.count; i++) {
      const a = ((tick * 2 + (64 * i) / st.count) / 64) * Math.PI * 2;
      const ox = heroX + Math.cos(a) * radius, oy = heroY + Math.sin(a) * radius;
      if (!lowEnd) for (let j = 1; j <= 3; j++) { const b = a - j * 0.16; trail.fit("fx:dot", heroX + Math.cos(b) * radius, heroY + Math.sin(b) * radius, 30 - j * 5, 0, c4(0.55, 0.9, 1, 0.45 - j * 0.12)); }
      air.fit("shot:frost_orbit", ox, oy, 36, a * 2);
    }
  }
  trail.draw(canvas, images, k.add, k.sampling, BlendMode.Modulate);
  air.draw(canvas, images, k.plain, k.sampling);

  const swings = batch();
  for (const e of run.effects) {
    if (e.k === "swing") {
      const r = e.r / SUB, life = e.ttl / 8;
      const spin = e.d === -2; // a warrior's Full Circle: a ring of golden steel
      const color = spin ? c4(1, 0.78, 0.3, Math.min(1, life * 1.4)) : c4(0.75, 0.88, 1, Math.min(1, life * 1.4));
      // a partner's swing is drawn where they stood (mine follows my hero between steps)
      const far = session.partners.length > 0 && Math.abs(e.x / SUB - heroX) + Math.abs(e.y / SUB - heroY) > 24;
      const sx0 = far ? e.x / SUB : heroX, sy0 = far ? e.y / SUB : heroY;
      // four arcs lie on top of each other: together no brighter than one, so the hero stays visible inside
      if (e.d < 0) color[3] = Math.min(spin ? 0.6 : 0.34, life * (spin ? 0.8 : 0.45));
      if (e.d < 0) for (let q = 0; q < 4; q++) swings.fit("fx:arc", sx0, sy0, r * 2, q * Math.PI / 2 + (1 - life) * 2, color);
      else swings.fit("fx:arc", sx0 + Math.cos((e.d / 64) * Math.PI * 2) * r * 0.45, sy0 + Math.sin((e.d / 64) * Math.PI * 2) * r * 0.45, r * 1.9 * (1.1 - life * 0.25), (e.d / 64) * Math.PI * 2 + Math.PI / 2, color);
    } else if (e.k === "chest" || (e.k === "levelup" && !hasSprite("fx:levelup"))) {
      swings.fit("fx:dot", e.x / SUB, e.y / SUB, 80 + (30 - e.ttl) * 4, 0, c4(1, 0.85, 0.4, e.ttl / 30));
    }
  }
  for (const m of fx.marks) drawMark(swings, heft, m, now);
  swings.draw(canvas, images, k.add, k.sampling, BlendMode.Modulate);
  for (const e of run.effects) {
    if (e.k !== "chain" || !e.pts) continue;
    const path = Skia.PathBuilder.Make();
    for (let i = 0; i < e.pts.length; i += 2) {
      const x = e.pts[i]! / SUB, y = e.pts[i + 1]! / SUB;
      if (i === 0) path.moveTo(heroX, heroY);
      else {
        const px = e.pts[i - 2]! / SUB, py = e.pts[i - 1]! / SUB;
        for (let j = 1; j <= 3; j++) path.lineTo(lerp(px, x, j / 4) + (Math.random() - 0.5) * 14, lerp(py, y, j / 4) + (Math.random() - 0.5) * 14);
        path.lineTo(x, y);
      }
    }
    const built = path.detach();
    softStroke(k.glowStroke, 0.5, 0.75, 1, e.ttl / 6, 9, (p) => canvas.drawPath(built, p));
    k.stroke.setColor(c4(1, 1, 1, e.ttl / 6)); k.stroke.setStrokeWidth(2.5);
    canvas.drawPath(built, k.stroke);
  }
  // the arsenal's storm totems: a jagged bolt from the totem's orb to each monster it strikes
  for (const e of run.effects) {
    if (e.k !== "zap" || !e.pts || e.pts.length < 4) continue;
    const ox = e.pts[0]! / SUB, oy = e.pts[1]! / SUB - 36;
    if (!onScreen(ox, oy, 260)) continue;
    const path = Skia.PathBuilder.Make();
    for (let i = 2; i + 1 < e.pts.length; i += 2) {
      const x = e.pts[i]! / SUB, y = e.pts[i + 1]! / SUB - 8;
      path.moveTo(ox, oy);
      for (let j = 1; j <= 3; j++) path.lineTo(lerp(ox, x, j / 4) + (Math.random() - 0.5) * 16, lerp(oy, y, j / 4) + (Math.random() - 0.5) * 16);
      path.lineTo(x, y);
    }
    const built = path.detach();
    softStroke(k.glowStroke, 0.55, 0.7, 1, e.ttl / 6, 8, (p) => canvas.drawPath(built, p));
    k.stroke.setColor(c4(1, 1, 1, e.ttl / 6)); k.stroke.setStrokeWidth(2.2);
    canvas.drawPath(built, k.stroke);
  }

  if (run.pow) drawPowersAbove(canvas, k, images, run, fx, t, alpha);

  // ---- particles ----
  const pAdd = batch(), pNorm = batch();
  for (const p of fx.particles) {
    if (!onScreen(p.x, p.y, 40)) continue;
    const life = p.life / p.max, size = p.size * (1 + p.grow * (1 - life));
    const a = p.align ? Math.atan2(p.vy, p.vx) : p.rot;
    const c = p.color;
    const color = c4(c[0], c[1], c[2], c[3] * Math.min(1, life * 1.6));
    (p.additive ? pAdd : pNorm).fit(p.sprite, p.x, p.y, size, a, color);
  }
  pNorm.draw(canvas, images, k.plain, k.sampling, BlendMode.Modulate);
  pAdd.draw(canvas, images, k.add, k.sampling, BlendMode.Modulate);

  // ---- loot beams: a column of light where an elite (epic purple) or the boss (legendary orange) fell ----
  fx.beams = fx.beams.filter((b) => now - b.at < 2400);
  for (const b of fx.beams) {
    if (!onScreen(b.x, b.y, 300)) continue;
    const age = (now - b.at) / 2400, a = age < 0.1 ? age * 10 : 1 - (age - 0.1) / 0.9;
    const wob = 1 + 0.12 * Math.sin(t * 14);
    const [r, g, bl] = b.color;
    k.glow.setShader(Skia.Shader.MakeLinearGradient(Skia.Point(b.x, b.y - 260), Skia.Point(b.x, b.y), [c4(r, g, bl, 0), c4(r, g, bl, 0.55 * a), c4(1, 1, 1, 0.8 * a)], [0, 0.75, 1], TileMode.Clamp));
    canvas.drawRect(Skia.XYWHRect(b.x - 12 * wob, b.y - 260, 24 * wob, 260), k.glow);
    radial(canvas, k.glow, b.x, b.y, 46 * wob, [c4(r, g, bl, 0.6 * a), c4(r, g, bl, 0)], null);
  }
  k.glow.setShader(null);

  // ---- light over everything, lighter: monsters in the dark stay readable (a dark crypt keeps a little mood, a sunny vale none) ----
  // (fog: much more over the units too, so a monster out of the hero's light is a shape in the mist until it comes close)
  const over = fog ? 0.72 : dark * 0.22;
  if (over > 0.02) darkness(over);

  // shrines (solo campaign), over the light so fog and night never hide them: a pillar of their colour while they stand, fading in its last five seconds, and an arrow when off screen
  const altars = batch(), altar = (key: string, x: number, y: number, a: number) => altars.fit(key, x, y - 34, 84, 0, c4(1, 1, 1, a));
  // one just used: its light gone out, fading
  for (const s of fx.spent) { const age = (now - s.at) / SPENT_MS; if (onScreen(s.x, s.y, 100)) altar("obj:shrine_spent", s.x, s.y, Math.min(1, (1 - age) * 2)); }
  for (const sh of run.shrines ?? []) {
    if (sh.got || run.tick < sh.at || run.tick >= sh.at + SHRINE_LIFE) continue;
    const [r, g, b] = SHRINE_RGB[sh.k], x = sh.x / SUB, y = sh.y / SUB;
    const left = sh.at + SHRINE_LIFE - run.tick, fade = Math.min(1, left / (5 * STEPS_PER_SECOND)) * (left < 5 * STEPS_PER_SECOND ? 0.6 + 0.4 * Math.sin(t * 14) : 1);
    if (onScreen(x, y, 300)) {
      const painted = hasSprite(`obj:shrine_${sh.k}`), bw = painted ? 10 : 18;
      radial(canvas, k.glow, x, y, 70, [c4(r, g, b, 0.5 * fade), c4(r, g, b, 0)], null);
      k.glow.setShader(Skia.Shader.MakeLinearGradient(Skia.Point(x, y - 240), Skia.Point(x, y), [c4(r, g, b, 0), c4(r, g, b, 0.45 * fade), c4(1, 1, 1, 0.75 * fade)], [0, 0.8, 1], TileMode.Clamp));
      canvas.drawRect(Skia.XYWHRect(x - bw / 2, y - 240, bw, 240), k.glow);
      k.glow.setShader(null);
      k.stroke.setColor(c4(r, g, b, 0.8 * fade)); k.stroke.setStrokeWidth(3);
      canvas.drawCircle(x, y, 40 + 6 * Math.sin(t * 4), k.stroke);
      if (painted) altar(`obj:shrine_${sh.k}`, x, y, fade);
      else {
        k.fill.setColor(c4(Math.min(1, r + 0.3), Math.min(1, g + 0.3), Math.min(1, b + 0.3), 0.95 * fade));
        canvas.drawCircle(x, y - 28 - 5 * Math.sin(t * 3), 9, k.fill);
      }
    }
    if (run.alive && !onScreen(x, y, -20)) {
      const ang = Math.atan2(y - heroY, x - heroX), ax = heroX + Math.cos(ang) * 74, ay = heroY - 10 + Math.sin(ang) * 74;
      drawArrow(canvas, k, images, ax, ay, ang, 0.9, c4(r, g, b, 0.95 * fade));
    }
  }
  altars.draw(canvas, images, k.plain, k.sampling, BlendMode.Modulate);
  // a shrine's deal on the hero: a ring of its colour under the feet while it lasts
  if (run.boon && run.tick < run.boon.until) {
    const [r, g, b] = SHRINE_RGB[run.boon.k];
    radial(canvas, k.glow, heroX, heroY + 4, 46, [c4(r, g, b, 0.38 + 0.1 * Math.sin(t * 6)), c4(r, g, b, 0)], null);
    k.glow.setShader(null);
  }


  // warm torch glow and the torches themselves
  const torches = batch();
  for (const tc of run.torches) {
    const x = tc.x / SUB, y = tc.y / SUB;
    if (!onScreen(x, y, 200)) continue;
    radial(canvas, k.glow, x, y, 110 * flicker, [c4(1, 0.6, 0.25, 0.28), c4(1, 0.5, 0.2, 0)], null);
    torches.fit("env:sconce", x, y + 6, 26);
    torches.fit(`env:flame${frameOf(t, 10, 4, x)}`, x, y - 6, 26);
  }
  k.glow.setShader(null);
  torches.draw(canvas, images, k.plain, k.sampling);

  // ---- damage numbers, above the light ----
  const nums = batch();
  for (const f of fx.floaters) {
    if (!onScreen(f.x, f.y)) continue;
    const life = f.life / f.max, pop = life > 0.75 ? 1 + (life - 0.75) * (f.big ? 4.4 : 3) : 1;
    const text = digitsOf(f.value), h = (f.big ? 18 : 12) * pop, w = h * 0.62;
    const c = f.color, color = c4(c[0], c[1], c[2], Math.min(1, life * 2.2));
    for (let i = 0; i < text.length; i++) nums.fit(text[i]!, f.x + (i - (text.length - 1) / 2) * w, f.y, h, 0, color);
  }
  nums.draw(canvas, images, k.plain, k.sampling, BlendMode.Modulate);

  for (const p of session.partners) {
    const [px, py] = partnerAt(p);
    if (!onScreen(px, py, 40)) continue;
    if (p.alive) bar(canvas, k.fill, px - 20, py + 20, 40, 4, p.hp / p.maxHp, c4(0.4, 0.75, 0.95, 1));
    else if (p.raise > 0) bar(canvas, k.fill, px - 20, py + 16, 40, 5, p.raise, c4(1, 0.85, 0.4, 1));
  }
  // the hero's health just under the hero
  bar(canvas, k.fill, heroX - 22, heroY + 20, 44, 5, run.hp / run.maxHp, run.hp / run.maxHp < 0.3 ? c4(1, 0.25 + 0.2 * Math.sin(t * 12), 0.2, 1) : c4(0.45, 0.85, 0.4, 1));
  canvas.restore();

  // ---- screen space ----
  if (fx.hurt > 0.01) {
    k.fill.setShader(Skia.Shader.MakeRadialGradient(Skia.Point(view.width / 2, view.height / 2), Math.max(view.width, view.height) * 0.75, [c4(0.8, 0, 0, 0), c4(0.8, 0.05, 0.02, (fx.calm ? 0.3 : 0.55) * fx.hurt)], [0.55, 1], TileMode.Clamp));
    canvas.drawRect(Skia.XYWHRect(0, 0, view.width, view.height), k.fill);
    k.fill.setShader(null);
  }
  if (run.hp / run.maxHp < 0.3 && run.phase === "play") {
    const beat = 0.5 + 0.5 * Math.sin(t * 7);
    k.fill.setShader(Skia.Shader.MakeRadialGradient(Skia.Point(view.width / 2, view.height / 2), Math.max(view.width, view.height) * 0.8, [c4(0.6, 0, 0, 0), c4(0.6, 0, 0, 0.25 * beat)], [0.6, 1], TileMode.Clamp));
    canvas.drawRect(Skia.XYWHRect(0, 0, view.width, view.height), k.fill);
    k.fill.setShader(null);
  }
  if (fx.glow > 0.01) {
    k.glow.setShader(Skia.Shader.MakeRadialGradient(Skia.Point(view.width / 2, view.height / 2), Math.max(view.width, view.height) * 0.7, [c4(1, 0.8, 0.3, 0), c4(1, 0.75, 0.3, (fx.calm ? 0.12 : 0.35) * fx.glow)], [0.5, 1], TileMode.Clamp));
    canvas.drawRect(Skia.XYWHRect(0, 0, view.width, view.height), k.glow);
    k.glow.setShader(null);
  }
  // experience along the top edge: eased, with a bright tip, and a shimmer once the next card is close
  const xp = run.xpNext > 0 ? Math.min(1, run.xp / run.xpNext) : 0;
  if (xp < fx.xpShown - 0.02) fx.xpShown = 0; // a level-up empties it
  fx.xpShown += (xp - fx.xpShown) * 0.2;
  // (a one-minute fight shows it under my Health instead, to keep its top bar to two lines)
  if (!run.blitz) {
    // a full-width framed bar under the status bar: the genre's main clock of progress, so it reads at a glance
    const xpX = 8, xpY = view.top + 3, xpFull = view.width - 16, xpH = 11, xpW = xpFull * fx.xpShown;
    k.fill.setColor(c4(0, 0, 0, 0.7));
    canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(xpX - 2, xpY - 2, xpFull + 4, xpH + 4), 7, 7), k.fill);
    k.stroke.setColor(c4(0.84, 0.68, 0.34, 0.85)); k.stroke.setStrokeWidth(1.5);
    canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(xpX - 2, xpY - 2, xpFull + 4, xpH + 4), 7, 7), k.stroke);
    if (xpW > 1) {
      k.fill.setShader(once(k, `xp:${view.width}`, () => Skia.Shader.MakeLinearGradient(Skia.Point(xpX, 0), Skia.Point(xpX + xpFull, 0), [col("#2f7fe0"), col("#5cc8ff"), col("#b8f0ff")], null, TileMode.Clamp)));
      canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(xpX, xpY, xpW, xpH), 5, 5), k.fill);
      k.fill.setShader(null);
      k.fill.setColor(c4(1, 1, 1, 0.28));
      canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(xpX + 2, xpY + 1.5, Math.max(0, xpW - 4), 3), 1.5, 1.5), k.fill);
      k.glow.setColor(c4(0.85, 0.97, 1, 0.9));
      canvas.drawCircle(xpX + xpW, xpY + xpH / 2, 6, k.glow);
    }
    if (fx.xpShown > 0.85 && run.phase === "play") {
      k.glow.setColor(c4(0.7, 0.92, 1, 0.18 + 0.16 * Math.sin(t * 9)));
      canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(xpX, xpY, xpW, xpH), 5, 5), k.glow);
    }
  }
  // the boss's Health is on the target frame (GameScreen), the MMO way
  // the stick where the finger is
  if (stick.active) {
    k.fill.setColor(c4(1, 1, 1, 0.08));
    canvas.drawCircle(stick.baseX, stick.baseY, STICK_RADIUS, k.fill);
    k.stroke.setColor(c4(1, 1, 1, 0.22)); k.stroke.setStrokeWidth(2);
    canvas.drawCircle(stick.baseX, stick.baseY, STICK_RADIUS, k.stroke);
    const dx = stick.x - stick.baseX, dy = stick.y - stick.baseY, d = Math.hypot(dx, dy), m = Math.min(1, STICK_RADIUS / Math.max(1, d));
    k.fill.setColor(c4(0.84, 0.68, 0.34, 0.55));
    canvas.drawCircle(stick.baseX + dx * m, stick.baseY + dy * m, 24, k.fill);
  }
}

/** The mark a hero's own weapon leaves where it strikes (heft.ts): each its own, gone in a fifth of a second. */
function drawMark(out: Batch, h: Heft, m: Fx["marks"][number], now: number): void {
  const p = (now - m.at) / MARK_MS;
  if (p < 0 || p >= 1) return;
  const [cr, cg, cb] = h.color, [er, eg, eb] = h.edge, fade = 1 - p * p, cx = Math.cos(m.dir), cy = Math.sin(m.dir);
  const arc = (d: number, turn: number, units: number, bright: number, edge = false) => out.fit("fx:arc", m.x + cx * d, m.y + cy * d, units, m.dir + Math.PI / 2 + turn,
    edge ? c4(er, eg, eb, bright * fade) : c4(cr, cg, cb, bright * fade));
  switch (h.mark) {
    case "cut": // a heavy cut that sweeps from one side to the other, each time the other way
      { const way = m.turn % 2 ? 1 : -1, sweep = way * (0.9 - 1.5 * p); arc(h.size * 0.24, sweep, h.size, 0.85); arc(h.size * 0.2, sweep * 0.8, h.size * 0.78, 0.7, true); }
      break;
    case "cross": // two thin cuts, one after the other
      if (p < 0.7) arc(16, 0.75, h.size * (0.8 + 0.3 * p), 0.9);
      if (p > 0.25) arc(20, -0.75, h.size * (0.8 + 0.3 * p), 0.9, true);
      break;
    case "claws": // three marks side by side
      for (let i = -1; i <= 1; i++) out.fit("fx:arc", m.x + cx * 30 - cy * i * 15, m.y + cy * 30 + cx * i * 15, h.size * (0.75 + 0.3 * p), m.dir + Math.PI / 2 + 0.5 - p, i ? c4(cr, cg, cb, 0.8 * fade) : c4(er, eg, eb, 0.9 * fade));
      break;
    case "flash": // light at the hand
      out.fit("fx:dot", m.x + cx * 26, m.y + cy * 26, h.size * (0.7 + 0.8 * p), 0, c4(cr, cg, cb, 0.85 * fade));
      out.fit("fx:dot", m.x + cx * 26, m.y + cy * 26, h.size * 0.4 * (1 - p), 0, c4(er, eg, eb, fade));
      break;
    case "ring": // a ring of light opening
      out.fit("fx:ring", m.x, m.y + 8, h.size * (0.35 + 0.75 * p), 0, c4(cr, cg, cb, 0.8 * fade));
      out.fit("fx:dot", m.x, m.y, h.size * 0.5, 0, c4(er, eg, eb, 0.4 * (1 - p)));
      break;
    case "curse": // a ring that closes in on the hand
      out.fit("fx:ring", m.x, m.y + 8, h.size * (1.05 - 0.8 * p), 0, c4(er, eg, eb, 0.75 * Math.min(1, p * 3) * fade));
      out.fit("fx:dot", m.x, m.y, h.size * 0.45 * p + 10, 0, c4(cr, cg, cb, 0.6 * fade));
  }
}

function bar(canvas: SkCanvas, paint: SkPaint, x: number, y: number, w: number, h: number, value: number, color: SkColor, frame = false): void {
  paint.setShader(null);
  paint.setColor(c4(0, 0, 0, 0.65));
  canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(x - 1, y - 1, w + 2, h + 2), h / 2 + 1, h / 2 + 1), paint);
  paint.setColor(color);
  const v = Math.max(0, Math.min(1, value));
  if (v > 0) canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(x, y, w * v, h), h / 2, h / 2), paint);
  if (frame) {
    paint.setColor(c4(1, 1, 1, 0.18));
    canvas.drawRect(Skia.XYWHRect(x + h / 2, y + 1, Math.max(0, w * v - h), h * 0.3), paint);
  }
}
