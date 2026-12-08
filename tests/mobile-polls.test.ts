import { describe, expect, it } from "vitest";
import { createPhonePoll, pollsFor, votePoll } from "../src/services/mobile-polls.js";

// Phone app 1.0: polls. In-memory fakes of the few Prisma calls; what is checked is who may act and that votes use the Discord rules.
const GUILD = "123456789012345678";
const NOW = new Date("2026-12-08T12:00:00Z");

function setup(polls: Record<string, unknown>[] = []) {
  const votes: { pollId: string; memberId: string; option: number }[] = [];
  const created: Record<string, unknown>[] = [...polls];
  const database = {
    member: { findFirst: async ({ where }: { where: { discordUserId: string; guild: { discordId: string } } }) =>
      where.guild.discordId === GUILD && ["u1", "u2"].includes(where.discordUserId) ? { id: where.discordUserId === "u1" ? "m1" : "m2", guildId: "g1" } : null },
    guildSettings: { findUnique: async () => ({ notifyChannelId: "chan" }) },
    guild: {},
    poll: {
      findMany: async ({ where }: { where: { guildId: string; id?: string } }) => created.filter((p) => p["guildId"] === where.guildId && (!where.id || p["id"] === where.id)),
      findFirst: async ({ where }: { where: { id: string; guildId: string } }) => created.find((p) => p["id"] === where.id && p["guildId"] === where.guildId) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => { const row = { id: `poll${created.length}xxxxxxxx`, closed: false, createdAt: NOW, ...data }; created.push(row); return row; }
    },
    pollVote: {
      findMany: async ({ where }: { where: { pollId: string | { in: string[] }; memberId?: string } }) =>
        votes.filter((v) => (typeof where.pollId === "string" ? v.pollId === where.pollId : where.pollId.in.includes(v.pollId)) && (!where.memberId || v.memberId === where.memberId)),
      findFirst: async ({ where }: { where: { pollId: string; memberId: string; option: number } }) => votes.find((v) => v.pollId === where.pollId && v.memberId === where.memberId && v.option === where.option) ?? null,
      count: async ({ where }: { where: { pollId: string; memberId: string } }) => votes.filter((v) => v.pollId === where.pollId && v.memberId === where.memberId).length,
      create: async ({ data }: { data: { pollId: string; memberId: string; option: number } }) => { votes.push(data); },
      deleteMany: async ({ where }: { where: { pollId: string; memberId: string; option?: number | { not: number } } }) => {
        for (let i = votes.length - 1; i >= 0; i--) {
          const v = votes[i]!;
          const optionMatch = where.option === undefined ? true : typeof where.option === "number" ? v.option === where.option : v.option !== where.option.not;
          if (v.pollId === where.pollId && v.memberId === where.memberId && optionMatch) votes.splice(i, 1);
        }
      },
      upsert: async ({ create }: { create: { pollId: string; memberId: string; option: number } }) => { if (!votes.some((v) => v.pollId === create.pollId && v.memberId === create.memberId && v.option === create.option)) votes.push(create); }
    }
  };
  return { database: database as never, votes, created };
}
const poll = (extra: object = {}) => ({ id: "pollaaaaaaaa", guildId: "g1", question: "Raid night?", options: ["Fri", "Sat", "Sun"], maxChoices: 1, closed: false, closesAt: null, createdAt: NOW, ...extra });

describe("phone polls", () => {
  it("lists polls for a member with counts and own picks, never names", async () => {
    const { database, votes } = setup([poll()]);
    votes.push({ pollId: "pollaaaaaaaa", memberId: "m1", option: 1 }, { pollId: "pollaaaaaaaa", memberId: "m2", option: 1 });
    const result = await pollsFor(database, "u1", GUILD, () => true, NOW);
    expect(result?.polls[0]).toMatchObject({ counts: [0, 2, 0], total: 2, mine: [1], closed: false });
    expect(JSON.stringify(result)).not.toContain("m2");
  });
  it("refuses a non-member and a server Guilded does not serve", async () => {
    const { database } = setup([poll()]);
    expect(await pollsFor(database, "stranger", GUILD, () => true, NOW)).toBeNull();
    expect(await pollsFor(database, "u1", GUILD, () => false, NOW)).toBeNull();
    expect(await votePoll(database, "stranger", { guildDiscordId: GUILD, pollId: "pollaaaaaaaa", choices: [0] })).toEqual({ status: "forbidden" });
  });
  it("single choice: choosing again replaces the vote; validates the choices", async () => {
    const { database, votes } = setup([poll()]);
    const input = (choices: unknown) => ({ guildDiscordId: GUILD, pollId: "pollaaaaaaaa", choices });
    expect(await votePoll(database, "u1", input([0]), () => true, NOW)).toMatchObject({ status: "ok", poll: { mine: [0], counts: [1, 0, 0] } });
    expect(await votePoll(database, "u1", input([2]), () => true, NOW)).toMatchObject({ status: "ok", poll: { mine: [2], counts: [0, 0, 1] } });
    expect(votes).toHaveLength(1);
    for (const bad of [[], [0, 1], [5], [-1], [0.5], ["0"], "0"]) expect(await votePoll(database, "u1", input(bad), () => true, NOW)).toEqual({ status: "invalid" });
  });
  it("multiple choice: sets the picks up to the limit, and an empty list clears them", async () => {
    const { database } = setup([poll({ maxChoices: 2 })]);
    const input = (choices: number[]) => ({ guildDiscordId: GUILD, pollId: "pollaaaaaaaa", choices });
    expect(await votePoll(database, "u1", input([0, 2]), () => true, NOW)).toMatchObject({ status: "ok", poll: { mine: [0, 2] } });
    expect(await votePoll(database, "u1", input([1, 2]), () => true, NOW)).toMatchObject({ status: "ok", poll: { mine: [1, 2] } });
    expect(await votePoll(database, "u1", input([0, 1, 2]), () => true, NOW)).toEqual({ status: "invalid" });
    expect(await votePoll(database, "u1", input([]), () => true, NOW)).toMatchObject({ status: "ok", poll: { mine: [] } });
  });
  it("refuses a closed or expired poll and a poll of another guild", async () => {
    const closed = setup([poll({ closed: true })]);
    expect(await votePoll(closed.database, "u1", { guildDiscordId: GUILD, pollId: "pollaaaaaaaa", choices: [0] })).toMatchObject({ status: "refused" });
    const other = setup([poll({ guildId: "g2" })]);
    expect(await votePoll(other.database, "u1", { guildDiscordId: GUILD, pollId: "pollaaaaaaaa", choices: [0] })).toEqual({ status: "gone" });
    const view = await pollsFor(closed.database, "u1", GUILD, () => true, NOW);
    expect(view?.polls[0]?.closed).toBe(true);
  });
  it("create: officers only, validated, closes after the given hours", async () => {
    const { database, created } = setup();
    const body = { guildDiscordId: GUILD, question: "Which boss first?", options: ["A", "B", " C "], closesInHours: 24, multi: true };
    expect(await createPhonePoll(database, "u1", body, async () => false, () => true, NOW)).toEqual({ status: "forbidden" });
    expect(created).toHaveLength(0);
    const ok = await createPhonePoll(database, "u1", body, async () => true, () => true, NOW);
    expect(ok).toMatchObject({ status: "ok", channelId: "chan", poll: { options: ["A", "B", "C"], maxChoices: 3, closesAt: "2026-12-09T12:00:00.000Z" } });
    expect(await createPhonePoll(database, "stranger", body, async () => true)).toEqual({ status: "forbidden" });
    for (const bad of [{ question: "x" }, { options: ["only"] }, { options: ["A", "a"] }, { options: Array.from({ length: 11 }, (_, i) => `o${i}`) }, { closesInHours: -1 }, { closesInHours: 99999 }, { multi: "yes" }])
      expect(await createPhonePoll(database, "u1", { ...body, ...bad }, async () => true, () => true, NOW)).toMatchObject({ status: "invalid" });
  });
});
