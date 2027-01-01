// Trash Pull's co-op relay (docs/plans/TRASH_PULL_COOP.md). Rooms of 1 to 5 phones join by a five-letter code. Once the
// host starts, the relay stamps time: 30 times a second it takes each seat's latest stick and any card pick and sends the
// step's inputs to every phone, which all run the same engine (party runs in daily-run-engine.ts) from the same seed. The
// relay never runs the game; it only orders inputs, so it costs almost nothing. Nothing is stored: rooms live in memory.
import { randomBytes } from "node:crypto";
import { HEROES } from "./daily-run-engine.js";

export interface RelayConn { send(text: string): void; close(code?: number, reason?: string): void }

const MAX_SEATS = 5;
const STEP_MS = 1000 / 30;
/** A run's inputs stop after 15 minutes (a dungeon ends well before). */
const MAX_STEPS = 15 * 60 * 30;
const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ";
const HERO_IDS = new Set(HEROES.map((h) => h.id));
const MAX_SAVE = 6_000;
const MAX_MESSAGES_PER_SECOND = 60;

interface Seat {
  name: string; hero: string; save: unknown; token: string;
  conn: RelayConn | null; ready: boolean; offlineAt: number;
  stick: number; picks: number[]; done: boolean;
}
interface Room {
  code: string; seats: Seat[]; host: number; phase: "lobby" | "run";
  /** Listed in the lobby browser (the hub, trash-pull-hub.ts) and open to matchmaking's backfill. */
  public: boolean;
  /** A room the matchmaker made: a ready check until this time (0: none); everyone readies, the relay starts it. */
  checkUntil: number;
  dungeon: string; heroic: boolean; seed: number;
  /** Heat pacts the leader chose (id to rank): every phone applies them the same way. */
  heat: Record<string, number>;
  /** Every step's inputs so far, per seat: stick * 4 + pick + 1 (pick -1 to 2). */
  steps: number[][]; startAt: number; touched: number;
}
/** A phone's message, unchecked: every field is read through str()/int() or a type test. */
interface ClientMsg { t?: unknown; name?: unknown; hero?: unknown; save?: unknown; code?: unknown; token?: unknown; dungeon?: unknown; heroic?: unknown; on?: unknown; s?: unknown; p?: unknown; heat?: unknown; public?: unknown }

/** A room as the hub sees it (presence, the lobby browser, matchmaking). */
export interface RoomInfo {
  code: string; phase: "lobby" | "run"; dungeon: string; heroic: boolean; public: boolean; matched: boolean; host: number;
  seats: { name: string; hero: string; level: number; rules: number; online: boolean; conn: RelayConn | null }[];
}
/** The hero level and the game-rules version a seat's save carries (0 when missing). */
const saveNum = (save: unknown, key: string): number => {
  const v = save && typeof save === "object" ? (save as Record<string, unknown>)[key] : undefined;
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
};
/** Seconds a matched party has to ready up. */
export const READY_CHECK_MS = 20_000;
interface ConnState { room: Room | null; seat: number; count: number; windowAt: number }

export interface RelayOptions { now?: () => number; maxRooms?: number; random?: () => number }

// eslint-disable-next-line no-control-regex -- names lose control characters
const str = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max) : "");
const int = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : fallback;

/** Heat pacts as the relay keeps them: at most 8 short ids, ranks 0 to 5. */
function heatOf(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!v || typeof v !== "object") return out;
  for (const [k, n] of Object.entries(v as Record<string, unknown>).slice(0, 8)) if (/^[a-z_]{1,16}$/.test(k)) out[k] = int(n, 0, 5, 0);
  return out;
}

export class CoopRelay {
  private rooms = new Map<string, Room>();
  private conns = new Map<RelayConn, ConnState>();
  private readonly now: () => number;
  private readonly maxRooms: number;
  private readonly random: () => number;

  constructor(options: RelayOptions = {}) {
    this.now = options.now ?? Date.now;
    this.maxRooms = options.maxRooms ?? 300;
    this.random = options.random ?? (() => randomBytes(4).readUInt32BE(0) / 2 ** 32);
  }

  get roomCount(): number { return this.rooms.size; }

  /** The room a connection sits in, if any. */
  where(conn: RelayConn): RoomInfo | null {
    const st = this.conns.get(conn);
    return st?.room && this.rooms.has(st.room.code) ? this.info(st.room) : null;
  }
  /** Public lobbies with a free seat (the lobby browser and backfill). */
  openRooms(): RoomInfo[] {
    const out: RoomInfo[] = [];
    for (const r of this.rooms.values()) if (r.public && r.phase === "lobby" && r.seats.length < MAX_SEATS && !r.checkUntil) out.push(this.info(r));
    return out;
  }
  /** Mark a room the matchmaker filled: public, with a ready check every seat (the leader too) must pass. */
  matched(code: string): void {
    const room = this.rooms.get(code);
    if (!room || room.phase !== "lobby") return;
    room.public = true; room.checkUntil = this.now() + READY_CHECK_MS;
    for (const s of room.seats) s.ready = false;
    this.lobby(room);
  }
  private info(r: Room): RoomInfo {
    return { code: r.code, phase: r.phase, dungeon: r.dungeon, heroic: r.heroic, public: r.public, matched: r.checkUntil > 0, host: r.host,
      seats: r.seats.map((s) => ({ name: s.name, hero: s.hero, level: saveNum(s.save, "level"), rules: saveNum(s.save, "rules"), online: !!s.conn, conn: s.conn })) };
  }

  /** A new connection. Feed its text messages to `message` and call `closed` when it drops. */
  connect(conn: RelayConn): { message: (text: string) => void; closed: () => void } {
    const state: ConnState = { room: null, seat: -1, count: 0, windowAt: this.now() };
    this.conns.set(conn, state);
    return {
      message: (text) => this.onMessage(conn, state, text),
      closed: () => this.onClosed(conn, state)
    };
  }

  /** Called on a timer (every ~33 ms, one step of a fight): sends each running room the steps that are due, and drops idle rooms. */
  tick(): void {
    const now = this.now();
    for (const room of [...this.rooms.values()]) {
      if (room.phase === "run") {
        const due = Math.min(MAX_STEPS, Math.floor((now - room.startAt) / STEP_MS));
        const from = room.steps.length;
        // at most 6 steps per message: after a stall the phones catch up over a few messages
        for (let n = 0; room.steps.length < due && n < 6; n++) room.steps.push(room.seats.map((s) => this.input(s)));
        if (room.steps.length > from) this.broadcast(room, { t: "f", k: from, s: room.steps.slice(from) });
        if (room.steps.length >= MAX_STEPS || room.seats.every((s) => s.done || !s.conn)) this.finish(room);
      }
      if (room.phase === "lobby" && room.checkUntil) {
        // a matched party's ready check: everyone ready starts the run; at the end the unready lose their seat
        if (room.seats.every((s) => s.ready && s.conn)) this.begin(room, now);
        else if (now >= room.checkUntil) {
          room.checkUntil = 0;
          for (let i = room.seats.length - 1; i >= 0; i--) if (!room.seats[i]!.ready || !room.seats[i]!.conn) { const c = room.seats[i]!.conn; this.leave(room, i); if (c) this.error(c, "missed-check"); if (!this.rooms.has(room.code)) break; }
          if (this.rooms.has(room.code)) this.lobby(room);
        }
        if (!this.rooms.has(room.code)) continue;
      }
      if (room.phase === "lobby") {
        // a phone gone from the lobby for a minute loses its seat
        for (let i = room.seats.length - 1; i >= 0; i--) {
          const s = room.seats[i]!;
          if (!s.conn && now - s.offlineAt > 60_000) { this.leave(room, i); if (!this.rooms.has(room.code)) break; }
        }
        if (!this.rooms.has(room.code)) continue;
      }
      const online = room.seats.some((s) => s.conn);
      const idle = now - room.touched;
      if ((!online && idle > 60_000) || (room.phase === "lobby" && idle > 30 * 60_000)) this.drop(room);
    }
  }

  private input(seat: Seat): number {
    const pick = seat.picks.length ? seat.picks.shift()! : -1;
    return (seat.conn ? seat.stick : 0) * 4 + pick + 1;
  }

  private onMessage(conn: RelayConn, state: ConnState, text: string): void {
    const now = this.now();
    if (now - state.windowAt >= 1000) { state.windowAt = now; state.count = 0; }
    if (++state.count > MAX_MESSAGES_PER_SECOND) { conn.close(1008, "too many messages"); return; }
    let msg: ClientMsg;
    try { msg = JSON.parse(text) as ClientMsg; } catch { this.error(conn, "bad"); return; }
    if (!msg || typeof msg !== "object") { this.error(conn, "bad"); return; }
    const room = state.room;
    const seat = room ? room.seats[state.seat] : undefined;
    if (room) room.touched = now;
    switch (msg.t) {
      case "create": return this.create(conn, state, msg);
      case "join": return this.join(conn, state, msg);
      case "leave": if (room) { this.leave(room, state.seat); state.room = null; state.seat = -1; } return;
      case "in":
        if (!room || !seat || room.phase !== "run") return;
        seat.stick = int(msg.s, 0, 16, 0);
        if (typeof msg.p === "number" && msg.p >= 0 && seat.picks.length < 4) seat.picks.push(int(msg.p, 0, 2, 0));
        return;
      case "done": if (seat && room?.phase === "run") seat.done = true; return;
      case "hero": {
        if (!room || !seat || room.phase !== "lobby") return;
        const hero = this.heroOf(msg);
        if (!hero) { this.error(conn, "bad"); return; }
        seat.hero = hero.hero; seat.save = hero.save; seat.ready = false;
        return this.lobby(room);
      }
      case "ready": if (room && seat && room.phase === "lobby") { seat.ready = msg.on !== false; this.lobby(room); } return;
      case "set":
        if (!room || room.phase !== "lobby" || state.seat !== room.host) return;
        if (typeof msg.dungeon === "string" && /^[a-z]{2,20}-\d{1,2}$/.test(msg.dungeon)) room.dungeon = msg.dungeon;
        if (typeof msg.heroic === "boolean") room.heroic = msg.heroic;
        if (typeof msg.public === "boolean") room.public = msg.public;
        if (msg.heat !== undefined) room.heat = heatOf(msg.heat);
        for (const s of room.seats) s.ready = false;
        return this.lobby(room);
      case "start": {
        if (!room || room.phase !== "lobby" || state.seat !== room.host) return;
        if (!room.dungeon) { this.error(conn, "no-dungeon"); return; }
        if (room.seats.some((s, i) => i !== room.host && !s.ready)) { this.error(conn, "not-ready"); return; }
        this.begin(room, now);
        return;
      }
      default: this.error(conn, "bad");
    }
  }

  private begin(room: Room, now: number): void {
    room.phase = "run"; room.checkUntil = 0; room.seed = Math.floor(this.random() * 2 ** 31); room.startAt = now + 3_000; room.steps = [];
    for (const s of room.seats) { s.done = false; s.stick = 0; s.picks = []; }
    this.broadcast(room, this.startMessage(room));
  }

  private heroOf(msg: ClientMsg): { hero: string; save: unknown } | null {
    const hero = str(msg.hero, 16);
    if (!HERO_IDS.has(hero as never)) return null;
    if (!msg.save || typeof msg.save !== "object" || JSON.stringify(msg.save).length > MAX_SAVE) return null;
    return { hero, save: msg.save };
  }

  private create(conn: RelayConn, state: ConnState, msg: ClientMsg): void {
    if (state.room) this.leave(state.room, state.seat);
    if (this.rooms.size >= this.maxRooms) { this.error(conn, "busy"); return; }
    const name = str(msg.name, 24), hero = this.heroOf(msg);
    if (!name || !hero) { this.error(conn, "bad"); return; }
    let code: string;
    do { code = Array.from({ length: 5 }, () => CODE_LETTERS[Math.floor(this.random() * CODE_LETTERS.length)]).join(""); } while (this.rooms.has(code));
    const room: Room = { code, seats: [], host: 0, phase: "lobby", public: msg.public === true, checkUntil: 0, dungeon: str(msg.dungeon, 24), heroic: msg.heroic === true, heat: heatOf(msg.heat), seed: 0, steps: [], startAt: 0, touched: this.now() };
    this.rooms.set(code, room);
    this.seat(conn, state, room, name, hero);
  }

  private join(conn: RelayConn, state: ConnState, msg: ClientMsg): void {
    const room = this.rooms.get(str(msg.code, 5).toUpperCase());
    if (!room) { this.error(conn, "no-room"); return; }
    const token = str(msg.token, 32);
    const back = token ? room.seats.findIndex((s) => s.token === token) : -1;
    if (back >= 0) {
      // a phone coming back (lost signal, app reopened): its seat, and every step so far during a run
      if (state.room && state.room !== room) this.leave(state.room, state.seat);
      const seat = room.seats[back]!;
      if (seat.conn && seat.conn !== conn) { this.conns.get(seat.conn)!.room = null; seat.conn.close(4000, "joined elsewhere"); }
      seat.conn = conn; state.room = room; state.seat = back; room.touched = this.now();
      if (room.phase === "run") {
        conn.send(JSON.stringify({ ...this.startMessage(room), seat: back, token: seat.token }));
        if (room.steps.length) conn.send(JSON.stringify({ t: "f", k: 0, s: room.steps }));
      }
      this.lobby(room);
      return;
    }
    if (room.phase !== "lobby") { this.error(conn, "started"); return; }
    if (room.seats.length >= MAX_SEATS) { this.error(conn, "full"); return; }
    const name = str(msg.name, 24), hero = this.heroOf(msg);
    if (!name || !hero) { this.error(conn, "bad"); return; }
    if (state.room) this.leave(state.room, state.seat);
    this.seat(conn, state, room, name, hero);
  }

  private seat(conn: RelayConn, state: ConnState, room: Room, name: string, hero: { hero: string; save: unknown }): void {
    room.seats.push({ name, hero: hero.hero, save: hero.save, token: randomBytes(12).toString("hex"), conn, ready: false, offlineAt: 0, stick: 0, picks: [], done: false });
    state.room = room; state.seat = room.seats.length - 1;
    this.lobby(room);
  }

  private leave(room: Room, index: number): void {
    const seat = room.seats[index];
    if (!seat) return;
    if (room.phase !== "lobby") { seat.conn = null; seat.offlineAt = this.now(); this.lobby(room); return; }
    room.seats.splice(index, 1);
    for (const [, st] of this.conns) if (st.room === room && st.seat > index) st.seat--;
    if (!room.seats.length) { this.drop(room); return; }
    if (room.host === index) room.host = 0; else if (room.host > index) room.host--;
    this.lobby(room);
  }

  private onClosed(conn: RelayConn, state: ConnState): void {
    this.conns.delete(conn);
    const room = state.room;
    if (!room || room.seats[state.seat]?.conn !== conn) return;
    // a dropped phone keeps its seat during a run (still stick) and for a minute in the lobby (it may come back)
    const seat = room.seats[state.seat]!;
    seat.conn = null; seat.offlineAt = this.now(); seat.ready = false;
    this.lobby(room);
  }

  private startMessage(room: Room): Record<string, unknown> {
    return { t: "start", seed: room.seed, dungeon: room.dungeon, heroic: room.heroic, heat: room.heat, in: Math.max(0, room.startAt - this.now()),
      seats: room.seats.map((s) => ({ name: s.name, hero: s.hero, save: s.save })) };
  }

  private lobby(room: Room): void {
    const members = room.seats.map((s) => ({ name: s.name, hero: s.hero, save: s.save, ready: s.ready, online: !!s.conn }));
    room.seats.forEach((s, i) => s.conn?.send(JSON.stringify({ t: "room", code: room.code, seat: i, token: s.token, host: room.host,
      phase: room.phase, dungeon: room.dungeon, heroic: room.heroic, heat: room.heat, public: room.public,
      check: room.checkUntil ? Math.max(0, room.checkUntil - this.now()) : 0, members })));
  }

  /** The run ended on every phone: the party is back in its lobby for another (phones that left lose their seat). */
  private finish(room: Room): void {
    const steps = room.steps.length;
    room.phase = "lobby"; room.steps = []; room.touched = this.now();
    this.broadcast(room, { t: "over", steps });
    for (let i = room.seats.length - 1; i >= 0; i--) if (!room.seats[i]!.conn) this.leave(room, i);
    if (!this.rooms.has(room.code)) return;
    for (const s of room.seats) { s.ready = false; s.done = false; }
    this.lobby(room);
  }

  private drop(room: Room): void {
    this.rooms.delete(room.code);
    for (const s of room.seats) if (s.conn) { const st = this.conns.get(s.conn); if (st) { st.room = null; st.seat = -1; } }
  }

  private broadcast(room: Room, msg: Record<string, unknown>): void {
    const text = JSON.stringify(msg);
    for (const s of room.seats) s.conn?.send(text);
  }

  private error(conn: RelayConn, e: string): void { conn.send(JSON.stringify({ t: "err", e })); }
}

/** Steps a phone decodes from a relay frame: per step, per seat, the stick and the card pick (-1 for none). */
export function decodeStep(codes: number[]): { stick: number; pick: number }[] {
  return codes.map((c) => ({ stick: c >> 2, pick: (c & 3) - 1 }));
}
