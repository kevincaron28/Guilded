// The phone's side of the co-op relay (src/services/coop-relay.ts on the bot): one WebSocket to guildedwow.com, a room by
// code, then the inputs of every step for every seat. The relay only orders inputs; each phone runs the party itself.
import { DEFAULT_WEB_ORIGIN } from "../links";
import type { HeroId } from "../play/engine";
import type { HeroSave } from "../campaign/progress";

/** The relay; EXPO_PUBLIC_COOP_RELAY points a development build at a local one. */
export const RELAY_URL = process.env.EXPO_PUBLIC_COOP_RELAY || `${DEFAULT_WEB_ORIGIN.replace(/^http/, "ws")}/api/v1/coop/ws`;

export interface RoomMember { name: string; hero: HeroId; save: HeroSave; ready: boolean; online: boolean }
export interface RoomView {
  code: string; seat: number; token: string; host: number; phase: "lobby" | "run" | "over";
  dungeon: string; heroic: boolean; heat?: Record<string, number>; members: RoomMember[];
}
export interface StartView { seed: number; dungeon: string; heroic: boolean; heat?: Record<string, number>; in: number; seats: { name: string; hero: HeroId; save: HeroSave }[] }
export type LinkState = "connecting" | "open" | "lost" | "closed";
export type RelayError = "bad" | "busy" | "no-room" | "full" | "started" | "not-ready" | "no-dungeon" | "offline";

type Socket = Pick<WebSocket, "send" | "close" | "readyState"> & {
  onopen: ((e: unknown) => void) | null; onmessage: ((e: { data: unknown }) => void) | null;
  onclose: ((e: unknown) => void) | null; onerror: ((e: unknown) => void) | null;
};

/** One phone's link to the relay. `frames[k]` is step k's inputs (per seat: stick * 4 + pick + 1). */
export class CoopLink {
  state: LinkState = "connecting";
  room: RoomView | null = null;
  start: StartView | null = null;
  /** When (Date.now()) step 0 is due, from the start message's countdown. */
  startAt = 0;
  frames: number[][] = [];
  over = false;
  error: RelayError | null = null;
  private ws: Socket | null = null;
  private listeners = new Set<() => void>();
  private retries = 0;
  private wanted: Record<string, unknown> | null = null;
  private closedByMe = false;

  constructor(private readonly url = RELAY_URL, private readonly open: (url: string) => Socket = (u) => new WebSocket(u) as unknown as Socket) {
    this.connect();
  }

  /** Re-render on any change (room, start, error, state); returns the unsubscribe. */
  watch(fn: () => void): () => void { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }

  create(name: string, hero: HeroId, save: HeroSave, dungeon: string, heat: Record<string, number> = {}): void { this.ask({ t: "create", name, hero, save, dungeon, heat }); }
  join(code: string, name: string, hero: HeroId, save: HeroSave): void { this.ask({ t: "join", code: code.trim().toUpperCase(), name, hero, save }); }
  hero(hero: HeroId, save: HeroSave): void { this.send({ t: "hero", hero, save }); }
  set(dungeon: string, heroic: boolean, heat?: Record<string, number>): void { this.send(heat ? { t: "set", dungeon, heroic, heat } : { t: "set", dungeon, heroic }); }
  ready(on: boolean): void { this.send({ t: "ready", on }); }
  begin(): void { this.send({ t: "start" }); }
  input(stick: number, pick = -1): void { this.send(pick >= 0 ? { t: "in", s: stick, p: pick } : { t: "in", s: stick }); }
  done(): void { this.send({ t: "done" }); }
  /** Back to the lobby for another run: the same room, new frames. */
  again(): void { this.start = null; this.frames = []; this.over = false; this.changed(); }
  leave(): void { this.send({ t: "leave" }); this.room = null; this.start = null; this.frames = []; this.changed(); }
  close(): void { this.closedByMe = true; this.leave(); this.ws?.close(); this.state = "closed"; this.changed(); }

  private ask(msg: Record<string, unknown>): void { this.error = null; this.wanted = msg; this.send(msg); this.changed(); }

  private send(msg: Record<string, unknown>): void {
    if (this.ws && this.state === "open") this.ws.send(JSON.stringify(msg));
  }

  private connect(): void {
    this.state = "connecting";
    let ws: Socket;
    try { ws = this.open(this.url); } catch { this.lost(); return; }
    this.ws = ws;
    ws.onopen = () => {
      this.state = "open"; this.retries = 0;
      // after a lost signal: back to my seat (the relay sends every step so far); before a room: what was asked
      if (this.room) this.send({ t: "join", code: this.room.code, token: this.room.token });
      else if (this.wanted) this.send(this.wanted);
      this.changed();
    };
    ws.onmessage = (e) => this.onMessage(String(e.data));
    ws.onerror = () => {};
    ws.onclose = () => { if (this.ws === ws) this.lost(); };
  }

  private lost(): void {
    this.ws = null;
    if (this.closedByMe) return;
    this.state = "lost";
    this.changed();
    if (this.retries >= 6) { this.error = "offline"; this.changed(); return; }
    const wait = Math.min(8000, 500 * 2 ** this.retries++);
    setTimeout(() => { if (!this.closedByMe) this.connect(); }, wait);
  }

  private onMessage(text: string): void {
    let msg: { t?: string; [k: string]: unknown };
    try { msg = JSON.parse(text) as typeof msg; } catch { return; }
    switch (msg.t) {
      case "room": this.room = msg as unknown as RoomView; this.wanted = null; break;
      case "start": {
        const start = msg as unknown as StartView;
        // the same run again (a rejoin mid-run) keeps the frames; a new run starts empty
        if (!this.start || this.start.seed !== start.seed) { this.frames = []; this.over = false; }
        this.start = start;
        this.startAt = Date.now() + Math.max(0, start.in);
        break;
      }
      case "f": {
        const k = msg["k"] as number, steps = msg["s"] as number[][];
        if (k > this.frames.length) { if (this.room) this.send({ t: "join", code: this.room.code, token: this.room.token }); return; }
        for (let i = this.frames.length - k; i < steps.length; i++) this.frames.push(steps[i]!);
        return; // frames are read by the session each frame: no re-render
      }
      case "over": this.over = true; break;
      case "err": this.error = msg["e"] as RelayError; this.wanted = null; break;
      default: return;
    }
    this.changed();
  }

  private changed(): void { for (const fn of this.listeners) fn(); }
}
