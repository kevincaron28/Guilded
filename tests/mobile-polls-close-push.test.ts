import { describe, expect, it, vi } from "vitest";
import { closePhonePoll } from "../src/services/mobile-polls.js";
import { queueNewPolls } from "../src/services/mobile-notices.js";

const open = { id: "poll12345", question: "Which night?", options: ["Fri", "Sat"], maxChoices: 1, closed: false, closesAt: null, createdAt: new Date("2026-12-22T10:00:00Z") };
function db(row: Record<string, unknown> | null = open) {
  return {
    member: { findFirst: vi.fn().mockResolvedValue({ id: "m1", guildId: "g1" }) },
    poll: {
      findFirst: vi.fn().mockResolvedValue(row),
      update: vi.fn(async () => ({ ...row, closed: true })),
      findMany: vi.fn(async () => row ? [{ ...row, closed: true }] : [])
    },
    pollVote: { findMany: vi.fn().mockResolvedValue([]) }, guildSettings: {}, guild: {}
  };
}
const yes = async () => true;
const no = async () => false;

describe("closing a poll from the phone", () => {
  it("closes an open poll for an officer", async () => {
    const d = db();
    const result = await closePhonePoll(d as never, "u", { guildDiscordId: "123456", pollId: "poll12345" }, yes);
    expect(result).toMatchObject({ status: "ok", guildId: "g1", poll: { id: "poll12345", closed: true } });
    expect(d.poll.update).toHaveBeenCalledWith({ where: { id: "poll12345" }, data: { closed: true } });
  });
  it("refuses members, bad ids, other guilds and closed polls", async () => {
    expect(await closePhonePoll(db() as never, "u", { guildDiscordId: "123456", pollId: "poll12345" }, no)).toEqual({ status: "forbidden" });
    expect(await closePhonePoll(db() as never, "u", { guildDiscordId: "123456", pollId: "x" }, yes)).toEqual({ status: "invalid" });
    expect(await closePhonePoll(db(null) as never, "u", { guildDiscordId: "123456", pollId: "poll12345" }, yes)).toEqual({ status: "gone" });
    expect(await closePhonePoll(db({ ...open, closed: true }) as never, "u", { guildDiscordId: "123456", pollId: "poll12345" }, yes)).toEqual({ status: "refused", message: "That poll is already closed." });
  });
});

describe("new poll push", () => {
  it("queues one push per new open poll and phone, never to its author", async () => {
    const now = new Date("2026-12-22T17:00:00Z");
    const findMany = vi.fn(async () => [{ id: "poll12345", guildId: "g1", question: "Which night?", createdBy: "author" }]);
    const deviceFind = vi.fn(async () => [{ id: "d1", generation: 1 }, { id: "d2", generation: 2 }]);
    const upsert = vi.fn(async () => ({}));
    expect(await queueNewPolls({ poll: { findMany }, mobileDevice: { findMany: deviceFind }, mobileDelivery: { upsert } } as never, now)).toBe(2);
    const where = (deviceFind.mock.calls[0] as unknown as [{ where: { newPolls: boolean; credential: { member: { discordUserId: { not: string } } } } }])[0].where;
    expect(where.newPolls).toBe(true);
    expect(where.credential.member.discordUserId).toEqual({ not: "author" });
    const payload = (upsert.mock.calls[0] as unknown as [{ create: { payload: Record<string, unknown> } }])[0].create.payload;
    expect(payload).toEqual({ kind: "poll", pollId: "poll12345", question: "Which night?" });
  });
});
