import { describe, expect, it, vi } from "vitest";
import { parseAddonSnapshot } from "../src/integrations/addon.js";
import { relayProfessions } from "../src/services/profession-relay.js";

describe("profession-only officer relay", () => {
  it("updates skills while leaving an included ledger pending for review", async () => {
    const tx = {
      $executeRaw: vi.fn(),
      guildSettings: { findUnique: async () => null },
      character: { findMany: async () => [{ id: "c", name: "Ray", realm: "R" }], findUnique: async () => ({ professionsUpdatedAt: null }), update: vi.fn() },
      professionSkill: { deleteMany: vi.fn(), upsert: vi.fn() },
      recipeKnown: { deleteMany: vi.fn() }, professionCooldown: { deleteMany: vi.fn() },
      epgpTransaction: { create: vi.fn() }, dkpTransaction: { create: vi.fn() }, addonImport: { update: vi.fn() }
    };
    const database = { $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx) };
    const snapshot = parseAddonSnapshot({ source: "Guilded", exportedAt: "2026-09-30T10:00:00Z",
      characters: [{ name: "Ray", realm: "R", class: "PRIEST", professionsComplete: true, professionsAt: "2026-09-30T10:00:00Z", professions: [{ name: "Mining", skillLevel: 300 }] }],
      epgpTransactions: [{ character: "Ray", realm: "R", epAmount: 20, type: "EP_AWARD", reason: "Raid", sourceRef: "ledger-1" }]
    });
    await relayProfessions(database as never, "g", snapshot);
    expect(tx.professionSkill.upsert).toHaveBeenCalledOnce();
    expect(tx.professionSkill.deleteMany).toHaveBeenCalledOnce();
    expect(tx.epgpTransaction.create).not.toHaveBeenCalled();
    expect(tx.dkpTransaction.create).not.toHaveBeenCalled();
    expect(tx.addonImport.update).not.toHaveBeenCalled();
    expect(tx.$executeRaw).toHaveBeenCalledOnce();
  });

  it("a days-old relayed copy never lowers a level or the last seen", async () => {
    const stored = { id: "c", name: "Ray", realm: "R", level: 60, lastSeenAt: new Date("2026-10-01T10:00:00Z"), guildRankAt: null };
    const update = vi.fn<(args: { data: Record<string, unknown> }) => Promise<object>>(async () => ({}));
    const tx = { $executeRaw: vi.fn(),
      // Like the database: only the selected columns come back.
      character: { findMany: async ({ select }: { select: Record<string, boolean> }) => [Object.fromEntries(Object.entries(stored).filter(([key]) => select[key]))], findUnique: async () => ({ professionsUpdatedAt: null }), update },
      professionSkill: { deleteMany: vi.fn(), upsert: vi.fn() }, recipeKnown: { deleteMany: vi.fn() }, professionCooldown: { deleteMany: vi.fn() } };
    const relay = (level: number, observedAt: string) => relayProfessions({ $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx) } as never, "g",
      { character: null, alts: [], readiness: [], characters: [{ name: "Ray", realm: "R", class: "PRIEST", level, professions: [], observedAt: new Date(observedAt) }] } as never).catch((error: unknown) => { if (!update.mock.calls.length) throw error; });
    await relay(38, "2026-09-28T10:00:00Z");
    for (const [call] of update.mock.calls) { expect(call.data).not.toHaveProperty("level"); expect(call.data).not.toHaveProperty("lastSeenAt"); }
    expect(update).toHaveBeenCalled();
  });
});
