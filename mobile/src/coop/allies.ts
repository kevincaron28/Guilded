// Trash Pull 1.2 "Full Party" (roadmap doc, 22 December 2026): AI allies fill the empty seats, so one player can run any
// dungeon or raid without waiting for friends. The party run is the same engine party as online co-op (play/engine.ts), but
// stepped on this phone alone: my stick from the screen, each ally's stick from allyInput below. Allies never touch the
// daily crypt or any board, and their own loot rolls are never kept: only my hero's.
import { ARENA, HEROES, SUB, STEPS_PER_SECOND, dirOf, featDef, isBear, powerOf, stepParty, viewAs, type HeroId, type Offer, type PartyInput, type PartyRun, type Role } from "../play/engine";
import { eventsOf, snapshot } from "../play/events";
import { Session, STEP_MS, type Advance, type Partner } from "../play/session";
import { CardPace } from "./cardPace";
import { partyRun, wornBy, type Seat } from "./party";
import { HERO_LOOK } from "../play/looks";

/** Seats a party of this many heroes (me included) for a dungeon or a raid. */
export const ALLY_PARTY = { dungeon: 3, raid: 5 } as const;

/** The roles a party wants first: a tank, a healer, then damage. */
const WANT: Role[] = ["tank", "healer", "damage", "damage", "damage"];

const roleOf = (id: HeroId): Role => HEROES.find((h) => h.id === id)!.role;

/** Allies for my hero: the roles the party lacks, one class each (never two of the same class), the first class of each role. */
export function allyHeroes(mine: HeroId, size: number): HeroId[] {
  const taken = new Set<HeroId>([mine]);
  const need = [...WANT];
  need.splice(need.indexOf(roleOf(mine)), 1);
  const out: HeroId[] = [];
  for (const role of need) {
    if (out.length >= size - 1) break;
    const pick = HEROES.find((h) => h.role === role && !taken.has(h.id));
    if (!pick) continue;
    taken.add(pick.id); out.push(pick.id);
  }
  return out;
}

/** My seat and my allies' seats: each ally is my own hero's level and gear on another class, with my Hall and renown. */
export function allySeats(me: Seat, size: number, allyName: (hero: HeroId) => string): Seat[] {
  // everyone here is on this phone, so the whole party knows this version's cards
  const account: NonNullable<Seat["account"]> = { hall: {}, renown: 0, ...me.account, held: true };
  return [{ ...me, account }, ...allyHeroes(me.hero, size).map((hero): Seat => ({ name: allyName(hero), hero, save: JSON.parse(JSON.stringify(me.save)) as Seat["save"], account: { ...account, wear: {} } }))];
}

/** How an ally of each role plays (in units, not steps of the engine): how close it lets monsters come, and how far from the
 * leader it takes its place. A tank goes and stands in front, a healer stays close, the others hold the sides. */
const PLAY: Record<Role, { danger: number; post: number }> = { tank: { danger: 48, post: 85 }, healer: { danger: 78, post: 75 }, damage: { danger: 74, post: 115 } };
/** Room every hero keeps to the others, how far an ally strays from the leader before that counts more than anything calm, and how far it fetches a shard. */
const ROOM = 78, LEASH = 190, SHARD_REACH = 170;
/** How far ahead (in steps) an ally looks before it chooses its way. */
const LOOK = [7, 16] as const;
/** An ally chooses its way once in this many steps. */
const THINK = 3;
/** Standing still, then the sixteen ways of the stick. */
const WAYS: readonly (readonly [number, number])[] = [[0, 0], ...Array.from({ length: 16 }, (_, k) => [Math.cos((k * Math.PI) / 8), Math.sin((k * Math.PI) / 8)] as const)];
const dist = (x: number, y: number): number => Math.sqrt(x * x + y * y);

/** The stick (1-16) closest to a direction, or 0 for none. */
export function stickToward(dx: number, dy: number): number {
  if (dx === 0 && dy === 0) return 0;
  return ((Math.round(dirOf(dx, dy) / 4) % 16) + 16) % 16 + 1;
}

/** An ally's card: its class's signature first (engine POWERS), then a rare card, then one that raises a weapon it already holds, then the first. */
export function allyPick(offers: readonly Offer[], held: readonly { id: string }[]): number {
  if (!offers.length) return -1;
  const own = offers.findIndex((o) => o.kind === "feat" && powerOf(featDef(o.id)!.hero).id === o.id);
  if (own >= 0) return own;
  const rare = offers.findIndex((o) => o.rare);
  if (rare >= 0) return rare;
  const up = offers.findIndex((o) => o.kind === "weapon" && held.some((w) => w.id === o.id));
  return up >= 0 ? up : 0;
}

/** An ally's own place around the leader: the tank between the leader and the nearest monsters, the others each on a side of
 * their own, evenly round, so no two of them ever want the same spot. */
export function allyPost(party: PartyRun, i: number): { x: number; y: number } {
  const leader = party.members[0]!, role = roleOf(party.members[i]!.hero), away = PLAY[role].post * SUB;
  let angle = ((i - 1) / Math.max(1, party.members.length - 1) + 1 / 8) * 2 * Math.PI;
  if (role === "tank") {
    // the middle of what comes at the leader, the nearest counting most
    let tx = 0, ty = 0;
    for (const mo of party.run.monsters) {
      if (mo.dead) continue;
      const dx = mo.x - leader.x, dy = mo.y - leader.y, d = dist(dx, dy) + 1;
      if (d < 420 * SUB) { const w = (420 * SUB - d) / d; tx += dx * w; ty += dy * w; }
    }
    if (tx || ty) angle = Math.atan2(ty, tx);
  }
  const edge = 40 * SUB, inside = (v: number) => Math.max(edge, Math.min(ARENA - edge, v));
  return { x: inside(leader.x + Math.cos(angle) * away), y: inside(leader.y + Math.sin(angle) * away) };
}

/** The one ally who goes to raise a fallen hero: the nearest one still standing (a lower seat when two are as near). */
const rescuer = (party: PartyRun, down: { x: number; y: number }): number => {
  let best = -1, near = Infinity;
  party.members.forEach((p, j) => { const d = (p.x - down.x) ** 2 + (p.y - down.y) ** 2; if (j && p.alive && d < near) { near = d; best = j; } });
  return best;
};

/**
 * One ally's input for the next step, from the run as that ally sees it. It tries standing still and all sixteen ways, looks
 * where each one leaves it in a moment, and takes the best: out of hazards and away from monsters first, then clear of the
 * other heroes, to its own place around the leader, a shard no one else is nearer to, or a fallen partner it is the one to raise.
 */
export function allyInput(party: PartyRun, i: number): PartyInput {
  const m = party.members[i]!;
  if (!m.alive) return { stick: 0, pick: -1 };
  const run = viewAs(party, i);
  // a choice every third step, each ally on a step of its own: a tenth of a second is quick enough, and light on the phone
  if ((run.tick + i) % THINK) return { stick: m.moving ? (m.face >> 2) + 1 : 0, pick: m.offers.length ? allyPick(m.offers, m.weapons) : -1 };
  const pick = m.offers.length ? allyPick(m.offers, m.weapons) : -1;
  // a bear wades in, and nothing touches a rogue in smoke
  const p = m.pow, bold = p && (isBear(run) || run.tick < p.smoke), play = PLAY[roleOf(m.hero)];
  const me = bold ? { ...play, danger: play.danger / 2 } : play, leader = party.members[0]!, speed = (HEROES.find((h) => h.id === m.hero)!.speed * SUB) / STEPS_PER_SECOND;

  // what is close enough to matter
  const sight = (me.danger + 100) * SUB;
  const foes = run.monsters.filter((mo) => !mo.dead && Math.abs(mo.x - m.x) < sight + mo.r && Math.abs(mo.y - m.y) < sight + mo.r);
  const spots = run.hazards.filter((h) => h.k === "breath" || h.k === "soak");
  const burns = run.hazards.filter((h) => h.k !== "breath" && h.k !== "soak" && Math.abs(h.x - m.x) < 260 * SUB + h.r && Math.abs(h.y - m.y) < 260 * SUB + h.r);
  const others = party.members.filter((p, j) => j !== i && p.alive);

  // where it would like to be, and how much
  const post = allyPost(party, i);
  let goal = post, pull = 1;
  const fallen = party.members.filter((p, j) => !p.alive && rescuer(party, p) === i && (j === 0 || dist(p.x - m.x, p.y - m.y) < 420 * SUB))[0];
  const far = dist(leader.x - m.x, leader.y - m.y);
  if (spots.length) {
    // a breath burns everything outside its circle, and a soak is shared by whoever stands in it: go in, each to its own side of the middle
    const spot = spots[0]!, a = (2 * Math.PI * i) / party.members.length, side = Math.max(0, Math.min(spot.r * 0.5, spot.r - 24 * SUB));
    goal = { x: spot.x + Math.cos(a) * side, y: spot.y + Math.sin(a) * side }; pull = 5;
  } else if (fallen) { goal = fallen; pull = 4; }
  else if (leader.alive && far > LEASH * SUB) pull = 3;
  // a paladin fights inside their circle of light while it burns
  else if (p && run.tick < p.groundEnd) { goal = { x: p.gx, y: p.gy }; pull = 1.5; }
  else {
    // the nearest shard that no other ally is nearer to, and that the leader is not about to take
    let near = SHARD_REACH * SUB;
    for (const s of run.shards) {
      const d = dist(s.x - m.x, s.y - m.y);
      if (d < near && !others.some((o) => dist(s.x - o.x, s.y - o.y) < (o === leader ? Math.min(d, 90 * SUB) : d))) { near = d; goal = s; }
    }
  }

  let best = 0, least = Infinity;
  for (let stick = 0; stick <= 16; stick++) {
    const vx = WAYS[stick]![0] * speed, vy = WAYS[stick]![1] * speed;
    let cost = 0;
    for (const steps of LOOK) {
      const x = m.x + vx * steps, y = m.y + vy * steps;
      if (stick && wall(run, x, y)) cost += 12;
      for (const mo of foes) {
        const d = dist(x - mo.x, y - mo.y) - mo.r, reach = me.danger * (mo.boss ? 1.6 : 1) * SUB;
        if (d < reach) { const near = 1 - Math.max(0, d) / reach; cost += (mo.boss || mo.elite ? 6 : 2.4) * near * near; }
      }
      for (const h of burns) {
        // a hazard still to land counts where it will land; one that flies, where it will be
        const t = Math.max(0, steps - h.delay), d = dist(x - h.x - h.vx * t, y - h.y - h.vy * t) - h.r, reach = 34 * SUB;
        if (d < reach) { const near = 1 - Math.max(0, d) / reach; cost += 9 * near * near; }
      }
      // room to the other heroes: a fallen one is stood beside, and in a circle everyone moves closer together
      for (const o of others) {
        const d = dist(x - o.x, y - o.y), room = (spots.length ? 30 : ROOM) * SUB;
        if (d < room) { const near = 1 - d / room; cost += 5 * near * near; }
      }
    }
    // a long way off pulls no harder than a middling one, so fear of a crowd still wins
    const x = m.x + vx * LOOK[1], y = m.y + vy * LOOK[1], left = dist(goal.x - x, goal.y - y);
    cost += (pull * Math.min(left, 260 * SUB)) / (60 * SUB);
    // no reason to move is a reason to stand, and a turn needs one too: no trembling between two ways as good
    // (a rogue's Never Still is lost by standing)
    if (!stick && p && m.hero === "rogue") cost += 0.6;
    if (stick) { cost += 0.12; if (m.moving) { const turn = Math.abs(((stick - 1) * 4 - m.face + 96) % 64 - 32) / 32; cost += 0.35 * turn; } }
    if (cost < least - 1e-9) { least = cost; best = stick; }
  }
  return { stick: best, pick };
}

/** Is a hero standing here inside a wall or outside the arena? */
function wall(run: { blocked: ArrayLike<unknown> }, x: number, y: number): boolean {
  const r = 12 * SUB;
  if (x < r || y < r || x > ARENA - r || y > ARENA - r) return true;
  return [[-r, -r], [r, -r], [-r, r], [r, r]].some(([dx, dy]) => !!run.blocked[(Math.floor((y + dy!) / (64 * SUB))) * 25 + Math.floor((x + dx!) / (64 * SUB))]);
}

/** A party run with AI allies, stepped by this phone's clock. Seat 0 is the player. */
export class AllySession extends Session {
  readonly party: PartyRun;
  readonly me = 0;
  private myPick = -1;
  private readonly pace: CardPace;
  /** The world slows down for the cards: everyone here is on this phone. */
  readonly slowCards = true;
  readonly cardMs = 0;
  readonly alone = true;
  private pickedFrom: string | null = null;
  private prevPartners = new Map<number, [number, number]>();

  constructor(fight: string, seats: Seat[], seed: number, heroic: boolean, heat: Record<string, number>) {
    const party = partyRun(fight, seats, seed, heroic, heat);
    super({ mode: "coop", seed, day: null, hero: seats[0]!.hero, run: viewAs(party, 0) });
    this.party = party; this.pace = new CardPace(party, true);
    HERO_LOOK.wear = wornBy(seats[0]!);
    this.refreshPartners();
  }

  override get playing(): boolean { return this.party.run.phase === "play"; }
  private get over(): boolean { return (this.party.run.phase as string) === "done"; }

  override advance(ms: number, stick: number): Advance {
    const out: Advance = { steps: 0, events: [], checkpoint: false };
    if (this.over) return out;
    this.acc = Math.min(this.acc + Math.max(0, ms), STEP_MS * 4);
    while (this.acc >= STEP_MS && !this.over) {
      this.acc -= STEP_MS;
      this.stepOnce(stick, out);
      out.steps++;
    }
    viewAs(this.party, 0);
    if (!this.party.members[0]!.offers.length) this.pickedFrom = null;
    this.refreshPartners();
    return out;
  }

  private stepOnce(stick: number, out: Advance): void {
    const asked = this.party.members.map((m, i): PartyInput => (i === 0 ? { stick: m.alive ? stick : 0, pick: this.myPick } : allyInput(this.party, i)));
    this.myPick = -1;
    const inputs = this.pace.next(this.party, asked);
    if (!inputs) return;
    const run = viewAs(this.party, 0);
    this.remember();
    this.prevPartners.clear();
    this.party.members.forEach((m, i) => { if (i !== 0) this.prevPartners.set(i, [m.x, m.y]); });
    const before = this.before = snapshot(run, this.before);
    stepParty(this.party, inputs);
    viewAs(this.party, 0);
    for (const e of eventsOf(before, this.run)) out.events.push(e);
  }

  private refreshPartners(): void {
    this.partners = this.party.members.flatMap((m, i): Partner[] => {
      if (i === 0) return [];
      const prev = this.prevPartners.get(i) ?? [m.x, m.y];
      return [{ name: m.name, hero: m.hero, x: m.x, y: m.y, px: prev[0], py: prev[1], face: m.face, moving: m.moving, hp: m.hp, maxHp: m.maxHp,
        alive: m.alive, shots: m.shots, weapons: m.weapons, raise: m.alive ? 0 : Math.min(1, m.raise / (3 * STEPS_PER_SECOND)), guard: 0, pow: m.pow, feats: m.feats }];
    });
  }

  override get alpha(): number { return this.playing ? this.pace.alpha(this.acc / STEP_MS) : 1; }

  /** My cards on screen, or none. */
  get offers() { const me = this.party.members[0]!; return me.alive ? me.offers : []; }
  get offersKey(): string { const me = this.party.members[0]!; return me.offers.length ? `${me.level - me.pending}:${me.picks}` : ""; }
  get waitingPick(): boolean { return this.pickedFrom !== null && this.pickedFrom === this.offersKey; }

  override choose(index: number): void {
    const key = this.offersKey;
    if (!key || this.pickedFrom === key) return;
    this.pickedFrom = key;
    this.myPick = index;
  }

  override reroll(): void { /* no rerolls in a party */ }
  override get log(): string { return ""; }
  override saved(): void { /* nothing is saved mid-run */ }
}
