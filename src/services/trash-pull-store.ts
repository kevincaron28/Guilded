// Where Trash Pull's online players live (services/trash-pull-hub.ts): the database for the bot, memory for tests.
import type { PrismaClient } from "../generated/prisma/client.js";

export interface PlayerRow {
  id: string; keyHash: string; name: string; tag: string; friendCode: string; hidden: boolean; recent: string[]; lastSeen: Date;
}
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
  /** The account, its save and every edge from or to it. */
  forget(id: string): Promise<void>;
}

export class MemoryStore implements HubStore {
  readonly rows = new Map<string, PlayerRow>();
  readonly edgeRows = new Map<string, Edge>();
  readonly saves = new Map<string, { data: string; at: Date }>();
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
  async forget(id: string) {
    this.rows.delete(id); this.saves.delete(id);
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
  async forget(id: string) {
    await this.db.$transaction([
      this.db.trashPullFriend.deleteMany({ where: { OR: [{ fromId: id }, { toId: id }] } }),
      this.db.trashPullPlayer.deleteMany({ where: { id } })
    ]);
  }
}
