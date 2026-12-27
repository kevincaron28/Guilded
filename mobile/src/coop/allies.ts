// Trash Pull 1.2 "Full Party" (roadmap doc, 22 December 2026): AI allies fill the empty seats, so one player can run any
// dungeon or raid without waiting for friends. The party run is the same engine party as online co-op (play/engine.ts), but
// stepped on this phone alone: my stick from the screen, each ally's stick from allyInput below. Allies never touch the
// daily crypt or any board, and their own loot rolls are never kept: only my hero's.
import { HEROES, SUB, STEPS_PER_SECOND, dirOf, isqrt, stepParty, viewAs, type HeroId, type Offer, type PartyInput, type PartyRun, type Role } from "../play/engine";
import { eventsOf, snapshot } from "../play/events";
import { Session, STEP_MS, type Advance, type Partner } from "../play/session";
import { CardPace } from "./cardPace";
import { partyRun, wornBy, type Seat } from "./party";
import { HERO_LOOK } from "../play/looks";

/** Seats a party of this many heroes (me included) for a dungeon or a raid. */
export const ALLY_PARTY = { dungeon: 3, raid: 5 } as const;

/** The roles a party wants first: a tank, a healer, then damage. */
const WANT: Role[] = ["tank", "healer", "damage", "damage", "damage"];

/** Allies for my hero: the roles the party lacks, one class each (never two of the same class), the first class of each role. */
export function allyHeroes(mine: HeroId, size: number): HeroId[] {
  const roleOf = (id: HeroId) => HEROES.find((h) => h.id === id)!.role;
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
  return [me, ...allyHeroes(me.hero, size).map((hero): Seat => ({ name: allyName(hero), hero, save: JSON.parse(JSON.stringify(me.save)) as Seat["save"], ...(me.account ? { account: { ...me.account, wear: {} } } : {}) }))];
}

/** How far an ally keeps from monsters, and how far it strays from the leader before coming back. */
const DANGER = 70 * SUB, HAZARD_MARGIN = 24 * SUB, LEASH = 140 * SUB, SHARD_REACH = 160 * SUB;

/** The stick (1-16) closest to a direction, or 0 for none. */
export function stickToward(dx: number, dy: number): number {
  if (dx === 0 && dy === 0) return 0;
  return ((Math.round(dirOf(dx, dy) / 4) % 16) + 16) % 16 + 1;
}

/** An ally's card: a rare card first, then one that raises a weapon it already holds, then the first. */
export function allyPick(offers: readonly Offer[], held: readonly { id: string }[]): number {
  if (!offers.length) return -1;
  const rare = offers.findIndex((o) => o.rare);
  if (rare >= 0) return rare;
  const up = offers.findIndex((o) => o.kind === "weapon" && held.some((w) => w.id === o.id));
  return up >= 0 ? up : 0;
}

/**
 * One ally's input for the next step, from the run as that ally sees it: raise a downed partner nearby, step out of hazards
 * and away from monsters that come close, pick up shards when it is safe, and stay near the leader (seat 0).
 */
export function allyInput(party: PartyRun, i: number): PartyInput {
  const m = party.members[i]!;
  if (!m.alive) return { stick: 0, pick: -1 };
  const run = viewAs(party, i);
  const pick = m.offers.length ? allyPick(m.offers, m.weapons) : -1;
  let fx = 0, fy = 0;
  // danger: monsters close by push hardest when nearest
  let threat = false;
  for (const mo of run.monsters) {
    if (mo.dead) continue;
    const dx = m.x - mo.x, dy = m.y - mo.y, d = isqrt(dx * dx + dy * dy) || 1, reach = DANGER + mo.r;
    if (d < reach) { threat = true; const w = Math.round((1024 * (reach - d)) / reach); fx += Math.round((dx * w) / d); fy += Math.round((dy * w) / d); }
  }
  for (const h of run.hazards) {
    const dx = m.x - h.x, dy = m.y - h.y, d = isqrt(dx * dx + dy * dy) || 1, reach = h.r + HAZARD_MARGIN;
    if (d < reach) { threat = true; fx += Math.round((dx * 2048) / d); fy += Math.round((dy * 2048) / d); }
  }
  // a downed partner close by: go and stand next to them
  const down = party.members.find((p, j) => j !== i && !p.alive && (p.x - m.x) ** 2 + (p.y - m.y) ** 2 < (LEASH * 2) ** 2);
  const leader = party.members[0]!;
  if (down && !threat) { fx += down.x - m.x; fy += down.y - m.y; }
  else {
    const lx = leader.x - m.x, ly = leader.y - m.y, ld = isqrt(lx * lx + ly * ly);
    if (ld > LEASH) { fx += Math.round((lx * 1024) / ld); fy += Math.round((ly * 1024) / ld); }
    else if (!threat) {
      // safe and close to the leader: fetch the nearest shard in reach
      let best = -1, bd = SHARD_REACH * SHARD_REACH;
      run.shards.forEach((s, k) => { const d2 = (s.x - m.x) ** 2 + (s.y - m.y) ** 2; if (d2 < bd) { bd = d2; best = k; } });
      if (best >= 0) { const s = run.shards[best]!; fx += s.x - m.x; fy += s.y - m.y; }
    }
  }
  return { stick: stickToward(fx, fy), pick };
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
        alive: m.alive, shots: m.shots, weapons: m.weapons, raise: m.alive ? 0 : Math.min(1, m.raise / (3 * STEPS_PER_SECOND)), guard: 0 }];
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
