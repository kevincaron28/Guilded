// Where Trash Pull's online players live (services/trash-pull-hub.ts): the database for the bot, memory for tests.
import type { PrismaClient } from "../generated/prisma/client.js";

export interface PlayerRow {
  id: string; keyHash: string; name: string; tag: string; friendCode: string; hidden: boolean; recent: string[]; lastSeen: Date;
}
/** A counted pack of Shinies (services/trash-pull-packs.ts), by its purchase token's hash. */
export interface PackRow { hash: string; playerId: string; product: string; coins: number }
export type EdgeState = "asked" | "friend" | "blocked";
export interface Edge { fromId: string; toId: string; state: EdgeState }

export interface HubStore {
  create(p: Omit<PlayerRow, "lastSeen" | "hidden" | "recent">): Promise<void>;
  player(id: string): Promise<PlayerRow | null>;
  players(ids: string[]): Promise<PlayerRow[]>;
  byFriendCode(code: string): Promise<PlayerRow | null>;
  update(id: string, data: Partial<Pick<PlayerRow, "name" | "tag" | "hidden" | "recent" | "lastSeen">>): Promise<void>;
  /** Every edge from or to a player. */
  edges(id: string): Promise<Edge[]>;
  setEdge(fromId: string, toId: string, state: EdgeState): Promise<void>;
  dropEdge(fromId: string, toId: string): Promise<void>;
  save(id: string): Promise<{ data: string; at: Date } | null>;
  putSave(id: string, data: string, at: Date): Promise<void>;
  /** Keeps that `fromId` reported this player's name (one report each, the newest). */
  report(fromId: string, toId: string, name: string): Promise<void>;
  /** How many players reported this player under this name. */
  reports(toId: string, name: string): Promise<number>;
  /** Counts a pack. False when its token was counted before, for anyone. */
  addPack(p: PackRow): Promise<boolean>;
  /** Whose a counted token is (null: nobody's any more), or undefined when it was never counted. */
  packOwner(hash: string): Promise<string | null | undefined>;
  /** All the coins this player bought, refunds taken off. */
  coins(playerId: string): Promise<number>;
  /** Marks these tokens refunded; the players whose coins changed. */
  refund(hashes: string[]): Promise<string[]>;
  /** The account, its save and every edge from or to it. A counted pack stays counted, with nobody's name on it. */
  forget(id: string): Promise<void>;
}

export class MemoryStore implements HubStore {
  readonly rows = new Map<string, PlayerRow>();
  readonly edgeRows = new Map<string, Edge>();
  readonly saves = new Map<string, { data: string; at: Date }>();
  readonly reportRows = new Map<string, { fromId: string; toId: string; name: string }>();
  readonly packs = new Map<string, Omit<PackRow, "playerId"> & { playerId: string | null; refunded: boolean }>();
  async create(p: Omit<PlayerRow, "lastSeen" | "hidden" | "recent">) { this.rows.set(p.id, { ...p, hidden: false, recent: [], lastSeen: new Date() }); }
  async player(id: string) { return this.rows.get(id) ?? null; }
  async players(ids: string[]) { return ids.map((i) => this.rows.get(i)).filter((r): r is PlayerRow => !!r); }
  async byFriendCode(code: string) { return [...this.rows.values()].find((r) => r.friendCode === code) ?? null; }
  async update(id: string, data: Partial<PlayerRow>) { const r = this.rows.get(id); if (r) Object.assign(r, data); }
  async edges(id: string) { return [...this.edgeRows.values()].filter((e) => e.fromId === id || e.toId === id); }
  async setEdge(fromId: string, toId: string, state: EdgeState) { this.edgeRows.set(`${fromId}>${toId}`, { fromId, toId, state }); }
  async dropEdge(fromId: string, toId: string) { this.edgeRows.delete(`${fromId}>${toId}`); }
  async save(id: string) { return this.saves.get(id) ?? null; }
  async putSave(id: string, data: string, at: Date) { this.saves.set(id, { data, at }); }
  async report(fromId: string, toId: string, name: string) { this.reportRows.set(`${fromId}>${toId}`, { fromId, toId, name }); }
  async reports(toId: string, name: string) { return [...this.reportRows.values()].filter((r) => r.toId === toId && r.name === name).length; }
  async addPack(p: PackRow) { if (this.packs.has(p.hash)) return false; this.packs.set(p.hash, { ...p, refunded: false }); return true; }
  async packOwner(hash: string) { return this.packs.get(hash)?.playerId; }
  async coins(playerId: string) { return [...this.packs.values()].filter((p) => p.playerId === playerId && !p.refunded).reduce((n, p) => n + p.coins, 0); }
  async refund(hashes: string[]) {
    const now = hashes.map((h) => this.packs.get(h)).filter((p) => !!p && !p.refunded);
    for (const p of now) p!.refunded = true;
    return [...new Set(now.map((p) => p!.playerId).filter((x): x is string => !!x))];
  }
  async forget(id: string) {
    this.rows.delete(id); this.saves.delete(id);
    for (const p of this.packs.values()) if (p.playerId === id) p.playerId = null;
    for (const [k, r] of this.reportRows) if (r.fromId === id || r.toId === id) this.reportRows.delete(k);
    for (const [k, e] of this.edgeRows) if (e.fromId === id || e.toId === id) this.edgeRows.delete(k);
  }
}

const SELECT = { id: true, keyHash: true, name: true, tag: true, friendCode: true, hidden: true, recent: true, lastSeen: true } as const;

export class PrismaStore implements HubStore {
  constructor(private readonly db: PrismaClient) {}
  async create(p: Omit<PlayerRow, "lastSeen" | "hidden" | "recent">) { await this.db.trashPullPlayer.create({ data: p }); }
  async player(id: string) { return this.db.trashPullPlayer.findUnique({ where: { id }, select: SELECT }); }
  async players(ids: string[]) { return ids.length ? this.db.trashPullPlayer.findMany({ where: { id: { in: ids } }, select: SELECT }) : []; }
  async byFriendCode(code: string) { return this.db.trashPullPlayer.findUnique({ where: { friendCode: code }, select: SELECT }); }
  async update(id: string, data: Partial<Pick<PlayerRow, "name" | "tag" | "hidden" | "recent" | "lastSeen">>) {
    await this.db.trashPullPlayer.updateMany({ where: { id }, data });
  }
  async edges(id: string) {
    const rows = await this.db.trashPullFriend.findMany({ where: { OR: [{ fromId: id }, { toId: id }] }, take: 1000 });
    return rows.map((r) => ({ fromId: r.fromId, toId: r.toId, state: r.state as EdgeState }));
  }
  async setEdge(fromId: string, toId: string, state: EdgeState) {
    await this.db.trashPullFriend.upsert({ where: { fromId_toId: { fromId, toId } }, create: { fromId, toId, state }, update: { state } });
  }
  async dropEdge(fromId: string, toId: string) { await this.db.trashPullFriend.deleteMany({ where: { fromId, toId } }); }
  async save(id: string) {
    const r = await this.db.trashPullPlayer.findUnique({ where: { id }, select: { saveData: true, saveAt: true } });
    return r?.saveData && r.saveAt ? { data: r.saveData, at: r.saveAt } : null;
  }
  async putSave(id: string, data: string, at: Date) { await this.db.trashPullPlayer.updateMany({ where: { id }, data: { saveData: data, saveAt: at } }); }
  async report(fromId: string, toId: string, name: string) {
    await this.db.trashPullReport.upsert({ where: { fromId_toId: { fromId, toId } }, create: { fromId, toId, name }, update: { name } });
  }
  async reports(toId: string, name: string) { return this.db.trashPullReport.count({ where: { toId, name } }); }
  async addPack(p: PackRow) {
    const made = await this.db.trashPullPack.createMany({ data: [p], skipDuplicates: true });
    return made.count === 1;
  }
  async packOwner(hash: string) { return (await this.db.trashPullPack.findUnique({ where: { hash }, select: { playerId: true } }))?.playerId; }
  async coins(playerId: string) {
    const sum = await this.db.trashPullPack.aggregate({ where: { playerId, refundedAt: null }, _sum: { coins: true } });
    return sum._sum.coins ?? 0;
  }
  async refund(hashes: string[]) {
    if (!hashes.length) return [];
    const rows = await this.db.trashPullPack.findMany({ where: { hash: { in: hashes }, refundedAt: null }, select: { hash: true, playerId: true } });
    if (rows.length) await this.db.trashPullPack.updateMany({ where: { hash: { in: rows.map((r) => r.hash) }, refundedAt: null }, data: { refundedAt: new Date() } });
    return [...new Set(rows.map((r) => r.playerId).filter((x): x is string => !!x))];
  }
  async forget(id: string) {
    await this.db.$transaction([
      this.db.trashPullPack.updateMany({ where: { playerId: id }, data: { playerId: null } }),
      this.db.trashPullFriend.deleteMany({ where: { OR: [{ fromId: id }, { toId: id }] } }),
      this.db.trashPullReport.deleteMany({ where: { OR: [{ fromId: id }, { toId: id }] } }),
      this.db.trashPullPlayer.deleteMany({ where: { id } })
    ]);
  }
}
