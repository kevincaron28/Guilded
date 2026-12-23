import { describe, expect, it, vi } from "vitest";
import { editAnnouncement, pinAnnouncement } from "../src/services/mobile-announcements.js";

function db(row: Record<string, unknown> | null = { id: "ann12345", guildId: "g1", authorMemberId: "m1", title: "Old", body: "Old text", pushed: true, createdAt: new Date("2026-12-20T12:00:00Z"), pinnedAt: null, discordChannelId: "c1", discordMessageId: "msg1" }) {
  return {
    member: { findFirst: vi.fn().mockResolvedValue({ id: "m1", guildId: "g1" }) },
    guildAnnouncement: {
      findFirst: vi.fn().mockResolvedValue(row),
      update: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 1 })
    }
  };
}
const yes = async () => true;
const no = async () => false;
const now = new Date("2026-12-22T17:00:00Z");

describe("pinning an announcement", () => {
  it("moves the one pin to this announcement", async () => {
    const d = db();
    expect(await pinAnnouncement(d as never, "u", { guildDiscordId: "123456", id: "ann12345", pinned: true }, { isOfficer: yes, now })).toEqual({ ok: true, value: { pinned: true } });
    expect(d.guildAnnouncement.updateMany).toHaveBeenCalledWith({ where: { guildId: "g1", pinnedAt: { not: null }, id: { not: "ann12345" } }, data: { pinnedAt: null } });
    expect(d.guildAnnouncement.update).toHaveBeenCalledWith({ where: { id: "ann12345" }, data: { pinnedAt: now } });
  });
  it("unpins without touching others, and refuses members and bad input", async () => {
    const d = db();
    await pinAnnouncement(d as never, "u", { guildDiscordId: "123456", id: "ann12345", pinned: false }, { isOfficer: yes, now });
    expect(d.guildAnnouncement.updateMany).not.toHaveBeenCalled();
    expect(d.guildAnnouncement.update).toHaveBeenCalledWith({ where: { id: "ann12345" }, data: { pinnedAt: null } });
    expect(await pinAnnouncement(db() as never, "u", { guildDiscordId: "123456", id: "ann12345", pinned: true }, { isOfficer: no })).toMatchObject({ ok: false, failure: { status: 403 } });
    expect(await pinAnnouncement(db() as never, "u", { guildDiscordId: "123456", id: "ann12345" }, { isOfficer: yes })).toMatchObject({ ok: false, failure: { status: 400 } });
    expect(await pinAnnouncement(db(null) as never, "u", { guildDiscordId: "123456", id: "ann12345", pinned: true }, { isOfficer: yes })).toMatchObject({ ok: false, failure: { status: 404 } });
  });
});

describe("editing an announcement", () => {
  it("saves the new text, marks it edited and edits the Discord post", async () => {
    const d = db();
    const editPost = vi.fn(async () => undefined);
    const result = await editAnnouncement(d as never, "u", { guildDiscordId: "123456", id: "ann12345", title: "Raid moved", body: "Thursday at 20:30." }, { isOfficer: yes, editPost, now });
    expect(result).toMatchObject({ ok: true, value: { announcement: { title: "Raid moved", body: "Thursday at 20:30.", editedAt: now.toISOString(), pushed: true } } });
    expect(d.guildAnnouncement.update).toHaveBeenCalledWith({ where: { id: "ann12345" }, data: { title: "Raid moved", body: "Thursday at 20:30.", editedAt: now } });
    expect(editPost).toHaveBeenCalledWith({ channelId: "c1", messageId: "msg1" }, { title: "Raid moved", body: "Thursday at 20:30." });
  });
  it("refuses members, empty text and gone announcements, and a Discord failure does not fail the edit", async () => {
    expect(await editAnnouncement(db() as never, "u", { guildDiscordId: "123456", id: "ann12345", title: "x", body: "y" }, { isOfficer: no })).toMatchObject({ ok: false, failure: { status: 403 } });
    expect(await editAnnouncement(db() as never, "u", { guildDiscordId: "123456", id: "ann12345", title: "", body: "y" }, { isOfficer: yes })).toMatchObject({ ok: false, failure: { status: 400 } });
    expect(await editAnnouncement(db(null) as never, "u", { guildDiscordId: "123456", id: "ann12345", title: "x", body: "y" }, { isOfficer: yes })).toMatchObject({ ok: false, failure: { status: 404 } });
    const failing = vi.fn(async () => { throw new Error("gone"); });
    expect(await editAnnouncement(db() as never, "u", { guildDiscordId: "123456", id: "ann12345", title: "x", body: "y" }, { isOfficer: yes, editPost: failing })).toMatchObject({ ok: true });
  });
});
