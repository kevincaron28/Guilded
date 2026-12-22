import { describe, expect, it, vi } from "vitest";
import { Collection, MessageType } from "discord.js";
import { MEMBER_POST_IDLE_MS, RAID_SIGNUP_SWEEP_PER_PASS, previewRaidSignupSweep, raidIdOfPost, raidState, sweepPlan, sweepRaidSignups, sweepSummary, sweepVerdict } from "../src/services/raid-signup-sweep.js";
import { RAID_SIGNUP_PREFIX } from "../src/commands/raid.js";
import { ALLIANCE_SIGNUP_PREFIX } from "../src/services/raid-alliance-posts.js";
import { OFFICER_PREFIX } from "../src/services/officer-buttons.js";

const now = new Date("2026-12-22T16:00:00Z");
const DAY = 24 * 60 * 60_000;
const at = (daysAgo: number) => new Date(now.getTime() - daysAgo * DAY);
const raid = (over: Record<string, unknown> = {}) => ({
  id: "r1", status: "COMPLETED" as const, isTest: false, scheduledAt: at(3), startedAt: at(3), endedAt: at(3), createdAt: at(10),
  signupChannelId: "signups", signupMessageId: null as string | null, mirrorSignupChannelId: null, mirrorSignupMessageId: null,
  alliancePosts: [] as { channelId: string; messageId: string }[], ...over
});
let n = 0;
const post = (over: Record<string, unknown> = {}) => ({
  id: `m${n++}`, author: { id: "member", bot: false }, pinned: false, hasThread: false, type: MessageType.Default, webhookId: null,
  createdTimestamp: at(5).getTime(), components: [] as unknown[], reference: null, ...over
});
const buttons = (customId: string) => [{ components: [{ customId }] }];
const verdict = (message: ReturnType<typeof post>, plan: ReturnType<typeof sweepPlan>, missing = new Set<string>()) => sweepVerdict(message as never, "bot", plan, now, missing);

describe("raid state", () => {
  it("counts a raid as passed a day after it ended, or a day after it was six hours old when nobody ended it", () => {
    expect(raidState(raid({ endedAt: at(0.5) }), now)).toBe("kept");
    expect(raidState(raid({ endedAt: at(1.1) }), now)).toBe("passed");
    expect(raidState(raid({ status: "PLANNED", startedAt: null, endedAt: null, scheduledAt: at(1) }), now)).toBe("upcoming");
    expect(raidState(raid({ status: "PLANNED", startedAt: null, endedAt: null, scheduledAt: at(1.3) }), now)).toBe("passed");
    expect(raidState(raid({ status: "PLANNED", startedAt: null, endedAt: null, scheduledAt: at(-2) }), now)).toBe("upcoming");
    expect(raidState(raid({ status: "ACTIVE", endedAt: null, startedAt: at(0.1) }), now)).toBe("upcoming");
    expect(raidState(raid({ status: "CANCELLED", startedAt: null, endedAt: null, scheduledAt: at(-3) }), now)).toBe("kept");
    expect(raidState(raid({ status: "CANCELLED", startedAt: null, endedAt: null, scheduledAt: at(2) }), now)).toBe("passed");
    expect(raidState(raid({ isTest: true }), now)).toBe("kept");
  });
});

describe("what leaves the raid signup channel", () => {
  it("removes members' posts written before a passed raid, and keeps later ones", () => {
    const plan = sweepPlan([raid()], "signups", now);
    expect(verdict(post({ createdTimestamp: at(4).getTime() }), plan)).toBe("member");
    expect(verdict(post({ createdTimestamp: at(2).getTime() }), plan)).toBe(null);
  });

  it("with no raid planned, removes members' posts older than 7 days only", () => {
    const plan = sweepPlan([], "signups", now);
    expect(verdict(post({ createdTimestamp: now.getTime() - MEMBER_POST_IDLE_MS - 60_000 }), plan)).toBe("member");
    expect(verdict(post({ createdTimestamp: now.getTime() - MEMBER_POST_IDLE_MS + 60_000 }), plan)).toBe(null);
  });

  it("keeps everything written since a coming raid was announced, its post and replies to it", () => {
    const coming = raid({ id: "r2", status: "PLANNED", startedAt: null, endedAt: null, scheduledAt: at(-2), createdAt: at(6), signupMessageId: "live" });
    const plan = sweepPlan([raid(), coming], "signups", now);
    // Written after the coming raid's post (6 days ago) but before the passed raid (3 days ago): may be about the coming one.
    expect(verdict(post({ createdTimestamp: at(5).getTime() }), plan)).toBe(null);
    expect(verdict(post({ createdTimestamp: at(7).getTime() }), plan)).toBe("member");
    expect(verdict(post({ createdTimestamp: at(7).getTime(), reference: { messageId: "live" } }), plan)).toBe(null);
    expect(verdict(post({ id: "live", author: { id: "bot", bot: true }, createdTimestamp: at(6).getTime() }), plan)).toBe(null);
    // A raid planned means no week-old rule: old posts after its announcement stay.
    expect(sweepPlan([coming], "signups", now).passedBefore).toBe(null);
    expect(verdict(post({ createdTimestamp: at(5.5).getTime() }), sweepPlan([coming], "signups", now))).toBe(null);
  });

  it("removes the bot's own signup post of a passed or deleted raid, and keeps the rest of the bot's posts", () => {
    const plan = sweepPlan([raid({ signupMessageId: "old" }), raid({ id: "r3", status: "PLANNED", startedAt: null, endedAt: null, scheduledAt: at(-1), createdAt: at(2) })], "signups", now);
    const bot = (over: Record<string, unknown>) => post({ author: { id: "bot", bot: true }, createdTimestamp: at(9).getTime(), ...over });
    expect(verdict(bot({ id: "old" }), plan)).toBe("bot");
    expect(verdict(bot({ components: buttons(`${RAID_SIGNUP_PREFIX}r1:TANK`) }), plan)).toBe("bot");
    expect(verdict(bot({ components: buttons(`${OFFICER_PREFIX}raid:r1:menu`) }), plan)).toBe("bot");
    expect(verdict(bot({ components: buttons(`${RAID_SIGNUP_PREFIX}r3:TANK`) }), plan)).toBe(null);
    expect(verdict(bot({ components: buttons(`${RAID_SIGNUP_PREFIX}gone:TANK`) }), plan, new Set(["gone"]))).toBe("bot");
    expect(verdict(bot({ components: buttons(`${RAID_SIGNUP_PREFIX}gone:TANK`), createdTimestamp: at(0.5).getTime() }), plan, new Set(["gone"]))).toBe(null);
    expect(verdict(bot({}), plan)).toBe(null); // a guide or any other bot post
  });

  it("never touches pins, threads, system lines, webhooks, other bots or test raids", () => {
    const plan = sweepPlan([raid({ id: "t", isTest: true, signupMessageId: "test" }), raid()], "signups", now);
    const old = { createdTimestamp: at(9).getTime() };
    expect(verdict(post({ ...old, pinned: true }), plan)).toBe(null);
    expect(verdict(post({ ...old, hasThread: true }), plan)).toBe(null);
    expect(verdict(post({ ...old, type: MessageType.ChannelPinnedMessage }), plan)).toBe(null);
    expect(verdict(post({ ...old, webhookId: "hook" }), plan)).toBe(null);
    expect(verdict(post({ ...old, author: { id: "music", bot: true } }), plan)).toBe(null);
    expect(verdict(post({ ...old, id: "test", author: { id: "bot", bot: true } }), plan)).toBe(null);
    expect(verdict(post({ ...old, type: MessageType.Reply }), plan)).toBe("member");
  });

  it("only counts raids posted in this channel", () => {
    expect(sweepPlan([raid({ signupChannelId: "core-signups" })], "signups", now).passedBefore).toBe(null);
    expect(sweepPlan([raid({ signupChannelId: "elsewhere", alliancePosts: [{ channelId: "signups", messageId: "copy" }] })], "signups", now).passedIds.has("copy")).toBe(true);
  });

  it("reads the raid from each kind of signup button", () => {
    expect(raidIdOfPost({ components: buttons(`${RAID_SIGNUP_PREFIX}abc:DPS`) } as never)).toBe("abc");
    expect(raidIdOfPost({ components: buttons(`${ALLIANCE_SIGNUP_PREFIX}abc:g1:TANK`) } as never)).toBe("abc");
    expect(raidIdOfPost({ components: buttons(`${OFFICER_PREFIX}raid:abc:menu`) } as never)).toBe("abc");
    expect(raidIdOfPost({ components: buttons(`${OFFICER_PREFIX}core:abc:menu`) } as never)).toBe(null);
    expect(raidIdOfPost({ components: buttons("dgtl:run1") } as never)).toBe(null);
  });

  it("names who wrote each removed post without pinging", () => {
    const text = sweepSummary([{ id: "1", kind: "member", authorId: "u1", createdAt: at(4) }, { id: "2", kind: "bot", authorId: "bot", createdAt: at(9) }], "signups", "fr");
    expect(text).toContain("2 message(s) retiré(s) (1 de membres, 1 du bot)");
    expect(text).toContain("<@u1>");
    expect(sweepSummary([], "signups", "en", true)).toContain("would be removed");
  });
});

describe("the scheduled pass", () => {
  const setup = (pages: ReturnType<typeof post>[][], rows: unknown[] = [{ guildId: "g", raidSignupChannelId: "signups", logChannelId: "log", language: "fr", guild: { discordId: "guild" } }], raids = [raid()]) => {
    let next = 0;
    const deletes = vi.fn(async () => undefined);
    const collections = pages.map((page) => new Collection(page.map((message) => [message.id, { ...message, delete: deletes }] as const)));
    const fetchMessages = vi.fn<(options: { before?: string }) => Promise<unknown>>(async () => collections[next++] ?? new Collection());
    const send = vi.fn(async () => undefined);
    const channels: Record<string, unknown> = { signups: { isTextBased: () => true, messages: { fetch: fetchMessages } }, log: { isTextBased: () => true, send } };
    const client = { user: { id: "bot" }, guilds: { cache: new Map([["guild", { channels: { fetch: vi.fn(async (id: string) => channels[id]) } }]]) } };
    const findMany = vi.fn<(query: unknown) => Promise<unknown[]>>(async () => rows);
    const database = { guildSettings: { findMany }, raid: { findMany: vi.fn(async () => raids) }, raidAlliancePost: { findMany: vi.fn(async () => []) } };
    return { client, database, deletes, fetchMessages, findMany, send };
  };

  it("only reads servers that switched it on and have a raid signup channel", async () => {
    const t = setup([], []);
    expect(await sweepRaidSignups(t.client as never, t.database as never, now)).toBe(0);
    expect(t.findMany.mock.calls[0]![0]).toMatchObject({ where: { raidSignupCleanupEnabled: true, raidSignupChannelId: { not: null } } });
    expect(t.fetchMessages).not.toHaveBeenCalled();
  });

  it("removes what the rules pick, lists it in the officer log and keeps the rest", async () => {
    const t = setup([[post({ createdTimestamp: at(4).getTime() }), post({ createdTimestamp: at(1).getTime() }), post({ createdTimestamp: at(4).getTime(), pinned: true })]]);
    expect(await sweepRaidSignups(t.client as never, t.database as never, now)).toBe(1);
    expect(t.deletes).toHaveBeenCalledTimes(1);
    expect(t.send).toHaveBeenCalledWith(expect.objectContaining({ allowedMentions: { parse: [] }, content: expect.stringContaining("1 message(s) retiré(s)") }));
  });

  it("stops at the per-pass limit and continues on the next pass", async () => {
    const many = Array.from({ length: 100 }, () => post({ createdTimestamp: at(4).getTime() }));
    const t = setup([many, many.slice(RAID_SIGNUP_SWEEP_PER_PASS)]);
    expect(await sweepRaidSignups(t.client as never, t.database as never, now)).toBe(RAID_SIGNUP_SWEEP_PER_PASS);
    expect(await sweepRaidSignups(t.client as never, t.database as never, now)).toBe(RAID_SIGNUP_SWEEP_PER_PASS);
    expect(t.fetchMessages.mock.calls[1]![0].before).toBe(many[RAID_SIGNUP_SWEEP_PER_PASS - 1]!.id);
  });

  it("a preview removes nothing", async () => {
    const t = setup([[post({ createdTimestamp: at(4).getTime() }), post({ createdTimestamp: at(4).getTime() })]]);
    const channel = { messages: { fetch: t.fetchMessages } };
    const posts = await previewRaidSignupSweep(channel as never, t.database as never, "g", "signups", "bot", now);
    expect(posts).toHaveLength(2);
    expect(t.deletes).not.toHaveBeenCalled();
  });
});
