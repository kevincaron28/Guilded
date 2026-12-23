import { describe, expect, it, vi } from "vitest";
import { createWebApp, type WebResponse } from "../src/services/web-app.js";
import { csrfToken, hashToken, SESSION_COOKIE, sign } from "../src/services/web-auth.js";
import { RETIRED_TOOLS, retiredToolsRoute } from "../src/services/retired-pages.js";
import { announcementsFor } from "../src/services/mobile-announcements.js";
import { pollsFor, votePoll, type PhonePoll } from "../src/services/mobile-polls.js";
import type { FeedItem } from "../src/services/mobile-guild-feed.js";
import {
  closesIn, countdown, createWebMemberGuild, feedLine, filterFeed, foldGifts, linkedText, money, nextWeeklyReset, pollOrder, pollWinners, readMoreCut, voteRefusal, weekSummary,
  ME_ACTIVITY_PATH, ME_NEWS_PATH, ME_POLLS_PATH, ME_WEEK_PATH, type WebMemberGuildDeps, type WeekView
} from "../src/services/web-member-guild.js";
import { memoryWebStore } from "./helpers/memory-web-store.js";

// WP13: guild news, polls, activity and My week on My Guilded, through the real web app (sign-in, origin and CSRF checks) and the
// phone's own services (announcementsFor, pollsFor, votePoll and the Discord buttons' vote()) on an in-memory stand-in for Prisma.

const NOW = new Date("2026-12-23T20:00:00Z");
const SECRET = "s".repeat(40);
const en = (text: string) => text;
const fr = (_en: string, text: string) => text;

type Vote = { pollId: string; memberId: string; option: number };
function db() {
  const polls = [
    { id: "pollopen1", guildId: "g1", question: "Raid night?", options: ["Friday", "Saturday"], maxChoices: 1, closed: false, closesAt: null as Date | null, createdAt: new Date("2026-12-22T10:00:00Z") },
    { id: "pollmulti1", guildId: "g1", question: "Which dungeons?", options: ["Stratholme", "Scholomance", "Blackrock Depths"], maxChoices: 2, closed: false, closesAt: null as Date | null, createdAt: new Date("2026-12-21T10:00:00Z") },
    { id: "pollshut1", guildId: "g1", question: "Guild name?", options: ["A", "B"], maxChoices: 1, closed: true, closesAt: null as Date | null, createdAt: new Date("2026-12-20T10:00:00Z") }
  ];
  const votes: Vote[] = [{ pollId: "pollshut1", memberId: "m2", option: 1 }, { pollId: "pollopen1", memberId: "m2", option: 0 }];
  const match = (vote: Vote, where: Record<string, unknown>) => Object.entries(where).every(([key, value]) => {
    if (key === "pollId" && value && typeof value === "object" && "in" in value) return (value.in as string[]).includes(vote.pollId);
    if (key === "option" && value && typeof value === "object" && "not" in value) return vote.option !== value.not;
    return (vote as Record<string, unknown>)[key] === value;
  });
  const database = {
    votes,
    member: {
      findFirst: vi.fn(async ({ where }: { where: { discordUserId: string; guild: { discordId: string } } }) => where.discordUserId === "user1" && where.guild.discordId === "123456" ? { id: "m1", guildId: "g1" } : null),
      findMany: vi.fn(async () => [{ id: "m9", displayName: "Officer Kev" }])
    },
    guildAnnouncement: {
      findMany: vi.fn(async () => [
        { id: "ann-pinned1", guildId: "g1", authorMemberId: "m9", title: "Raid rules", body: "Be on time. Rules: https://example.com/rules.", pushed: false, createdAt: new Date("2026-12-01T10:00:00Z"), pinnedAt: new Date("2026-12-02T10:00:00Z"), editedAt: null },
        { id: "ann-newer1", guildId: "g1", authorMemberId: "m9", title: "Holiday <events>", body: "word ".repeat(150), pushed: true, createdAt: new Date("2026-12-22T10:00:00Z"), pinnedAt: null, editedAt: new Date("2026-12-22T11:00:00Z") }
      ])
    },
    poll: {
      findMany: vi.fn(async ({ where }: { where: { guildId: string; id?: string } }) => polls.filter((poll) => poll.guildId === where.guildId && (!where.id || poll.id === where.id))),
      findFirst: vi.fn(async ({ where }: { where: { id: string; guildId: string } }) => polls.find((poll) => poll.id === where.id && poll.guildId === where.guildId) ?? null)
    },
    pollVote: {
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => votes.filter((vote) => match(vote, where))),
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => votes.find((vote) => match(vote, where)) ?? null),
      count: vi.fn(async ({ where }: { where: Record<string, unknown> }) => votes.filter((vote) => match(vote, where)).length),
      deleteMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        let count = 0;
        for (let index = votes.length - 1; index >= 0; index--) if (match(votes[index]!, where)) { votes.splice(index, 1); count++; }
        return { count };
      }),
      create: vi.fn(async ({ data }: { data: Vote }) => { votes.push(data); return data; }),
      upsert: vi.fn(async ({ create }: { create: Vote }) => {
        if (!votes.some((vote) => match(vote, create))) votes.push(create);
        return create;
      })
    }
  };
  return database;
}

const item = (over: Partial<FeedItem>): FeedItem => ({ kind: "join", at: "2026-12-23T18:30:00.000Z", actor: "Thrall", ...over });
const FEED: FeedItem[] = [
  item({ kind: "raidKill", actor: "Onyxia", boss: "Onyxia", instance: "Onyxia's Lair", at: "2026-12-23T19:00:00.000Z" }),
  item({ kind: "donation", actor: "Mira", copper: 123_456, at: "2026-12-23T18:50:00.000Z" }),
  item({ kind: "donation", actor: "Mira", item: "Linen Cloth", count: 20, at: "2026-12-23T18:40:00.000Z" }),
  item({ kind: "donation", actor: "Mira", item: "Copper Ore", at: "2026-12-23T18:35:00.000Z" }),
  item({ kind: "join", actor: "Thrall" }),
  item({ kind: "promote", actor: "Kev", target: "Jaina", rank: "Officer", at: "2026-12-20T12:00:00.000Z" }),
  item({ kind: "leave", actor: "Garrosh", at: "2026-12-01T12:00:00.000Z" })
];
const WEEK: WeekView = {
  characters: [{ name: "Mira", lockouts: [{ instanceName: "Onyxia's Lair", killed: 1, total: 1, resetAt: new Date("2026-12-29T15:00:00Z") }] }, { name: "Lowbie", lockouts: null }],
  recap: { start: new Date("2026-12-15T15:00:00Z"), end: new Date("2026-12-22T15:00:00Z"), points: 42, entries: 3, badges: ["first-clear"], moreBadges: false,
    signups: [{ title: "Onyxia Friday", at: new Date("2026-12-25T23:00:00Z"), status: "SIGNED_UP" }] }
};

async function setup(options: { guilds?: { id: string; name: string }[]; member?: boolean } = {}) {
  const memory = memoryWebStore().store;
  const account = await memory.upsertAccount({ id: "user1", username: "Tester", displayName: "Tester" }, NOW);
  await memory.createSession(account.id, hashToken("session"), new Date(NOW.getTime() + 600_000));
  const database = db();
  const voted = vi.fn();
  const feed = vi.fn(async (_user: string, _guild: string, _now: Date, days: number) => ({ days, items: FEED }));
  const week = vi.fn(async () => WEEK);
  const guild = { id: "g1", name: "Québec Gold", discordId: "123456" };
  const deps: WebMemberGuildDeps = {
    guilds: async () => options.guilds ?? [{ id: "g1", name: "Québec Gold" }],
    authorize: async (_user, guildId) => options.member === false || guildId !== "g1" ? null : guild,
    news: (user, guildDiscordId) => announcementsFor(database as never, user, guildDiscordId),
    polls: (user, guildDiscordId, now) => pollsFor(database as never, user, guildDiscordId, () => true, now),
    vote: (user, input, now) => votePoll(database as never, user, input, () => true, now),
    voted, feed, week
  };
  const web = createWebMemberGuild(deps);
  const app = createWebApp({ store: memory, auth: { clientId: "1", clientSecret: "x", siteUrl: "https://guildedwow.com", sessionSecret: SECRET }, allows: () => true, postApplication: async () => null, now: () => NOW, routes: [retiredToolsRoute, web.route], meSections: [web.meSection] });
  const cookie = `${SESSION_COOKIE}=${sign(SECRET, "session")}`;
  const get = async (path: string, query = "", signedIn = true): Promise<WebResponse> =>
    (await app.respond({ method: "GET", path, query: new URLSearchParams(query), headers: signedIn ? { cookie } : {} })) as WebResponse;
  const vote = async (poll: string, choices: string[], opts: { csrf?: string | null; lang?: string; guild?: string; path?: string } = {}): Promise<WebResponse> => {
    const body = new URLSearchParams({ guild: opts.guild ?? "g1", poll });
    for (const choice of choices) body.append("choice", choice);
    if (opts.csrf !== null) body.set("csrf", opts.csrf ?? csrfToken(SECRET, "session"));
    return (await app.respond({ method: "POST", path: opts.path ?? ME_POLLS_PATH, query: new URLSearchParams(`lang=${opts.lang ?? "en"}`), headers: { cookie, "content-type": "application/x-www-form-urlencoded", origin: "https://guildedwow.com" }, body: body.toString() })) as WebResponse;
  };
  return { get, vote, database, voted, feed, week };
}

describe("guild pages on My Guilded: access", () => {
  it("are not retired tools, and ask a signed-out visitor to sign in", async () => {
    const { get } = await setup();
    for (const path of [ME_NEWS_PATH, ME_POLLS_PATH, ME_ACTIVITY_PATH, ME_WEEK_PATH]) {
      expect(RETIRED_TOOLS.test(path)).toBe(false);
      expect((await get(path, "guild=g1", false)).status).toBe(401);
    }
  });
  it("send a member of one guild straight to it, and list several", async () => {
    const one = await setup();
    const redirect = await one.get(ME_NEWS_PATH);
    expect(redirect.status).toBe(302);
    expect(String(redirect.headers["location"])).toContain("guild=g1");
    const two = await setup({ guilds: [{ id: "g1", name: "Québec Gold" }, { id: "g2", name: "Other Guild" }] });
    const list = await two.get(ME_POLLS_PATH);
    expect(list.status).toBe(200);
    expect(list.body).toContain("Other Guild");
    expect(list.body).toContain("guild=g2");
  });
  it("refuse someone who is not a member there, never cached and never indexed", async () => {
    const { get, feed, week } = await setup({ member: false });
    for (const path of [ME_NEWS_PATH, ME_POLLS_PATH, ME_ACTIVITY_PATH, ME_WEEK_PATH]) {
      const page = await get(path, "guild=g1");
      expect(page.status).toBe(403);
      expect(page.headers["cache-control"]).toBe("private, no-store");
      expect(page.body).toContain("noindex");
    }
    expect(feed).not.toHaveBeenCalled();
    expect(week).not.toHaveBeenCalled();
    expect((await get(ME_NEWS_PATH, "guild=bad%20id")).status).toBe(400);
  });
  it("take a vote only with the session's CSRF token, and no POST on the read-only pages", async () => {
    const { vote, database } = await setup();
    expect((await vote("pollopen1", ["1"], { csrf: "wrong" })).status).toBe(403);
    expect((await vote("pollopen1", ["1"], { csrf: null })).status).toBe(403);
    expect(database.votes.some((row) => row.memberId === "m1")).toBe(false);
    for (const path of [ME_NEWS_PATH, ME_ACTIVITY_PATH, ME_WEEK_PATH]) expect((await vote("pollopen1", ["1"], { path })).status).toBe(405);
  });
  it("are linked from /me/ for members", async () => {
    const { get } = await setup();
    const me = await get("/me/");
    expect(me.body).toContain("Guild news, polls and activity");
    expect(me.body).toContain(ME_POLLS_PATH);
    const none = await setup({ guilds: [] });
    expect((await none.get("/me/")).body).not.toContain("Guild news, polls and activity");
  });
});

describe("News", () => {
  it("shows the pinned announcement first, links, escapes, and folds a long post behind Read more", async () => {
    const { get } = await setup();
    const page = await get(ME_NEWS_PATH, "guild=g1");
    expect(page.status).toBe(200);
    expect(page.headers["cache-control"]).toBe("private, no-store");
    expect(page.body.indexOf("Raid rules")).toBeLessThan(page.body.indexOf("Holiday"));
    expect(page.body).toContain("Pinned");
    expect(page.body).toContain('<a href="https://example.com/rules"');
    expect(page.body).toContain("Holiday &lt;events&gt;");
    expect(page.body).toContain("Read more");
    expect(page.body).toContain("Officer Kev");
    expect(page.body).toContain("edited");
    const french = await get(ME_NEWS_PATH, "guild=g1&lang=fr");
    expect(french.body).toContain("Nouvelles de la guilde");
    expect(french.body).toContain("Épinglée");
  });
});

describe("Polls", () => {
  it("lists open polls not voted first, closed ones with their winner, counts only", async () => {
    const { get } = await setup();
    const page = await get(ME_POLLS_PATH, "guild=g1");
    expect(page.status).toBe(200);
    const body = page.body;
    expect(body.indexOf("Raid night?")).toBeLessThan(body.indexOf("Guild name?"));
    expect(body).toContain("NOT VOTED");
    expect(body).toContain('type="radio"');
    expect(body).toContain('type="checkbox"');
    expect(body).toContain("pick up to 2");
    expect(body).toContain("👑 B");
    expect(body).toContain(`name="csrf" value="${csrfToken(SECRET, "session")}"`);
  });
  it("records a vote through the phone's vote path, refreshes the Discord post and shows it", async () => {
    const { get, vote, database, voted } = await setup();
    const answer = await vote("pollopen1", ["1"]);
    expect(answer.status).toBe(303);
    expect(String(answer.headers["location"])).toContain("done=voted");
    expect(String(answer.headers["location"])).toContain("#poll-pollopen1");
    expect(database.votes.filter((row) => row.memberId === "m1")).toEqual([{ pollId: "pollopen1", memberId: "m1", option: 1 }]);
    expect(voted).toHaveBeenCalledWith("g1", "pollopen1");
    // Voting again replaces the single pick: still one vote per member.
    await vote("pollopen1", ["0"]);
    expect(database.votes.filter((row) => row.memberId === "m1" && row.pollId === "pollopen1")).toEqual([{ pollId: "pollopen1", memberId: "m1", option: 0 }]);
    const page = await get(ME_POLLS_PATH, "guild=g1&done=voted");
    expect(page.body).toContain("Your vote is in.");
    expect(page.body).toContain("your pick");
    expect(page.body).toContain("Change my vote");
  });
  it("takes several picks on a multiple-choice poll, refuses too many, and clears with none", async () => {
    const { vote, database } = await setup();
    expect((await vote("pollmulti1", ["0", "2"])).status).toBe(303);
    expect(database.votes.filter((row) => row.pollId === "pollmulti1").map((row) => row.option).sort()).toEqual([0, 2]);
    const tooMany = await vote("pollmulti1", ["0", "1", "2"]);
    expect(tooMany.status).toBe(400);
    expect(tooMany.body).toContain("Pick an option, then vote.");
    expect((await vote("pollmulti1", [])).status).toBe(303);
    expect(database.votes.filter((row) => row.pollId === "pollmulti1")).toEqual([]);
  });
  it("refuses a closed poll, a missing poll, a bad form and a non-member, in the page's language", async () => {
    const { vote, voted } = await setup();
    const closed = await vote("pollshut1", ["0"], { lang: "fr" });
    expect(closed.status).toBe(409);
    expect(closed.body).toContain("Ce sondage est fermé.");
    expect((await vote("pollgone99", ["0"])).status).toBe(404);
    expect((await vote("pollopen1", ["x"])).status).toBe(400);
    expect((await vote("bad", ["0"])).status).toBe(400);
    expect((await vote("pollopen1", [])).body).toContain("Pick an option, then vote.");
    expect((await vote("pollopen1", ["0"], { guild: "g2" })).status).toBe(403);
    expect(voted).not.toHaveBeenCalled();
  });
});

describe("Activity", () => {
  it("shows the week summary, the filters, folded gifts and a 30-day link", async () => {
    const { get, feed } = await setup();
    const page = await get(ME_ACTIVITY_PATH, "guild=g1");
    expect(page.status).toBe(200);
    expect(page.body).toContain("This week: 1 joined, 0 left, 3 gifts, 1 kills");
    expect(page.body).toContain("gave 3 gifts to the guild bank");
    expect(page.body).toContain("12g 34s 56c");
    expect(page.body).toContain("Onyxia</strong> defeated (Onyxia&#39;s Lair)");
    expect(page.body).toContain("days=30");
    const kills = await get(ME_ACTIVITY_PATH, "guild=g1&show=kills&days=30");
    expect(kills.body).toContain("Onyxia");
    expect(kills.body).not.toContain("Thrall");
    expect(feed).toHaveBeenLastCalledWith("user1", "123456", NOW, 30);
  });
});

describe("My week", () => {
  it("shows both resets, my lockouts and what is left, and my recap", async () => {
    const { get } = await setup();
    const page = await get(ME_WEEK_PATH, "guild=g1");
    expect(page.status).toBe(200);
    expect(page.body).toContain("Americas");
    expect(page.body).toContain("Europe");
    expect(page.body).toContain("Onyxia&#39;s Lair 1/1");
    expect(page.body).toContain("No report this week");
    expect(page.body).toContain("<strong>42</strong>");
    expect(page.body).toContain("Onyxia Friday");
    expect(page.body).toContain("Signed up");
    expect((await get(ME_WEEK_PATH, "guild=g1&lang=fr")).body).toContain("Ma semaine");
  });
});

describe("pure helpers", () => {
  it("makes only web links clickable and escapes the rest", () => {
    expect(linkedText("See https://a.example/x. <b>\nnext")).toBe('See <a href="https://a.example/x" rel="nofollow noopener noreferrer ugc">https://a.example/x</a>. &lt;b&gt;<br>next');
    expect(linkedText("javascript:alert(1)")).not.toContain("<a");
  });
  it("cuts a long post at a space, and leaves a short one whole", () => {
    expect(readMoreCut("short")).toBeNull();
    const text = "word ".repeat(150);
    const cut = readMoreCut(text)!;
    expect(cut).toBeLessThanOrEqual(420);
    expect(text[cut]).toBe(" ");
    expect(readMoreCut("a\nb\nc\nd\ne\nf")).not.toBeNull();
  });
  const poll = (over: Partial<PhonePoll>): PhonePoll => ({ id: "p", question: "q", options: ["a", "b"], maxChoices: 1, closed: false, closesAt: null, createdAt: "", counts: [0, 0], total: 0, mine: [], ...over });
  it("orders polls and finds winners and ties", () => {
    const ordered = pollOrder([poll({ id: "mine", mine: [0] }), poll({ id: "closed", closed: true }), poll({ id: "todo" })]);
    expect(ordered.map((row) => row.id)).toEqual(["todo", "mine", "closed"]);
    expect(pollWinners(poll({ counts: [2, 1], total: 3 }))).toEqual([0]);
    expect(pollWinners(poll({ counts: [2, 2], total: 4 }))).toEqual([0, 1]);
    expect(pollWinners(poll({}))).toEqual([]);
  });
  it("counts down to a poll's close", () => {
    expect(closesIn(null, NOW, en)).toBeNull();
    expect(closesIn("2026-12-23T20:30:00Z", NOW, en)).toEqual({ text: "30 min", soon: true });
    expect(closesIn("2026-12-24T08:00:00Z", NOW, en)).toEqual({ text: "12 h", soon: true });
    expect(closesIn("2026-12-28T20:00:00Z", NOW, fr)).toEqual({ text: "5 jours", soon: false });
    expect(closesIn("2026-12-23T19:00:00Z", NOW, en)).toBeNull();
  });
  it("filters, folds and sums the feed", () => {
    expect(filterFeed(FEED, "gifts")).toHaveLength(3);
    expect(filterFeed(FEED, "members").map((row) => row.actor)).toEqual(["Thrall", "Garrosh"]);
    const rows = foldGifts(FEED);
    expect(rows.filter((row) => row.kind === "gifts")).toHaveLength(1);
    expect(rows).toHaveLength(FEED.length - 2);
    expect(weekSummary(FEED, NOW)).toEqual({ joined: 1, left: 0, gifts: 3, kills: 1 });
    expect(money(123_456)).toBe("12g 34s 56c");
    expect(money(0)).toBe("0c");
    expect(money(10_000)).toBe("1g");
    expect(feedLine(item({ kind: "removed", actor: "Kev", target: "<x>" }), "en")).toBe("Kev removed <strong>&lt;x&gt;</strong> from the guild");
  });
  it("finds the next weekly reset in each region", () => {
    expect(nextWeeklyReset(NOW, "na").toISOString()).toBe("2026-12-29T15:00:00.000Z");
    expect(nextWeeklyReset(NOW, "eu").toISOString()).toBe("2026-12-30T04:00:00.000Z");
    expect(nextWeeklyReset(new Date("2026-12-22T14:00:00Z"), "na").toISOString()).toBe("2026-12-22T15:00:00.000Z");
    expect(nextWeeklyReset(new Date("2026-12-22T15:00:00Z"), "na").toISOString()).toBe("2026-12-29T15:00:00.000Z");
    expect(countdown(2 * 86_400_000 + 4 * 3_600_000, "en")).toBe("2d 4h");
    expect(countdown(2 * 86_400_000, "fr")).toBe("2j");
    expect(countdown(12 * 60_000, "en")).toBe("12m");
  });
  it("words the poll service's refusals", () => {
    expect(voteRefusal("This poll is closed.", en)).toBe("This poll is closed.");
    expect(voteRefusal("You can pick up to 2 options. Click a picked option again to remove it first.", en)).toBe("You can pick up to 2 options.");
    expect(voteRefusal("database exploded", en)).not.toContain("database");
  });
});
