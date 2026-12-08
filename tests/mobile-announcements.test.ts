import { describe, expect, it, vi } from "vitest";
import { announcementsFor, deleteAnnouncement, parseAnnouncement, postAnnouncement } from "../src/services/mobile-announcements.js";

function db(member: unknown = { id: "m1", guildId: "g1" }, over: { today?: number } = {}) {
  const rows: Array<Record<string, unknown>> = [];
  return {
    rows,
    member: { findFirst: vi.fn().mockResolvedValue(member), findMany: vi.fn().mockResolvedValue([{ id: "m1", displayName: "Aelira" }]) },
    guildAnnouncement: {
      findMany: vi.fn(async () => rows.filter((r) => !r["deletedAt"])),
      count: vi.fn().mockResolvedValue(over.today ?? 0),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => { const row = { id: "ann12345", createdAt: new Date("2026-12-08T12:00:00Z"), deletedAt: null, ...data }; rows.push(row); return row; }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => { Object.assign(rows.find((r) => r["id"] === where.id)!, data); }),
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) => rows.find((r) => r["id"] === where.id && !r["deletedAt"]) ?? null)
    },
    mobileDevice: { findMany: vi.fn().mockResolvedValue([{ id: "d1", generation: 0 }, { id: "d2", generation: 1 }]) },
    mobileDelivery: { upsert: vi.fn().mockResolvedValue({}) }
  };
}
const yes = async () => true;
const no = async () => false;
const body = { guildDiscordId: "123456", title: "Raid moved", body: "Thursday at 20:00.", push: true };

describe("announcements from the phone", () => {
  it("lists for a member and refuses a non-member", async () => {
    const d = db();
    await postAnnouncement(d as never, "u", body, { isOfficer: yes });
    const list = await announcementsFor(d as never, "u", "123456");
    expect(list?.announcements[0]).toMatchObject({ title: "Raid moved", author: "Aelira", mine: true });
    expect(await announcementsFor(db(null) as never, "u", "123456")).toBeNull();
    expect(await announcementsFor(d as never, "u", "123456", () => false)).toBeNull();
  });

  it("validates title and text", () => {
    expect(parseAnnouncement({ title: "", body: "x" }).ok).toBe(false);
    expect(parseAnnouncement({ title: "x", body: " " }).ok).toBe(false);
    expect(parseAnnouncement({ title: "t".repeat(81), body: "x" }).ok).toBe(false);
    expect(parseAnnouncement({ title: "t", body: "x".repeat(1001) }).ok).toBe(false);
    expect(parseAnnouncement({ title: "  a   b ", body: "x" })).toEqual({ ok: true, value: { title: "a b", text: "x", push: false } });
  });

  it("refuses a member who is not an officer and a non-member", async () => {
    const d = db();
    const refused = await postAnnouncement(d as never, "u", body, { isOfficer: no });
    expect(refused).toMatchObject({ ok: false, failure: { status: 403 } });
    expect(d.guildAnnouncement.create).not.toHaveBeenCalled();
    expect(await postAnnouncement(db(null) as never, "u", body, { isOfficer: yes })).toMatchObject({ ok: false, failure: { status: 404 } });
  });

  it("saves, posts to Discord and queues one push per phone", async () => {
    const d = db();
    const post = vi.fn().mockResolvedValue({ channelId: "c1", messageId: "msg1" });
    const result = await postAnnouncement(d as never, "u", body, { isOfficer: yes, effects: { post } });
    expect(result).toMatchObject({ ok: true, value: { pushedTo: 2 } });
    expect(post).toHaveBeenCalledWith("g1", { title: "Raid moved", body: "Thursday at 20:00." });
    expect(d.rows[0]).toMatchObject({ discordChannelId: "c1", discordMessageId: "msg1", pushed: true });
    expect(d.mobileDelivery.upsert).toHaveBeenCalledTimes(2);
    expect(d.mobileDelivery.upsert.mock.calls[0]![0].create.payload).toMatchObject({ kind: "news", announcementId: "ann12345" });
  });

  it("sends no push unless asked, and a failed Discord post does not fail the answer", async () => {
    const d = db();
    const result = await postAnnouncement(d as never, "u", { ...body, push: false }, { isOfficer: yes, effects: { post: async () => { throw new Error("down"); } } });
    expect(result).toMatchObject({ ok: true, value: { pushedTo: 0 } });
    expect(d.mobileDelivery.upsert).not.toHaveBeenCalled();
  });

  it("caps 5 a day per guild", async () => {
    const result = await postAnnouncement(db(undefined, { today: 5 }) as never, "u", body, { isOfficer: yes });
    expect(result).toMatchObject({ ok: false, failure: { status: 429 } });
  });

  it("deletes for officers only and removes the Discord message", async () => {
    const d = db();
    await postAnnouncement(d as never, "u", body, { isOfficer: yes, effects: { post: async () => ({ channelId: "c1", messageId: "msg1" }) } });
    const removePost = vi.fn().mockResolvedValue(undefined);
    expect(await deleteAnnouncement(d as never, "u", { guildDiscordId: "123456", id: "ann12345" }, { isOfficer: no, removePost })).toMatchObject({ ok: false, failure: { status: 403 } });
    expect(await deleteAnnouncement(d as never, "u", { guildDiscordId: "123456", id: "bad id" }, { isOfficer: yes })).toMatchObject({ ok: false, failure: { status: 400 } });
    expect(await deleteAnnouncement(d as never, "u", { guildDiscordId: "123456", id: "ann12345" }, { isOfficer: yes, removePost })).toEqual({ ok: true, value: { deleted: true } });
    expect(removePost).toHaveBeenCalledWith({ channelId: "c1", messageId: "msg1" });
    expect((await announcementsFor(d as never, "u", "123456"))?.announcements).toEqual([]);
  });
});
