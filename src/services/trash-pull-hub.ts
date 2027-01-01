// Trash Pull's online hub (docs/plans/TRASH_PULL_ONLINE.md): one WebSocket per open game carries the player's guest account,
// online status, friends, invites, the lobby browser and matchmaking, and passes every other message to the co-op relay
// (coop-relay.ts), which still runs the rooms. Patterns from popular games: a guest account made with no form (Supercell's
// games before Supercell ID), one realtime socket whose loss cancels queue tickets (Nakama), friends sorted by who can play
// now (Discord's friends-list guidelines), matchmaking tickets matched in short passes that relax over time (Nakama, PlayFab),
// and a role queue with a ready check (MMO dungeon finders). A phone that never says hello keeps the old code-only co-op.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { HEROES } from "./daily-run-engine.js";
import { CoopRelay, type RelayConn, type RoomInfo } from "./coop-relay.js";
import type { Edge, HubStore, PlayerRow } from "./trash-pull-store.js";
import type { RecallService } from "./play-games-recall.js";
import { PACK_COINS, REFUND_EVERY_MS, cleanToken, refundsSince, tokenHash, type PackService } from "./trash-pull-packs.js";
import type { RaceService } from "./trash-pull-race.js";

const HERO_IDS = new Set<string>(HEROES.map((h) => h.id));
const ROLE_OF = new Map<string, "tank" | "healer" | "damage">(HEROES.map((h) => [h.id, h.role]));
const MAX_FRIENDS = 200;
const MAX_SAVE_BYTES = 200_000;
const MAX_HUB_MESSAGES_PER_SECOND = 20;
const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ";
/** Seconds between matchmaking passes, and when a queue relaxes. */
export const PASS_MS = 3_000;
const RELAX_ROLES_MS = 60_000;
const RELAX_RAID_MS = 120_000;
const DUO_DUNGEON_MS = 120_000;
/** Heroes in a party may be this many levels apart, and a fight this many levels over the lowest. */
const LEVEL_SPREAD = 5;
const PARTY = 5;

/** Names: letters, digits, spaces, _ and -; no staff, company or slur words. */
const BANNED = ["blizzard", "admin", "moderator", "official", "support", "staff", "trashpull", "gamemaster", "nigg", "fag", "retard", "hitler", "nazi", "rape", "kike", "spic", "chink", "tranny", "whore", "slut", "cunt"];
export function cleanName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const name = v.normalize("NFKC").replace(/\s+/g, " ").trim();
  if (name.length < 3 || name.length > 16 || !/^[\p{L}\p{N} _-]+$/u.test(name)) return null;
  const flat = name.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s");
  if (BANNED.some((w) => flat.includes(w)) || /^gm\b/i.test(name)) return null;
  return name;
}
/** A name two players reported is taken off everywhere, and its owner picks another (never the same one again). */
const REPORTS_TO_RESET = 2;
const REPORTS_A_DAY = 10;
const PLAIN_NAME = "Adventurer";
const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");
const sameHash = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

interface Fight { id: string; level: number; raid: boolean }
interface Ticket {
  conn: RelayConn; player: string; name: string; hero: string; save: Record<string, unknown>; level: number; rules: number;
  role: "tank" | "healer" | "damage"; fights: Fight[]; since: number;
}
interface Online { row: PlayerRow; /** Shinies bought (services/trash-pull-packs.ts), read at sign-in. */ coins?: number; conns: Set<RelayConn>; edges: Edge[]; pres: string; runCode: string }
interface ConnState {
  io: { message: (text: string) => void; closed: () => void };
  player: string | null; chain: Promise<void>; count: number; windowAt: number; made: boolean;
  /** Play Games Recall sessions used on this connection (at most 3). */
  recalls?: number;
  /** Packs handed over lately (at most 10 a minute: each one asks Google). */
  claims?: number[];
}
interface HubMsg { t?: unknown; id?: unknown; key?: unknown; name?: unknown; code?: unknown; on?: unknown; hero?: unknown; save?: unknown; fights?: unknown; rules?: unknown; data?: unknown; recall?: unknown; product?: unknown; token?: unknown; v?: unknown; log?: unknown }

export interface HubOptions { now?: () => number; random?: () => number; relay?: CoopRelay; log?: (msg: string, error?: unknown) => void; recall?: RecallService | null; /** The shop's packs; without it phones hear nothing of a shop. */ packs?: PackService | null; /** The weekly crypt race; phones hear of it only while it is open. */ race?: RaceService | null }

export class TrashPullHub {
  readonly relay: CoopRelay;
  private readonly conns = new Map<RelayConn, ConnState>();
  private readonly online = new Map<string, Online>();
  private tickets: Ticket[] = [];
  private readonly waits: Record<"tank" | "healer" | "damage", number[]> = { tank: [], healer: [], damage: [] };
  private readonly invited = new Map<string, number>();
  private readonly reported = new Map<string, number[]>();
  private readonly recall: RecallService | null;
  private readonly packs: PackService | null;
  private readonly race: RaceService | null;
  private refundsAt = 0;
  private made: number[] = [];
  private lastPass = 0;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly log: (msg: string, error?: unknown) => void;

  constructor(private readonly store: HubStore, options: HubOptions = {}) {
    this.now = options.now ?? Date.now;
    this.random = options.random ?? (() => randomBytes(4).readUInt32BE(0) / 2 ** 32);
    this.relay = options.relay ?? new CoopRelay({ now: this.now });
    this.log = options.log ?? ((m, e) => console.error(m, e));
    this.recall = options.recall ?? null;
    this.packs = options.packs ?? null;
    this.race = options.race ?? null;
  }

  connect(conn: RelayConn): { message: (text: string) => void; closed: () => void } {
    const state: ConnState = { io: this.relay.connect(conn), player: null, chain: Promise.resolve(), count: 0, windowAt: this.now(), made: false };
    this.conns.set(conn, state);
    return {
      message: (text) => this.onMessage(conn, state, text),
      closed: () => this.onClosed(conn, state)
    };
  }

  /** Every ~33 ms: the relay's steps; once a second presence; every PASS_MS a matchmaking pass. */
  tick(): void {
    this.relay.tick();
    const now = this.now();
    if (now - this.lastPass >= PASS_MS) { this.lastPass = now; this.pass(); this.presence(); }
    if (this.packs && now - this.refundsAt >= REFUND_EVERY_MS) { this.refundsAt = now; void this.refunds(); }
  }

  /** Settled once every queued message has been handled (tests). */
  async idle(): Promise<void> { for (const s of this.conns.values()) await s.chain; }

  // ---- messages ----

  private onMessage(conn: RelayConn, state: ConnState, text: string): void {
    let msg: HubMsg;
    try { msg = JSON.parse(text) as HubMsg; } catch { state.io.message(text); return; }
    const t = typeof msg?.t === "string" ? msg.t : "";
    if (!HUB_TYPES.has(t)) { state.io.message(text); return; }
    const now = this.now();
    if (now - state.windowAt >= 1000) { state.windowAt = now; state.count = 0; }
    if (++state.count > MAX_HUB_MESSAGES_PER_SECOND) { conn.close(1008, "too many messages"); return; }
    // one message at a time per phone, in order, even when the database is slow
    state.chain = state.chain.then(() => this.handle(conn, state, t, msg)).catch((e) => { this.log("Trash Pull hub message failed", e); this.send(conn, { t: "err", e: "server" }); });
  }

  private async handle(conn: RelayConn, state: ConnState, t: string, msg: HubMsg): Promise<void> {
    if (t === "hello") return this.hello(conn, state, msg);
    const me = state.player ? this.online.get(state.player) : undefined;
    // matchmaking and the lobby list work for guests too (an account only adds friends)
    if (t === "lobbies") return this.send(conn, { t: "lobbies", list: this.lobbies(me, int(msg.rules, 0, 999, 0)) });
    if (t === "queue") return this.queue(conn, state, msg);
    if (t === "unqueue") { this.unqueue(conn); return this.send(conn, { t: "unqueued" }); }
    if (!me) return this.send(conn, { t: "err", e: "no-account" });
    const other = typeof msg.id === "string" && /^[a-f0-9]{16}$/.test(msg.id) ? msg.id : "";
    switch (t) {
      case "rename": {
        const name = cleanName(msg.name);
        if (!name || await this.store.reports(me.row.id, name) >= REPORTS_TO_RESET) return this.send(conn, { t: "err", e: "name" });
        me.row.name = name;
        await this.store.update(me.row.id, { name });
        this.sendMe(me);
        return this.refreshAll(me.row.id);
      }
      case "hide": {
        me.row.hidden = msg.on === true;
        await this.store.update(me.row.id, { hidden: me.row.hidden });
        this.sendMe(me);
        return this.presence();
      }
      case "friend": {
        let target: PlayerRow | null = null;
        if (typeof msg.code === "string") target = await this.store.byFriendCode(msg.code.trim().toUpperCase().slice(0, 8));
        else if (other) target = await this.store.player(other);
        if (!target || target.id === me.row.id) return this.send(conn, { t: "err", e: "no-player" });
        return this.befriend(me, target.id);
      }
      case "accept": return other ? this.befriend(me, other) : undefined;
      case "unfriend": case "decline": {
        if (!other) return;
        for (const [a, b] of [[me.row.id, other], [other, me.row.id]] as const) {
          const e = (await this.store.edges(a)).find((x) => x.fromId === a && x.toId === b);
          if (e && e.state !== "blocked") await this.store.dropEdge(a, b);
        }
        await this.refresh(me.row.id); return this.refresh(other);
      }
      case "block": {
        if (!other || other === me.row.id) return;
        await this.store.setEdge(me.row.id, other, "blocked");
        const back = (await this.store.edges(other)).find((x) => x.fromId === other && x.toId === me.row.id);
        if (back && back.state !== "blocked") await this.store.dropEdge(other, me.row.id);
        await this.refresh(me.row.id); return this.refresh(other);
      }
      case "unblock": {
        const e = me.edges.find((x) => x.fromId === me.row.id && x.toId === other);
        if (e?.state === "blocked") await this.store.dropEdge(me.row.id, other);
        return this.refresh(me.row.id);
      }
      case "report": return this.report(conn, me, other);
      case "invite": return this.invite(conn, me, other);
      case "save": {
        if (typeof msg.data !== "string" || msg.data.length > MAX_SAVE_BYTES) return this.send(conn, { t: "err", e: "save-size" });
        const at = new Date(this.now());
        await this.store.putSave(me.row.id, msg.data, at);
        return this.send(conn, { t: "saved", at: at.getTime() });
      }
      case "load": {
        const s = await this.store.save(me.row.id);
        return this.send(conn, { t: "cloud", data: s?.data ?? null, at: s ? s.at.getTime() : 0 });
      }
      case "pack": return this.pack(conn, state, me, msg);
      case "race": case "race-go": case "race-run": return this.raced(conn, me, t, msg);
      case "forget": {
        const friends = this.friendIds(me);
        await this.store.forget(me.row.id);
        await this.race?.forget(me.row.id);
        this.online.delete(me.row.id);
        for (const c of me.conns) { const st = this.conns.get(c); if (st) st.player = null; this.send(c, { t: "forgotten" }); }
        for (const f of friends) await this.refresh(f);
        return;
      }
    }
  }

  // ---- the shop's packs ----

  private shop(me: Online): Record<string, unknown> { return this.packs ? { shop: { ready: true, bought: me.coins ?? 0 } } : {}; }
  private async countCoins(me: Online): Promise<void> { if (this.packs) me.coins = await this.store.coins(me.row.id); }

  /** A paid pack from a phone: Google's word first, then the coins, once a token, then the pack is used up. "ok" only when it is counted. */
  private async pack(conn: RelayConn, state: ConnState, me: Online, msg: HubMsg): Promise<void> {
    const product = typeof msg.product === "string" ? msg.product : "", coins = Object.hasOwn(PACK_COINS, product) ? PACK_COINS[product]! : 0;
    if (!cleanToken(msg.token)) return;
    const token = msg.token, now = this.now(), answer = (ok: boolean) => this.send(conn, { t: "packed", token, ok, ...this.shop(me) });
    state.claims = (state.claims ?? []).filter((at) => now - at < 60_000);
    if (!this.packs || !coins || state.claims.length >= 10) return answer(false);
    state.claims.push(now);
    const hash = tokenHash(token);
    try {
      // counted before: a phone that lost our answer asks again. Someone else's is theirs
      const owner = await this.store.packOwner(hash);
      if (owner !== undefined) return answer(owner === me.row.id);
      const said = await this.packs.paid(product, token);
      if (!said.paid) return answer(false);
      if (!await this.store.addPack({ hash, playerId: me.row.id, product, coins: coins * said.quantity })) return answer(false);
    } catch (error) { this.log("Trash Pull pack check failed", error); return answer(false); }
    await this.countCoins(me);
    answer(true);
    for (const c of me.conns) if (c !== conn) this.sendMe(me, c);
    // the phone does this too: whoever comes second is refused, and nothing is lost by it
    await this.packs.consume(product, token).catch((error: unknown) => this.log("Trash Pull pack could not be used up", error));
  }

  private async refunds(): Promise<void> {
    try {
      const tokens = await this.packs!.voided(refundsSince(this.now()));
      for (const id of await this.store.refund(tokens.map(tokenHash))) {
        const me = this.online.get(id);
        if (me) { await this.countCoins(me); this.sendMe(me); }
      }
    } catch (error) { this.log("Trash Pull refunds could not be read", error); }
  }

  // ---- the weekly crypt race ----

  private async raced(conn: RelayConn, me: Online, t: string, msg: HubMsg): Promise<void> {
    const race = this.race;
    if (!race) return this.send(conn, { t: "race-no", e: "closed" });
    if (t === "race-go") {
      const go = await race.start(me.row.id, msg.v);
      return this.send(conn, typeof go === "string" ? { t: "race-no", e: go } : { t: "race-go", id: go.id, ...go.race });
    }
    if (t === "race-run") {
      const end = await race.finish(me.row.id, msg.id, msg.log);
      this.send(conn, { t: "race-end", id: msg.id, ...(typeof end === "string" ? { e: end } : end) });
    }
    const view = await race.view(me.row.id, new Set(this.friendIds(me)));
    this.send(conn, view ? { t: "race", ...view } : { t: "race-no", e: "closed" });
  }

  // ---- accounts ----

  private async hello(conn: RelayConn, state: ConnState, msg: HubMsg): Promise<void> {
    let row: PlayerRow | null = null, key: string | null = null, recalled = false;
    // Play Games Recall (services/play-games-recall.ts): a phone signed in to Play Games sends a one-time session id
    const recall = this.recall && (state.recalls ?? 0) < 3 && typeof msg.recall === "string" && msg.recall.length <= 512 ? msg.recall : null;
    if (recall) state.recalls = (state.recalls ?? 0) + 1;
    if (typeof msg.id === "string" && typeof msg.key === "string") {
      row = /^[a-f0-9]{16}$/.test(msg.id) ? await this.store.player(msg.id) : null;
      if (!row || !sameHash(row.keyHash, hashKey(msg.key.slice(0, 128)))) return this.send(conn, { t: "err", e: "bad-key" });
      if (recall) void this.knownRecall(conn, recall, row.id, msg.key.slice(0, 128));
    } else if (recall) {
      // a phone with no account yet: the account this Play Games player linked before, on any phone
      const found = await this.recall!.find(recall).catch((error: unknown) => { this.log("Play Games Recall lookup failed", error); return null; });
      const old = found ? await this.store.player(found.id) : null;
      if (found && old && sameHash(old.keyHash, hashKey(found.key))) { row = old; key = found.key; recalled = true; }
    }
    if (!row) {
      // a new guest account: at most one per connection and 30 a minute for the whole server
      const now = this.now();
      this.made = this.made.filter((at) => now - at < 60_000);
      if (state.made || this.made.length >= 30) return this.send(conn, { t: "err", e: "slow-down" });
      state.made = true; this.made.push(now);
      key = randomBytes(24).toString("hex");
      const id = randomBytes(8).toString("hex");
      let code = "";
      for (let tries = 0; tries < 8 && (!code || (await this.store.byFriendCode(code))); tries++) code = Array.from({ length: 6 }, () => CODE_LETTERS[Math.floor(this.random() * CODE_LETTERS.length)]).join("");
      const fresh = { id, keyHash: hashKey(key), name: cleanName(msg.name) ?? PLAIN_NAME, tag: String(1000 + Math.floor(this.random() * 9000)), friendCode: code };
      await this.store.create(fresh);
      row = await this.store.player(id);
      if (!row) return this.send(conn, { t: "err", e: "server" });
      if (recall) this.linkRecall(conn, recall, id, key);
    }
    if (state.player && state.player !== row.id) this.detach(conn, state);
    state.player = row.id;
    let me = this.online.get(row.id);
    if (!me) { me = { row, conns: new Set(), edges: await this.store.edges(row.id), pres: "", runCode: "" }; this.online.set(row.id, me); }
    me.conns.add(conn);
    await this.countCoins(me);
    this.sendMe(me, conn, key, recalled);
    await this.sendFriends(me, conn);
    this.presence();
  }

  /**
   * A phone with an account sent a Recall session. When this Play Games player is already linked to another live account
   * (the phone made a guest account before Play Games answered, or holds a second account), nothing is replaced: the
   * phone is told and asks the player which one to keep. Otherwise the link is stored.
   */
  private async knownRecall(conn: RelayConn, session: string, id: string, key: string): Promise<void> {
    try {
      const found = await this.recall!.find(session);
      if (found && found.id !== id) {
        const other = await this.store.player(found.id);
        if (other && sameHash(other.keyHash, hashKey(found.key))) return this.send(conn, { t: "recall-offer", name: other.name, tag: other.tag });
      }
      this.linkRecall(conn, session, id, key);
    } catch (error) { this.log("Play Games Recall lookup failed", error); }
  }

  /** Store the Play Games link in the background; the phone hears "linked" and stops sending Recall sessions. */
  private linkRecall(conn: RelayConn, session: string, id: string, key: string): void {
    void this.recall?.link(session, id, key)
      .then((ok) => { if (ok) this.send(conn, { t: "linked" }); })
      .catch((error: unknown) => this.log("Play Games Recall link failed", error));
  }

  private sendMe(me: Online, only?: RelayConn, key?: string | null, recalled = false): void {
    const msg = { t: "me", id: me.row.id, name: me.row.name, tag: me.row.tag, code: me.row.friendCode, hidden: me.row.hidden, ...this.shop(me), ...(this.race?.open() ? { race: true } : {}), ...(key ? { key } : {}), ...(recalled ? { recalled: true } : {}) };
    if (only) this.send(only, msg); else for (const c of me.conns) this.send(c, msg);
  }

  private detach(conn: RelayConn, state: ConnState): void {
    const me = state.player ? this.online.get(state.player) : undefined;
    state.player = null;
    if (!me) return;
    me.conns.delete(conn);
    if (!me.conns.size) {
      this.online.delete(me.row.id);
      me.row.lastSeen = new Date(this.now());
      // gone: friends see "offline, last seen now" at once
      for (const f of this.friendIds(me)) for (const c of this.online.get(f)?.conns ?? []) this.send(c, { t: "pres", id: me.row.id, st: "off", at: me.row.lastSeen.getTime() });
      void this.store.update(me.row.id, { lastSeen: me.row.lastSeen }).catch((e) => this.log("Trash Pull lastSeen failed", e));
    }
  }

  private onClosed(conn: RelayConn, state: ConnState): void {
    this.unqueue(conn);
    this.detach(conn, state);
    state.io.closed();
    this.conns.delete(conn);
    this.presence();
  }

  // ---- friends ----

  /** A player's name was reported. The second player to do so has it taken off: nobody has to read it while it waits for a person. */
  private async report(conn: RelayConn, me: Online, other: string): Promise<void> {
    const now = this.now(), mine = (this.reported.get(me.row.id) ?? []).filter((at) => now - at < 86_400_000);
    const them = other && other !== me.row.id && mine.length < REPORTS_A_DAY ? await this.store.player(other) : null;
    if (!them) return;
    this.reported.set(me.row.id, [...mine, now]);
    this.send(conn, { t: "reported", id: other });
    if (them.name === PLAIN_NAME) return;
    await this.store.report(me.row.id, other, them.name);
    if (await this.store.reports(other, them.name) < REPORTS_TO_RESET) return;
    await this.store.update(other, { name: PLAIN_NAME });
    const live = this.online.get(other);
    if (!live) return;
    live.row.name = PLAIN_NAME;
    for (const c of live.conns) this.send(c, { t: "renamed" });
    this.sendMe(live);
    await this.refreshAll(other);
  }

  private friendIds(me: Online): string[] {
    return me.edges.filter((e) => e.state === "friend" && e.fromId === me.row.id).map((e) => e.toId);
  }
  private blocks(me: Online, other: string): boolean {
    return me.edges.some((e) => e.state === "blocked" && ((e.fromId === me.row.id && e.toId === other) || (e.fromId === other && e.toId === me.row.id)));
  }

  private async befriend(me: Online, other: string): Promise<void> {
    me.edges = await this.store.edges(me.row.id);
    const conn = [...me.conns][0];
    if (this.blocks(me, other)) { if (conn) this.send(conn, { t: "err", e: "blocked" }); return; }
    const theirs = me.edges.find((e) => e.fromId === other && e.toId === me.row.id);
    const mine = me.edges.find((e) => e.fromId === me.row.id && e.toId === other);
    if (mine?.state === "friend") return;
    if (this.friendIds(me).length >= MAX_FRIENDS) { if (conn) this.send(conn, { t: "err", e: "friends-full" }); return; }
    if (theirs?.state === "asked") { await this.store.setEdge(me.row.id, other, "friend"); await this.store.setEdge(other, me.row.id, "friend"); }
    else await this.store.setEdge(me.row.id, other, "asked");
    await this.refresh(me.row.id);
    await this.refresh(other);
  }

  /** Re-read a player's edges and send their friends list (when they are online). */
  private async refresh(id: string): Promise<void> {
    const p = this.online.get(id);
    if (!p) return;
    p.edges = await this.store.edges(id);
    await this.sendFriends(p);
  }
  private async refreshAll(id: string): Promise<void> {
    const p = this.online.get(id);
    if (!p) return;
    for (const f of this.friendIds(p)) await this.refresh(f);
  }

  /** The friends list: friends, requests in and out, blocked players and "played with", each with their status. */
  private async sendFriends(me: Online, only?: RelayConn): Promise<void> {
    const ids = new Set<string>();
    for (const e of me.edges) ids.add(e.fromId === me.row.id ? e.toId : e.fromId);
    for (const r of me.row.recent) ids.add(r);
    ids.delete(me.row.id);
    const rows = new Map((await this.store.players([...ids])).map((r) => [r.id, r]));
    const list = [];
    for (const [id, row] of rows) {
      const mine = me.edges.find((e) => e.fromId === me.row.id && e.toId === id), theirs = me.edges.find((e) => e.fromId === id && e.toId === me.row.id);
      const state = mine?.state === "blocked" ? "blocked" : mine?.state === "friend" ? "friend" : mine?.state === "asked" ? "out" : theirs?.state === "asked" ? "in" : theirs?.state === "blocked" ? null : "played";
      if (!state) continue;
      list.push({ id, name: row.name, tag: row.tag, state, ...(state === "friend" ? this.status(row) : {}) });
    }
    const msg = { t: "friends", list, played: me.row.recent.filter((r) => rows.has(r)) };
    if (only) this.send(only, msg); else for (const c of me.conns) this.send(c, msg);
  }

  // ---- presence ----

  /** What a friend sees: offline (last seen), online, in a lobby (with a free seat: its code) or in a run. */
  private status(row: PlayerRow): Record<string, unknown> {
    const p = this.online.get(row.id);
    if (!p || p.row.hidden) return { st: "off", at: (p?.row.lastSeen ?? row.lastSeen).getTime() };
    let room: RoomInfo | null = null;
    for (const c of p.conns) { room = this.relay.where(c); if (room) break; }
    if (!room) return { st: "on" };
    if (room.phase === "run") return { st: "run", fight: room.dungeon };
    return { st: "lobby", fight: room.dungeon, heroic: room.heroic, seats: room.seats.length, ...(room.seats.length < PARTY && !room.matched ? { room: room.code } : {}) };
  }

  /** Push each online player's status change to their online friends, and note who ran together. */
  private presence(): void {
    for (const p of this.online.values()) {
      const st = this.status(p.row), key = JSON.stringify(st);
      if (st["st"] === "run") this.notePlayedWith(p);
      if (key === p.pres) continue;
      p.pres = key;
      for (const f of this.friendIds(p)) {
        const friend = this.online.get(f);
        if (friend) for (const c of friend.conns) this.send(c, { t: "pres", id: p.row.id, ...st });
      }
    }
  }

  private notePlayedWith(p: Online): void {
    let room: RoomInfo | null = null;
    for (const c of p.conns) { room = this.relay.where(c); if (room) break; }
    if (!room || p.runCode === `${room.code}:${room.seats.length}`) return;
    p.runCode = `${room.code}:${room.seats.length}`;
    const others: string[] = [];
    for (const s of room.seats) {
      const id = s.conn ? this.conns.get(s.conn)?.player : null;
      if (id && id !== p.row.id) others.push(id);
    }
    if (!others.length) return;
    p.row.recent = [...others, ...p.row.recent.filter((r) => !others.includes(r))].slice(0, 20);
    void this.store.update(p.row.id, { recent: p.row.recent }).catch((e) => this.log("Trash Pull recent failed", e));
    // the phone shows "Add" for these partners on the run's result (9 Dec 2026), so it needs the fresh "played with" list now
    void this.sendFriends(p).catch((e) => this.log("Trash Pull friends refresh failed", e));
  }

  private invite(conn: RelayConn, me: Online, other: string): void {
    const room = [...me.conns].map((c) => this.relay.where(c)).find((r) => r) ?? null;
    if (!room || room.phase !== "lobby" || room.seats.length >= PARTY) return this.send(conn, { t: "err", e: "no-lobby" });
    if (!this.friendIds(me).includes(other)) return this.send(conn, { t: "err", e: "not-friend" });
    const key = `${me.row.id}>${other}`, now = this.now();
    if (now - (this.invited.get(key) ?? 0) < 10_000) return;
    this.invited.set(key, now);
    const friend = this.online.get(other);
    if (!friend || friend.row.hidden) return this.send(conn, { t: "err", e: "friend-off" });
    for (const c of friend.conns) this.send(c, { t: "invited", from: { id: me.row.id, name: me.row.name, tag: me.row.tag }, room: room.code, fight: room.dungeon, heroic: room.heroic });
    this.send(conn, { t: "sent", id: other });
  }

  // ---- the lobby browser ----

  private lobbies(me: Online | undefined, rules: number): Record<string, unknown>[] {
    const friends = new Set(me ? this.friendIds(me) : []);
    return this.relay.openRooms()
      .filter((r) => (r.seats[r.host]?.rules ?? 0) === rules)
      .map((r) => {
        const levels = r.seats.map((s) => s.level), roles = { tank: 0, healer: 0, damage: 0 };
        for (const s of r.seats) roles[ROLE_OF.get(s.hero) ?? "damage"]++;
        const friend = r.seats.some((s) => !!s.conn && friends.has(this.conns.get(s.conn)?.player ?? ""));
        return { room: r.code, fight: r.dungeon, heroic: r.heroic, seats: r.seats.length, lo: Math.min(...levels), hi: Math.max(...levels), roles, host: r.seats[r.host]?.name ?? "", friend };
      })
      .sort((a, b) => Number(b.friend) - Number(a.friend) || b.seats - a.seats)
      .slice(0, 50);
  }

  // ---- matchmaking ----

  private queue(conn: RelayConn, state: ConnState, msg: HubMsg): void {
    if (this.relay.where(conn)) return this.send(conn, { t: "err", e: "in-room" });
    const hero = typeof msg.hero === "string" && HERO_IDS.has(msg.hero) ? msg.hero : "";
    const save = msg.save && typeof msg.save === "object" ? msg.save as Record<string, unknown> : null;
    if (!hero || !save || JSON.stringify(save).length > 6_000) return this.send(conn, { t: "err", e: "bad" });
    const fights: Fight[] = [];
    if (Array.isArray(msg.fights)) for (const f of msg.fights.slice(0, 40) as unknown[]) {
      const o = f && typeof f === "object" ? f as Record<string, unknown> : {};
      if (typeof o["id"] === "string" && /^[a-z]{2,20}-\d{1,2}$/.test(o["id"])) fights.push({ id: o["id"], level: int(o["level"], 1, 99, 1), raid: o["raid"] === true });
    }
    const level = int(save["level"], 1, 99, 1);
    const ok = fights.filter((f) => f.level <= level + LEVEL_SPREAD);
    if (!ok.length) return this.send(conn, { t: "err", e: "no-fight" });
    const me = state.player ? this.online.get(state.player) : undefined;
    this.unqueue(conn);
    const name = me?.row.name ?? (cleanName(msg.name) ?? "Adventurer");
    this.tickets.push({ conn, player: state.player ?? "", name, hero, save, level, rules: int(msg.rules, 0, 999, 0), role: ROLE_OF.get(hero) ?? "damage", fights: ok, since: this.now() });
    this.sendQueued(this.tickets[this.tickets.length - 1]!);
  }

  private unqueue(conn: RelayConn): void { this.tickets = this.tickets.filter((t) => t.conn !== conn); }

  /** The typical wait for each role (median of the last matches; null before there are any), and the role most needed. */
  private estimates(): { est: Record<string, number | null>; short: string | null } {
    const est: Record<string, number | null> = {};
    for (const [role, list] of Object.entries(this.waits)) {
      const sorted = [...list].sort((a, b) => a - b);
      est[role] = sorted.length ? Math.round(sorted[sorted.length >> 1]! / 1000) : null;
    }
    const count = { tank: 0, healer: 0, damage: 0 };
    for (const t of this.tickets) count[t.role]++;
    const need = [["tank", count.tank], ["healer", count.healer], ["damage", count.damage / 3]] as const;
    const short = this.tickets.length ? [...need].sort((a, b) => a[1] - b[1])[0]![0] : null;
    return { est, short };
  }
  private sendQueued(t: Ticket): void {
    this.send(t.conn, { t: "queued", wait: Math.round((this.now() - t.since) / 1000), players: this.tickets.length, ...this.estimates() });
  }

  /** One matchmaking pass: free seats in public lobbies first (backfill), then new parties, relaxing as tickets wait. */
  pass(): void {
    const now = this.now();
    this.tickets = this.tickets.filter((t) => this.conns.has(t.conn));
    // backfill: oldest tickets first
    for (const t of [...this.tickets].sort((a, b) => a.since - b.since)) {
      const room = this.relay.openRooms().find((r) => this.fits(t, r, now));
      if (!room) continue;
      this.take([t], room.dungeon, now, room.code);
    }
    // new parties: the oldest ticket's fights, in its order of preference
    for (let guard = 0; guard < 50; guard++) {
      const oldest = [...this.tickets].sort((a, b) => a.since - b.since);
      let formed = false;
      for (const anchor of oldest) {
        for (const fight of anchor.fights) {
          const group = this.group(anchor, fight, oldest, now);
          if (group) { this.take(group, fight.id, now); formed = true; break; }
        }
        if (formed) break;
      }
      if (!formed) break;
    }
    for (const t of this.tickets) this.sendQueued(t);
  }

  /** Whether a ticket can take a free seat in a public lobby: same rules, its fight, levels close, roles not doubled early. */
  private fits(t: Ticket, r: RoomInfo, now: number): boolean {
    if (r.phase !== "lobby" || r.seats.length >= PARTY || (r.seats[r.host]?.rules ?? 0) !== t.rules) return false;
    const fight = t.fights.find((f) => f.id === r.dungeon);
    if (!fight) return false;
    const levels = [...r.seats.map((s) => s.level), t.level];
    if (Math.max(...levels) - Math.min(...levels) > LEVEL_SPREAD || fight.level > Math.min(...levels) + LEVEL_SPREAD) return false;
    if (t.role !== "damage" && now - t.since < RELAX_ROLES_MS && r.seats.some((s) => ROLE_OF.get(s.hero) === t.role)) return false;
    return true;
  }

  /** A party for `fight` around `anchor`: one tank, one healer, three damage at first; any roles and fewer heroes later. */
  private group(anchor: Ticket, fight: Fight, pool: Ticket[], now: number): Ticket[] | null {
    const waited = now - anchor.since;
    const relaxRoles = waited >= RELAX_ROLES_MS;
    const min = fight.raid ? (waited >= RELAX_RAID_MS ? 3 : PARTY) : waited >= DUO_DUNGEON_MS ? 2 : waited >= RELAX_ROLES_MS ? 3 : PARTY;
    const cap = { tank: 1, healer: 1, damage: 3 };
    const group: Ticket[] = [];
    let lo = Infinity, hi = -Infinity;
    for (const t of [anchor, ...pool.filter((p) => p !== anchor)]) {
      if (group.length >= PARTY) break;
      if (t.rules !== anchor.rules || !t.fights.some((f) => f.id === fight.id)) continue;
      const nlo = Math.min(lo, t.level), nhi = Math.max(hi, t.level);
      if (nhi - nlo > LEVEL_SPREAD || fight.level > nlo + LEVEL_SPREAD) continue;
      if (!relaxRoles && group.filter((g) => g.role === t.role).length >= cap[t.role]) continue;
      group.push(t); lo = nlo; hi = nhi;
    }
    return group.length >= min ? group : null;
  }

  /** Seat a group: in an existing lobby (backfill) or a new public room with a ready check. */
  private take(group: Ticket[], fight: string, now: number, code?: string): void {
    this.tickets = this.tickets.filter((t) => !group.includes(t));
    let room = code;
    for (const t of group) {
      const io = this.conns.get(t.conn)?.io;
      if (!io) continue;
      if (!room) {
        io.message(JSON.stringify({ t: "create", name: t.name, hero: t.hero, save: t.save, dungeon: fight, public: true }));
        room = this.relay.where(t.conn)?.code;
        if (!room) return;
      } else io.message(JSON.stringify({ t: "join", code: room, name: t.name, hero: t.hero, save: t.save }));
      const list = this.waits[t.role];
      list.push(now - t.since);
      if (list.length > 20) list.shift();
      this.send(t.conn, { t: "matched", room, fight });
    }
    if (room && !code) this.relay.matched(room);
  }

  private send(conn: RelayConn, msg: Record<string, unknown>): void { try { conn.send(JSON.stringify(msg)); } catch { /* a closing socket */ } }
}

const HUB_TYPES = new Set(["hello", "rename", "hide", "friend", "accept", "decline", "unfriend", "block", "unblock", "report", "invite", "lobbies", "queue", "unqueue", "save", "load", "pack", "race", "race-go", "race-run", "forget"]);
const int = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : fallback;
