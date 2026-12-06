/* eslint-disable @typescript-eslint/no-explicit-any -- an in-memory fake of the few Prisma calls the service makes */
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];
vi.mock("../src/services/character-move.js", () => ({
  WITH_DETACHED: { OR: [{ detachedAt: null }, { detachedAt: { not: null } }] },
  detachCharacter: vi.fn(async () => { calls.push("detach"); return { fromMemberId: "m-from" }; }),
  holdingMember: vi.fn(async (_tx: unknown, guildId: string) => ({ id: `hold-${guildId}` })),
  moveCharacter: vi.fn(async () => { calls.push("move"); return { character: {}, fromMemberId: "m-from", wasDetached: true }; })
}));
const { transferChoices, createTransfer, decideTransfer, executeTransfer, expireTransfers, MAX_OPEN_TRANSFERS } = await import("../src/services/character-transfer.js");

const NOW = new Date("2026-12-10T12:00:00Z");

function world(over: { roster?: string[]; taken?: any[]; failMove?: boolean } = {}) {
  const transfers: any[] = [];
  const char = { id: "c1", name: "Kev Caron", displayName: null, realm: "Forever", gameEdition: "forever", guildId: "g-from", memberId: "m-from", detachedAt: null, wowId: null };
  const updates: any[] = [];
  const db: any = {
    guild: { findUnique: async () => ({ discordId: "d-from" }) },
    character: {
      findMany: async ({ where }: any) => where.guildId === "g-to" ? over.taken ?? [] : [char],
      findUnique: async () => ({ ...char, ...(updates.length ? { guildId: "g-to", memberId: "m-to" } : {}) }),
      update: async ({ data }: any) => { updates.push(data); return char; }
    },
    member: {
      findMany: async () => [{ id: "m-to", guildId: "g-to", guild: { name: "Other Server" } }],
      findFirst: async () => ({ id: "m-to" }),
      findUnique: async () => ({ id: "m-to", guildId: "g-to", discordUserId: "u1", status: "ACTIVE" })
    },
    guildRosterEntry: {
      findMany: async () => (over.roster ?? ["kev caron"]).map((nameKey) => ({ nameKey })),
      findFirst: async () => (over.roster ?? ["kev caron"]).length ? { id: "r1" } : null
    },
    characterTransfer: {
      findMany: async ({ where }: any) => transfers.filter((t) => t.status === "PENDING" && (where.OR as any[]).some((c) => c.characterId === t.characterId || c.requesterDiscordId === t.requesterDiscordId)),
      create: async ({ data }: any) => { const row = { id: `t${transfers.length + 1}`, status: "PENDING", fromApprovedAt: null, toApprovedAt: null, fromApprovedBy: null, toApprovedBy: null, ...data }; transfers.push(row); return row; },
      findUnique: async ({ where }: any) => transfers.find((t) => t.id === where.id) ?? null,
      findUniqueOrThrow: async ({ where }: any) => transfers.find((t) => t.id === where.id),
      update: async ({ where, data }: any) => Object.assign(transfers.find((t) => t.id === where.id), data),
      updateMany: async ({ where, data }: any) => {
        const rows = transfers.filter((t) => (!where.id || t.id === where.id) && (!where.status || t.status === where.status) && (!where.expiresAt?.lte || t.expiresAt <= where.expiresAt.lte));
        rows.forEach((row) => Object.assign(row, data));
        return { count: rows.length };
      }
    },
    characterVerifyClaim: { upsert: async () => { calls.push("claim"); } },
    characterLinkConflict: { deleteMany: async () => undefined }, characterRankSeen: { deleteMany: async () => undefined },
    raidSignup: { updateMany: async () => { calls.push("signups"); } }, raidCoreMember: { updateMany: async () => undefined }, activityCoreMember: { updateMany: async () => undefined },
    activityResponse: { updateMany: async () => undefined }, application: { updateMany: async () => undefined },
    characterPicture: { updateMany: async () => { calls.push("picture"); } }
  };
  db.$transaction = async (work: any) => { if (over.failMove) throw new Error("boom"); return work(db); };
  return { db, transfers, updates };
}

const request = (db: any, characterId = "c1") => createTransfer(db, { discordUserId: "u1", fromGuildId: "g-from", fromMemberId: "m-from", characterId, toGuildId: "g-to", now: NOW });

describe("character transfer between servers", () => {
  beforeEach(() => { calls.length = 0; });

  it("offers a character only to a server whose guild roster has it and where the name is free", async () => {
    const input = { discordUserId: "u1", fromGuildId: "g-from", fromMemberId: "m-from" };
    expect(await transferChoices(world().db, input)).toEqual([{ characterId: "c1", name: "Kev Caron", toGuildId: "g-to", toGuildName: "Other Server" }]);
    expect(await transferChoices(world({ roster: [] }).db, input)).toEqual([]);
    expect(await transferChoices(world({ taken: [{ name: "Kev Caron", realm: "Forever", gameEdition: "forever", wowId: null }] }).db, input)).toEqual([]);
  });

  it("takes one open request per character and a few per member", async () => {
    const { db } = world();
    const first = await request(db);
    expect(first.status).toBe("created");
    expect(await request(db)).toEqual({ status: "refused", reason: "already-open" });
    expect(MAX_OPEN_TRANSFERS).toBe(3);
    expect(await request(db, "nobody")).toEqual({ status: "refused", reason: "not-possible" });
  });

  it("needs both servers to approve, and not the member who asked", async () => {
    const { db } = world();
    const { transfer } = await request(db) as any;
    expect(await decideTransfer(db, { id: transfer.id, side: "from", officerDiscordId: "u1", approve: true, now: NOW })).toEqual({ status: "own-request" });
    const first = await decideTransfer(db, { id: transfer.id, side: "from", officerDiscordId: "o1", approve: true, now: NOW });
    expect(first.status).toBe("waiting");
    expect(calls).not.toContain("move");
    // One officer of both servers cannot be both approvals.
    expect(await decideTransfer(db, { id: transfer.id, side: "to", officerDiscordId: "o1", approve: true, now: NOW })).toEqual({ status: "own-request" });
    expect(calls).not.toContain("move");
    const done = await decideTransfer(db, { id: transfer.id, side: "to", officerDiscordId: "o2", approve: true, now: NOW });
    expect(done.status).toBe("done");
    expect(calls).toEqual(["detach", "claim", "signups", "picture", "move"]);
  });

  it("closes a request that an officer refuses, and one that waited more than a week", async () => {
    const { db, transfers } = world();
    const { transfer } = await request(db) as any;
    expect((await decideTransfer(db, { id: transfer.id, side: "to", officerDiscordId: "o2", approve: false, now: NOW })).status).toBe("refused");
    expect(transfers[0].status).toBe("REFUSED");
    expect(await decideTransfer(db, { id: transfer.id, side: "from", officerDiscordId: "o1", approve: true, now: NOW })).toEqual({ status: "gone" });
    const later = world();
    const { transfer: old } = await request(later.db) as any;
    expect(await decideTransfer(later.db, { id: old.id, side: "from", officerDiscordId: "o1", approve: true, now: new Date(NOW.getTime() + 8 * 86_400_000) })).toEqual({ status: "expired" });
    expect(await expireTransfers(later.db, NOW)).toBe(0);
  });

  it("fails without moving anything when the destination changed or the database refuses", async () => {
    const changed = world();
    const { transfer } = await request(changed.db) as any;
    changed.db.guildRosterEntry.findFirst = async () => null;
    const outcome = await executeTransfer(changed.db, transfer.id, NOW) as any;
    expect(outcome.status).toBe("failed");
    expect(outcome.reason).toMatch(/roster/);
    expect(calls).toEqual([]);
    const broken = world({ failMove: true });
    const { transfer: other } = await request(broken.db) as any;
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(((await executeTransfer(broken.db, other.id, NOW)) as any).status).toBe("failed");
  });
});
