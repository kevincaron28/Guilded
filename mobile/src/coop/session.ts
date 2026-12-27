// A co-op run on one phone: the party run (engine) stepped by the relay's frames instead of the clock, drawn from my seat.
// The relay sends steps 30 times a second; the phone keeps two or three in hand so a late message never stops the picture,
// plays a little faster when more arrive, and fast-forwards after a lost signal. My stick goes to the relay; my card pick
// goes too and is taken when the step that carries it comes back, the same step on every phone.
import { CARD_SHIELD, STEPS_PER_SECOND, stepParty, viewAs, type PartyRun } from "../play/engine";
import { eventsOf, snapshot } from "../play/events";
import { Session, STEP_MS, guardOf, type Advance, type Partner } from "../play/session";
import type { CoopLink } from "./relay";
import { partyRun, type Seat } from "./party";

/** Steps kept in hand before playing them. */
const BUFFER = 2;
/** More than this in hand: the phone is behind (a lost signal) and plays them all at once, without effects. */
const BEHIND = 45;

export const decodeInputs = (codes: number[]) => codes.map((c) => ({ stick: c >> 2, pick: (c & 3) - 1 }));

export class CoopSession extends Session {
  readonly party: PartyRun;
  readonly me: number;
  private readonly link: CoopLink;
  private used = 0;
  private sentStick = -1;
  private sentAt = 0;
  /** The offers I picked from (so one card is sent once). */
  private pickedFrom: string | null = null;
  private prevPartners = new Map<number, [number, number]>();

  constructor(link: CoopLink, seats: Seat[], me: number) {
    const start = link.start!;
    const party = partyRun(start.dungeon, seats, start.seed, start.heroic, start.heat ?? {});
    super({ mode: "coop", seed: start.seed, day: null, hero: seats[me]!.hero, run: viewAs(party, me) });
    this.party = party; this.me = me; this.link = link;
    this.refreshPartners();
  }

  /** Steps the relay has sent that this phone has not played yet. */
  get behind(): number { return this.link.frames.length - this.used; }

  override get playing(): boolean { return this.party.run.phase === "play"; }

  override advance(ms: number, stick: number): Advance {
    const out: Advance = { steps: 0, events: [], checkpoint: false };
    const now = Date.now();
    const me = this.party.members[this.me]!;
    const move = me.alive ? stick : 0;
    if (move !== this.sentStick || now - this.sentAt > 500) { this.link.input(move); this.sentStick = move; this.sentAt = now; }
    if (this.over) return out;
    const ready = this.behind;
    if (ready > BEHIND) {
      // catching up: up to three seconds of steps a frame, no sounds or numbers for them
      for (let n = 0; n < 90 && this.used < this.link.frames.length && !this.over; n++) this.stepOnce(null);
      this.acc = 0;
      this.afterSteps();
      return out;
    }
    // a little faster when more than the buffer is in hand, a little slower when it runs short
    const pace = ready > BUFFER + 2 ? 1.25 : ready < BUFFER ? 0.8 : 1;
    this.acc = Math.min(this.acc + Math.max(0, ms) * pace, STEP_MS * 4);
    while (this.acc >= STEP_MS && this.used < this.link.frames.length && !this.over) {
      this.acc -= STEP_MS;
      this.stepOnce(out);
      out.steps++;
    }
    if (this.used >= this.link.frames.length) this.acc = Math.min(this.acc, STEP_MS);
    this.afterSteps();
    return out;
  }

  private get over(): boolean { return (this.party.run.phase as string) === "done"; }

  private stepOnce(out: Advance | null): void {
    const inputs = decodeInputs(this.link.frames[this.used++]!);
    const run = viewAs(this.party, this.me);
    this.remember();
    this.prevPartners.clear();
    this.party.members.forEach((m, i) => { if (i !== this.me) this.prevPartners.set(i, [m.x, m.y]); });
    const before = out ? this.before = snapshot(run, this.before) : null;
    stepParty(this.party, inputs);
    viewAs(this.party, this.me);
    if (out && before) for (const e of eventsOf(before, this.run)) out.events.push(e);
  }

  private afterSteps(): void {
    viewAs(this.party, this.me);
    const me = this.party.members[this.me]!;
    if (!me.offers.length) this.pickedFrom = null;
    this.refreshPartners();
    if (this.over) this.link.done();
  }

  private refreshPartners(): void {
    this.partners = this.party.members.flatMap((m, i): Partner[] => {
      if (i === this.me) return [];
      const prev = this.prevPartners.get(i) ?? [m.x, m.y];
      return [{ name: m.name, hero: m.hero, x: m.x, y: m.y, px: prev[0], py: prev[1], face: m.face, moving: m.moving, hp: m.hp, maxHp: m.maxHp,
        alive: m.alive, shots: m.shots, weapons: m.weapons, raise: m.alive ? 0 : Math.min(1, m.raise / (3 * STEPS_PER_SECOND)), guard: guardOf(m) }];
    });
  }

  override get alpha(): number { return this.playing ? Math.min(1, this.acc / STEP_MS) : 1; }
  /** The fight never slows down for the cards when real people play. */
  readonly slowCards = false;
  /** Milliseconds until the game takes my middle card (it keeps the time itself: CARD_SHIELD); 0 when a phone in the party is too old to know it, and the cards wait. */
  get cardMs(): number { const me = this.party.members[this.me]!; return this.party.shield ? Math.max(1, CARD_SHIELD.steps - (this.party.run.tick - (me.cardsAt ?? this.party.run.tick))) * STEP_MS : 0; }

  /** My cards on screen, or none. */
  get offers() { const me = this.party.members[this.me]!; return me.alive ? me.offers : []; }
  /** A key for the offers on screen: the same cards keep the same key. */
  get offersKey(): string { const me = this.party.members[this.me]!; return me.offers.length ? `${me.level - me.pending}:${me.picks}` : ""; }
  /** The card I tapped and am waiting on (it lands with the next steps). */
  get waitingPick(): boolean { return this.pickedFrom !== null && this.pickedFrom === this.offersKey; }

  override choose(index: number): void {
    const key = this.offersKey;
    if (!key || this.pickedFrom === key) return;
    this.pickedFrom = key;
    this.link.input(this.sentStick < 0 ? 0 : this.sentStick, index);
  }

  override reroll(): void { /* no rerolls in co-op */ }
  override get log(): string { return ""; }
  override saved(): void { /* nothing is saved mid-run */ }
}
