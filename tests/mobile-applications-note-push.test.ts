import { describe, expect, it, vi } from "vitest";
import { decideApplication } from "../src/services/mobile-applications.js";
import { queueNewApplications } from "../src/services/mobile-notices.js";
import { noticeText } from "../src/services/mobile-alerts.js";

describe("a decision with a note (page review 15)", () => {
  it("refuses a note that is not text or is too long", async () => {
    const database = { guild: { findFirst: vi.fn() } };
    expect(await decideApplication(database as never, "officer", { guildDiscordId: "123456", applicationId: "app12345", decision: "accept", note: 5 }, { all: true })).toEqual({ status: "invalid" });
    expect(await decideApplication(database as never, "officer", { guildDiscordId: "123456", applicationId: "app12345", decision: "accept", note: "x".repeat(301) }, { all: true })).toEqual({ status: "invalid" });
  });
});

describe("new application push", () => {
  it("queues for phones that turned it on, never the applicant", async () => {
    const now = new Date("2026-12-22T17:00:00Z");
    const findMany = vi.fn(async () => [{ id: "app12345", guildId: "g1", memberId: "m9", character: "Mira-Quebec", className: "Mage", role: "DPS" }]);
    const deviceFind = vi.fn(async () => [{ id: "d1", generation: 1 }]);
    const upsert = vi.fn(async () => ({}));
    expect(await queueNewApplications({ application: { findMany }, mobileDevice: { findMany: deviceFind }, mobileDelivery: { upsert } } as never, now)).toBe(1);
    const where = (deviceFind.mock.calls[0] as unknown as [{ where: { newApplications: boolean; credential: { member: { id: { not: string } } } } }])[0].where;
    expect(where.newApplications).toBe(true);
    expect(where.credential.member.id).toEqual({ not: "m9" });
    const payload = (upsert.mock.calls[0] as unknown as [{ create: { payload: Record<string, unknown> } }])[0].create.payload;
    expect(payload).toEqual({ kind: "application", applicationId: "app12345", character: "Mira-Quebec", className: "Mage", role: "DPS" });
  });
  it("says who applied", () => {
    expect(noticeText({ kind: "application", applicationId: "a", character: "Mira-Quebec", className: "Mage", role: "DPS" }, false))
      .toEqual({ title: "New application", body: expect.stringContaining("(Mage, DPS). Tap to review it.") });
  });
});
