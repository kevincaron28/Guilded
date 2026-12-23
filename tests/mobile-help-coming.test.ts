import { describe, expect, it, vi } from "vitest";
import { helpComingFor } from "../src/mobile-v1/help-coming.js";
import { noticeText } from "../src/services/mobile-alerts.js";

// Phone page review 10 (22 Dec 2026): "I'm coming" on a guildmate's call for help.
const GUILD = "123456789012345678";
const now = new Date("2026-12-22T20:00:00Z");

function db(call: Record<string, unknown> | null) {
  return {
    member: { findFirst: vi.fn(async () => ({ id: "me", guildId: "g1", displayName: "discordname" })) },
    guildHelpCall: { findFirst: vi.fn(async () => call) },
    character: { findFirst: vi.fn(async () => ({ name: "Kael", displayName: null })) },
    mobileDevice: { findMany: vi.fn(async () => [{ id: "d1", generation: 2 }]) },
    mobileDelivery: { upsert: vi.fn(async () => ({})) }
  };
}

describe("I'm coming", () => {
  it("queues one push to the caller's phone with my main's name", async () => {
    const database = db({ id: "c1", memberId: "caller", zone: "The Barrens", calledAt: new Date(now.getTime() - 60_000), clearedAt: null });
    expect(await helpComingFor(database as never, "u1", { guildDiscordId: GUILD, id: "c1" }, () => true, now)).toEqual({ status: "ok", queued: 1, guildId: "g1" });
    const create = (database.mobileDelivery.upsert.mock.calls[0] as unknown as [{ create: { payload: unknown } }])[0].create;
    expect(create.payload).toEqual({ kind: "coming", helpCallId: "c1", helper: "Kael", zone: "The Barrens" });
    expect(noticeText(create.payload as never, false)).toEqual({ title: "Help is on the way", body: "Kael is coming to help you in The Barrens." });
  });

  it("refuses my own call, an old or cleared call, and a call of another guild", async () => {
    expect((await helpComingFor(db({ id: "c1", memberId: "me", zone: "X", calledAt: now, clearedAt: null }) as never, "u1", { guildDiscordId: GUILD, id: "c1" }, () => true, now)).status).toBe("refused");
    expect((await helpComingFor(db({ id: "c1", memberId: "caller", zone: "X", calledAt: new Date(now.getTime() - 30 * 60_000), clearedAt: null }) as never, "u1", { guildDiscordId: GUILD, id: "c1" }, () => true, now)).status).toBe("refused");
    expect((await helpComingFor(db({ id: "c1", memberId: "caller", zone: "X", calledAt: now, clearedAt: now }) as never, "u1", { guildDiscordId: GUILD, id: "c1" }, () => true, now)).status).toBe("refused");
    expect((await helpComingFor(db(null) as never, "u1", { guildDiscordId: GUILD, id: "c1" }, () => true, now)).status).toBe("gone");
    expect((await helpComingFor(db(null) as never, "u1", { guildDiscordId: "nope", id: "c1" }, () => true, now)).status).toBe("invalid");
  });
});
