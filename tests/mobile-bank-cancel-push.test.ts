import { describe, expect, it, vi } from "vitest";
import { bankCancelFor } from "../src/mobile-v1/bank-cancel.js";
import { bankPushText } from "../src/services/mobile-alerts.js";
import { queueBankUpdates } from "../src/services/mobile-notices.js";

describe("phone bank request cancel", () => {
  const member = { findFirst: vi.fn(async () => ({ id: "m1", guildId: "g1" })) };
  it("cancels only the signed-in member's own request in their guild", async () => {
    const bank = { cancel: vi.fn(async () => ({ id: "r1" })) };
    const outcome = await bankCancelFor({ member } as never, bank as never, "u1", { guildDiscordId: "123456", id: "r1" });
    expect(outcome).toEqual({ status: "ok", id: "r1" });
    expect(bank.cancel).toHaveBeenCalledWith("g1", "m1", "r1");
  });
  it("refuses bad input, other guilds and closed requests", async () => {
    const bank = { cancel: vi.fn(async () => { throw new Error("Only open requests can be cancelled."); }) };
    expect(await bankCancelFor({ member } as never, bank as never, "u1", { guildDiscordId: "x", id: "r1" })).toEqual({ status: "invalid" });
    expect(await bankCancelFor({ member } as never, bank as never, "u1", { guildDiscordId: "123456", id: "r1" }, () => false)).toEqual({ status: "gone" });
    expect(await bankCancelFor({ member } as never, bank as never, "u1", { guildDiscordId: "123456", id: "r1" })).toEqual({ status: "refused", message: "Only open requests can be cancelled." });
  });
});

describe("bank request push", () => {
  it("queues one push per handled request and phone, never for an officer's own request", async () => {
    const now = new Date("2026-12-22T17:00:00Z");
    const findMany = vi.fn(async () => [
      { id: "r1", guildId: "g1", memberId: "m1", status: "APPROVED", item: "Linen Cloth", quantity: 20, reply: null, handledBy: "officer", member: { discordUserId: "u1" } },
      { id: "r2", guildId: "g1", memberId: "m2", status: "DENIED", item: "Aquamarine", quantity: 1, reply: null, handledBy: "u2", member: { discordUserId: "u2" } }
    ]);
    const deviceFind = vi.fn(async () => [{ id: "d1", generation: 1 }]);
    const upsert = vi.fn(async () => ({}));
    const queued = await queueBankUpdates({ bankRequest: { findMany }, mobileDevice: { findMany: deviceFind }, mobileDelivery: { upsert } } as never, now);
    expect(queued).toBe(1);
    expect(deviceFind).toHaveBeenCalledTimes(1);
    const where = (deviceFind.mock.calls[0] as unknown as [{ where: { bankUpdates: boolean } }])[0].where;
    expect(where.bankUpdates).toBe(true);
    const payload = (upsert.mock.calls[0] as unknown as [{ create: { payload: Record<string, unknown> } }])[0].create.payload;
    expect(payload["kind"]).toBe("bank");
    expect(payload["status"]).toBe("APPROVED");
  });
  it("says what happened, in English and French", () => {
    expect(bankPushText({ kind: "bank", requestId: "r", status: "FULFILLED", item: "Linen Cloth", quantity: 20, reply: null }, false))
      .toEqual({ title: "Bank request given", body: "20 × Linen Cloth: an officer marked it as given." });
    expect(bankPushText({ kind: "bank", requestId: "r", status: "DENIED", item: "Aquamarine", quantity: 1, reply: "Saving these" }, true).body)
      .toBe("1 × Aquamarine : un officier a refusé. « Saving these »");
  });
});
