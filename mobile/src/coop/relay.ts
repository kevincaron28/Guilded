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
  /** Listed in the lobby browser (a bot from before 0.7 never sends it). */
  public?: boolean;
  /** A matched party's ready check: milliseconds left (0: none). */
  check?: number;
}
export interface StartView { seed: number; dungeon: string; heroic: boolean; heat?: Record<string, number>; in: number; seats: { name: string; hero: HeroId; save: HeroSave }[] }
export type LinkState = "connecting" | "open" | "lost" | "closed";
export type RelayError = "bad" | "busy" | "no-room" | "full" | "started" | "not-ready" | "no-dungeon" | "offline" | "missed-check" | "in-room" | "no-fight";
/** Errors of the online hub (accounts, friends, invites, cloud save): shown where the player asked, not on the co-op page. */
export type HubError = "bad-key" | "slow-down" | "no-account" | "name" | "no-player" | "blocked" | "friends-full" | "no-lobby" | "not-friend" | "friend-off" | "save-size" | "server";
const HUB_ERRORS = new Set<string>(["bad-key", "slow-down", "no-account", "name", "no-player", "blocked", "friends-full", "no-lobby", "not-friend", "friend-off", "save-size", "server"]);

/** My online account as the hub knows it. */
export interface HubMe { id: string; name: string; tag: string; code: string; hidden: boolean }
export type FriendState = "friend" | "out" | "in" | "played" | "blocked";
/** A player in my friends list: a friend (with status), a request either way, someone I played with, or someone I blocked. */
export interface Friend {
  id: string; name: string; tag: string; state: FriendState;
  st?: "off" | "on" | "lobby" | "run"; at?: number; fight?: string; heroic?: boolean; seats?: number; room?: string;
}
export interface LobbyEntry { room: string; fight: string; heroic: boolean; seats: number; lo: number; hi: number; roles: { tank: number; healer: number; damage: number }; host: string; friend: boolean }
export interface QueueView { wait: number; players: number; est: Record<"tank" | "healer" | "damage", number | null>; short: "tank" | "healer" | "damage" | null; since: number }
export interface Invite { from: { id: string; name: string; tag: string }; room: string; fight: string; heroic: boolean; at: number }
export interface QueueFight { id: string; level: number; raid?: boolean }
/** The weekly crypt race as the bot tells it (src/services/trash-pull-race.ts RaceView). */
export interface RaceView {
  week: string; seed: number; hero: HeroId; /** The engine it is played with. */ v: number; ends: number;
  tries: number; max: number; best: number[]; total: number; place: number | null; players: number;
  rows: { id: string; name: string; tag: string; total: number; me: boolean; friend: boolean }[];
  last: { week: string; place: number; players: number; runs: number } | null;
}
export type RaceRefusal = "closed" | "version" | "tries" | "late" | "invalid" | "copy" | "clock";
/** Where the phone keeps its account key (online/identity.ts); the link signs in with it on every connection. */
export interface Identity {
  load(): Promise<{ id: string; key: string } | null>;
  store(id: string, key: string): Promise<void>;
  clear(): Promise<void>;
  /** The name a new account starts with. */
  name(): Promise<string | null>;
  /** A Play Games Recall session id to send with the hello (null when Play Games is off or this account is already linked). */
  recall?(id: string | null): Promise<string | null>;
  /** The server stored the Play Games link for this account. */
  linked?(id: string): Promise<void>;
}

type Socket = Pick<WebSocket, "send" | "close" | "readyState"> & {
  onopen: ((e: unknown) => void) | null; onmessage: ((e: { data: unknown }) => void) | null;
  onclose: ((e: unknown) => void) | null; onerror: ((e: unknown) => void) | null;
};

const shopView = (v: unknown): { ready: boolean; bought: number } | null => {
  const r = v && typeof v === "object" ? v as Record<string, unknown> : null;
  return r && typeof r["bought"] === "number" && r["bought"] >= 0 ? { ready: r["ready"] === true, bought: Math.floor(r["bought"]) } : null;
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
  // the online hub (accounts, friends, lobby list, matchmaking): only when the link has an identity
  me: HubMe | null = null;
  friends: Friend[] = [];
  lobbies: LobbyEntry[] | null = null;
  queue: QueueView | null = null;
  invite: Invite | null = null;
  cloud: { data: string | null; at: number } | null = null;
  savedAt = 0;
  /** The shop's coins on the server (ads/packs.ts): whether it can check a purchase, and all this account ever bought. Null: an older server, or none yet. */
  shop: { ready: boolean; bought: number } | null = null;
  private claims = new Map<string, (ok: boolean) => void>();
  /** The weekly race: whether it is open (the bot says so at the sign-in), and its latest answer. */
  raceOpen = false;
  race: RaceView | null = null;
  /** My own name was reported and taken off: I pick another in Settings. */
  renamed = false;
  private asks = new Map<string, (msg: Record<string, unknown> | null) => void>();
  hubError: HubError | null = null;
  /** A recovery code just restored or an account just made: set until the next sign-in finishes. */
  signingIn = false;
  /** Play Games brought this phone's account back from another phone (Recall): the game offers the cloud save. */
  recalled = false;
  /** Play Games is linked to another account than this phone's: shown in Settings with Switch / Keep this one. */
  recallOffer: { name: string; tag: string } | null = null;
  private queueMsg: Record<string, unknown> | null = null;
  private forgotten = false;
  private ws: Socket | null = null;
  private listeners = new Set<() => void>();
  private retries = 0;
  private wanted: Record<string, unknown> | null = null;
  private closedByMe = false;

  constructor(private readonly url = RELAY_URL, private readonly open: (url: string) => Socket = (u) => new WebSocket(u) as unknown as Socket,
    private readonly identity: Identity | null = null) {
    this.connect();
  }

  /** After the link gave up (no signal for a while): try again now. */
  wake(): void {
    if (this.ws || this.closedByMe || this.state === "connecting") return;
    this.retries = 0; if (this.error === "offline") this.error = null;
    this.connect();
  }

  // ---- the hub ----
  /** Reports a player's name: the second player to do so has it taken off. */
  report(id: string): void { this.send({ t: "report", id }); }
  rename(name: string): void { this.hubError = null; this.renamed = false; this.send({ t: "rename", name }); }
  hide(on: boolean): void { this.send({ t: "hide", on }); }
  addFriend(code: string): void { this.hubError = null; this.send({ t: "friend", code: code.trim().toUpperCase() }); this.changed(); }
  ask(id: string): void { this.send({ t: "friend", id }); }
  accept(id: string): void { this.send({ t: "accept", id }); }
  unfriend(id: string): void { this.send({ t: "unfriend", id }); }
  block(id: string): void { this.send({ t: "block", id }); }
  unblock(id: string): void { this.send({ t: "unblock", id }); }
  inviteFriend(id: string): void { this.hubError = null; this.send({ t: "invite", id }); }
  dismissInvite(): void { this.invite = null; this.changed(); }
  listLobbies(rules: number): void { this.send({ t: "lobbies", rules }); }
  /** Quick match: the server finds a party for these fights (best first). */
  findParty(name: string, hero: HeroId, save: HeroSave, rules: number, fights: QueueFight[]): void {
    this.error = null;
    this.queueMsg = { t: "queue", name, hero, save, rules, fights };
    this.queue = { wait: 0, players: 1, est: { tank: null, healer: null, damage: null }, short: null, since: Date.now() };
    this.send(this.queueMsg); this.changed();
  }
  stopFinding(): void { this.queueMsg = null; this.queue = null; this.send({ t: "unqueue" }); this.changed(); }
  saveCloud(data: string): void { this.send({ t: "save", data }); }
  loadCloud(): void { this.cloud = null; this.send({ t: "load" }); }
  /** Hands a paid pack to the server. True once the server has counted it (now or before); false: not now, or Google said it is not paid. */
  claimPack(product: string, token: string): Promise<boolean> {
    if (!this.me || this.state !== "open") return Promise.resolve(false);
    this.claims.get(token)?.(false);
    return new Promise((resolve) => {
      const end = (ok: boolean) => { clearTimeout(late); if (this.claims.get(token) === end) this.claims.delete(token); resolve(ok); };
      const late = setTimeout(() => end(false), 20_000);
      this.claims.set(token, end);
      this.send({ t: "pack", product, token });
    });
  }
  askRace(): void { if (this.raceOpen) this.send({ t: "race" }); }
  /** Begins a try that counts: its id and the crypt to play, why not, or null when the bot didn't answer. */
  async beginRace(version: number): Promise<{ id: string; week: string; seed: number; hero: HeroId } | RaceRefusal | null> {
    const msg = await this.answer("go", { t: "race-go", v: version });
    return !msg ? null : msg["t"] === "race-no" ? msg["e"] as RaceRefusal : msg as unknown as { id: string; week: string; seed: number; hero: HeroId };
  }
  /** Hands in a try: its score, why it doesn't count, or null when the bot didn't answer (send it again later). */
  async endRace(id: string, log: string): Promise<{ score: number } | RaceRefusal | null> {
    const msg = await this.answer(id, { t: "race-run", id, log });
    return !msg ? null : typeof msg["score"] === "number" ? { score: msg["score"] } : msg["e"] as RaceRefusal;
  }
  /** Sends a race message and waits for its answer, a while. */
  private answer(key: string, msg: Record<string, unknown>): Promise<Record<string, unknown> | null> {
    if (!this.me || this.state !== "open") return Promise.resolve(null);
    this.asks.get(key)?.(null);
    return new Promise((resolve) => {
      const end = (got: Record<string, unknown> | null) => { clearTimeout(late); if (this.asks.get(key) === end) this.asks.delete(key); resolve(got); };
      const late = setTimeout(() => end(null), 10_000);
      this.asks.set(key, end);
      this.send(msg);
    });
  }
  /** Delete the online account (friends, cloud save) on the server and on this phone. */
  forget(): void { this.send({ t: "forget" }); }
  /** Sign in with a recovery code (another phone's account). */
  async restore(id: string, key: string): Promise<void> {
    if (!this.identity) return;
    await this.identity.store(id, key);
    this.forgotten = false; this.signingIn = true; this.hubError = null; this.changed();
    this.send({ t: "hello", id, key });
  }

  /** Take the account Play Games is linked to (recallOffer): this phone forgets its own and signs in with Recall. */
  async switchToRecalled(): Promise<void> {
    if (!this.identity) return;
    await this.identity.clear();
    this.recallOffer = null; this.me = null; this.friends = []; this.signingIn = true; this.changed();
    await this.hello();
  }
  /** Keep this phone's account: no more offers for it on this phone (Play Games stays linked to the other one). */
  keepMine(): void {
    if (this.me && this.identity?.linked) void this.identity.linked(this.me.id);
    this.recallOffer = null; this.changed();
  }

  private async hello(): Promise<void> {
    if (!this.identity || this.forgotten) return;
    const known = await this.identity.load().catch(() => null);
    const recall = this.identity.recall ? await this.identity.recall(known?.id ?? null).catch(() => null) : null;
    const extra = recall ? { recall } : {};
    if (known) this.send({ t: "hello", id: known.id, key: known.key, ...extra });
    else { this.signingIn = true; this.send({ t: "hello", name: (await this.identity.name().catch(() => null)) ?? undefined, ...extra }); }
  }

  /** Re-render on any change (room, start, error, state); returns the unsubscribe. */
  watch(fn: () => void): () => void { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }

  create(name: string, hero: HeroId, save: HeroSave, dungeon: string, heat: Record<string, number> = {}, isPublic = false): void { this.want({ t: "create", name, hero, save, dungeon, heat, public: isPublic }); }
  join(code: string, name: string, hero: HeroId, save: HeroSave): void { this.stopFinding(); this.want({ t: "join", code: code.trim().toUpperCase(), name, hero, save }); }
  hero(hero: HeroId, save: HeroSave): void { this.send({ t: "hero", hero, save }); }
  set(dungeon: string, heroic: boolean, heat?: Record<string, number>): void { this.send(heat ? { t: "set", dungeon, heroic, heat } : { t: "set", dungeon, heroic }); }
  /** List the party in the lobby browser (the leader). */
  setPublic(on: boolean): void { this.send({ t: "set", public: on }); }
  ready(on: boolean): void { this.send({ t: "ready", on }); }
  begin(): void { this.send({ t: "start" }); }
  input(stick: number, pick = -1): void { this.send(pick >= 0 ? { t: "in", s: stick, p: pick } : { t: "in", s: stick }); }
  done(): void { this.send({ t: "done" }); }
  /** Back to the lobby for another run: the same room, new frames. */
  again(): void { this.start = null; this.frames = []; this.over = false; this.changed(); }
  leave(): void { this.send({ t: "leave" }); this.room = null; this.start = null; this.frames = []; this.changed(); }
  close(): void { this.closedByMe = true; this.leave(); this.ws?.close(); this.state = "closed"; this.changed(); }

  private want(msg: Record<string, unknown>): void { this.error = null; this.wanted = msg; this.send(msg); this.changed(); }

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
      void this.hello();
      // after a lost signal: back to my seat (the relay sends every step so far); before a room: what was asked
      if (this.room) this.send({ t: "join", code: this.room.code, token: this.room.token });
      else if (this.wanted) this.send(this.wanted);
      else if (this.queueMsg) this.send(this.queueMsg);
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
      case "err": {
        const e = String(msg["e"]);
        if (e === "bad-key" && this.identity && !this.signingIn) {
          // the account is gone (deleted on another phone): start a new one
          void this.identity.clear().then(() => this.hello());
          return;
        }
        if (HUB_ERRORS.has(e)) { this.hubError = e as HubError; this.signingIn = false; break; }
        this.error = e as RelayError; this.wanted = null;
        if (e === "in-room" || e === "no-fight" || e === "bad") { this.queue = null; this.queueMsg = null; }
        break;
      }
      case "me": {
        const key = msg["key"];
        this.me = { id: String(msg["id"]), name: String(msg["name"]), tag: String(msg["tag"]), code: String(msg["code"]), hidden: msg["hidden"] === true };
        this.signingIn = false;
        if (typeof key === "string" && this.identity) void this.identity.store(this.me.id, key);
        if (msg["recalled"] === true) this.recalled = true;
        this.shop = shopView(msg["shop"]);
        this.raceOpen = msg["race"] === true;
        break;
      }
      case "packed": this.shop = shopView(msg["shop"]) ?? this.shop; this.changed(); this.claims.get(String(msg["token"]))?.(msg["ok"] === true); return;
      case "renamed": this.renamed = true; break;
      case "race": this.race = msg as unknown as RaceView; break;
      case "race-go": this.asks.get("go")?.(msg); return;
      case "race-end": this.asks.get(String(msg["id"]))?.(msg); return;
      case "race-no": if (msg["e"] === "closed") { this.raceOpen = false; this.race = null; this.changed(); } this.asks.get("go")?.(msg); return;
      case "linked": if (this.me && this.identity?.linked) void this.identity.linked(this.me.id); return;
      case "recall-offer": this.recallOffer = { name: String(msg["name"]), tag: String(msg["tag"]) }; break;
      case "friends": this.friends = (msg["list"] as Friend[]) ?? []; break;
      case "pres": {
        const id = String(msg["id"]);
        this.friends = this.friends.map((f) => (f.id === id ? { id: f.id, name: f.name, tag: f.tag, state: f.state, ...(msg as object), t: undefined } as unknown as Friend : f));
        break;
      }
      case "lobbies": this.lobbies = (msg["list"] as LobbyEntry[]) ?? []; break;
      case "queued": if (this.queue) this.queue = { ...(msg as unknown as QueueView), since: this.queue.since }; break;
      case "unqueued": this.queue = null; break;
      case "matched": this.queue = null; this.queueMsg = null; break;
      case "invited": this.invite = { ...(msg as unknown as Invite), at: Date.now() }; break;
      case "sent": break;
      case "saved": this.savedAt = Number(msg["at"]) || Date.now(); break;
      case "cloud": this.cloud = { data: (msg["data"] as string | null) ?? null, at: Number(msg["at"]) || 0 }; break;
      case "forgotten":
        this.me = null; this.friends = []; this.forgotten = true;
        if (this.identity) void this.identity.clear();
        break;
      default: return;
    }
    this.changed();
  }

  private changed(): void { for (const fn of this.listeners) fn(); }
}
