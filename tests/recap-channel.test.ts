import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("../src/database.js", () => ({ prisma: {} }));
vi.mock("../src/services/guild.js", () => ({ createGuildService: () => ({}) }));
import { editHallEntry, HALL_CARD_FILE, HALL_MARKER, RACE_BOARD_TITLES, syncHallOfFame, type HallPayload, type HallStored, type RaceBoardData, type RaceRow } from "../src/services/race-board.js";
import { assertCardRules } from "../src/services/card-kit.js";
import { drawWeeklyRecap } from "../src/services/card-weekly-recap.js";
import { cleanupRecapChannels, compactHallPayload, inRecapChannel, losingRaceView, previewRecapCleanup, raceListUrl, recapHallChannel, recapPreviewText, recapRaceCard, recapRaceEmbed, switchRecapOff, switchRecapOn, type RecapHallEntry } from "../src/services/recap-channel.js";

const now = new Date("2026-12-28T16:00:00Z"), DAY = 86_400_000;
const ago = (days: number) => new Date(now.getTime() - days * DAY);
const row = (name: string, level: number, over: Partial<RaceRow> = {}): RaceRow => ({ key: name.toLowerCase(), name, className: "Mage", race: "Orc", level, reachedMaxAt: null, firstSeenAt: ago(50), weekGain: 0, memberId: null, discordId: null, professions: [], lastSeenAt: ago(1), ...over });
const board = (rows: RaceRow[]): RaceBoardData => ({ rows, total: rows.length, finished: rows.filter(r => r.level >= 60).length, edition: "forever" });
const entry = (order: number, days: number, name = `Hero ${order}`): RecapHallEntry => ({ order, name, className: "Hunter", race: "Orc", reachedAt: ago(days) });

describe("the pinned race post", () => {
  const hall = Array.from({ length: 60 }, (_, i) => entry(i + 1, 60 - i));
  const rows = [...hall.map(h => row(h.name, 60, { reachedMaxAt: h.reachedAt })), row("Almost There", 59, { weekGain: 3 }), row("Gone Quiet", 59, { lastSeenAt: ago(30) }), row("Unknown Seen", 57, { lastSeenAt: null }), row("Far Behind", 30, { weekGain: 5 })];
  it("shows the newest arrivals, not the first 50, and who is closest", () => {
    const card = recapRaceCard(board(rows), hall, "fr", now, "America/Toronto");
    const [arrived, closest] = card.weeklyRecap!.panels;
    expect(arrived!.rows.map(r => r.right)).toEqual(["60e", "59e", "58e", "57e", "56e", "55e"]);
    expect(closest!.rows.map(r => r.name)).toEqual(["Almost There", "Unknown Seen", "Far Behind"]);
    expect(card.weeklyRecap!.tiles.map(t => [t.value, t.label])).toEqual([["60", "arrivés au 60"], ["6", "nouveaux 60"], ["2", "presque rendus"], ["8", "niveaux gagnés"]]);
  });
  it("counts everyone who got there, also those who left the guild", () => {
    const card = recapRaceCard(board([row("Hero 97", 60)]), [entry(97, 0), entry(3, 40)], "en", now);
    expect(card.weeklyRecap!.tiles[0]).toMatchObject({ value: "97", note: "1 in the guild now" });
    expect(card.weeklyRecap!.panels).toHaveLength(1);
  });
  it("draws within the card rules, full and empty", async () => {
    for (const card of [recapRaceCard(board(rows), hall, "fr", now), recapRaceCard(board([]), [], "en", now)]) assertCardRules((await drawWeeklyRecap(card)).report);
  });
  it("keeps the board's title, so the bot finds its post again, and links the full list only for a guild that shares its pages", () => {
    const url = raceListUrl("https://guildedwow.com/x", true, "g 1", "fr");
    expect(url).toBe("https://guildedwow.com/leaderboards/levels/?guild=g%201&lang=fr");
    expect(raceListUrl("https://guildedwow.com", false, "g", "fr")).toBeNull();
    expect(raceListUrl(undefined, true, "g", "fr")).toBeNull();
    const json = recapRaceEmbed(board(rows), hall, "fr", { url, picture: true }).toJSON();
    expect(RACE_BOARD_TITLES).toContain(json.title);
    expect(json.description).toContain(url);
    expect(json.description).not.toContain("Hero 60");
    expect(recapRaceEmbed(board(rows), hall, "fr", { picture: false }).toJSON().description).toContain("Hero 60");
  });
});

const stored = (over: Partial<HallStored>): HallStored => ({ id: "h1", nameKey: "aria stone", order: 12, name: "Aria Stone", className: "Mage", race: "Orc", reachedAt: ago(20), firstSeenAt: ago(50), professions: null, memberDiscordId: "42", messageId: "m1", posted: true, backfilled: false, removed: false, ...over });
const hallDb = (rows: HallStored[]) => ({ raceHallEntry: { findMany: vi.fn(async () => rows), create: vi.fn(async ({ data }: { data: object }) => { const made = { ...stored({ id: "new" }), ...data }; rows.push(made); return made; }),
  update: vi.fn(async ({ data }: { data: object }) => Object.assign(rows[0]!, data)), delete: vi.fn() }, memberMilestone: { findMany: vi.fn(async () => []) } }) as never;

describe("level 60 posts in the recap channel", () => {
  it("are the picture and one line, with the member", () => {
    const file = {} as never;
    const payload = { embeds: [{ data: { title: "🏆 No. 12", description: "**Aria**\n<@42>" } }], files: [file], allowedMentions: { parse: [] } } as unknown as HallPayload;
    expect(compactHallPayload(payload)).toMatchObject({ content: "**🏆 No. 12** <@42>", embeds: [], files: [file] });
    expect(compactHallPayload({ ...payload, files: [] })).toEqual({ ...payload, files: [] }); // no picture: the text is all there is
  });
  it("sends a new 60 compact", async () => {
    const send = vi.fn<(payload: HallPayload) => Promise<{ id: string }>>(async () => ({ id: "s1" })), rows: HallStored[] = [];
    await syncHallOfFame(hallDb(rows), recapHallChannel({ send, messages: { fetch: vi.fn(async () => null) } }), "g", board([row("Aria Stone", 60, { reachedMaxAt: now })]), "en", ago(40), now);
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]![0].files).toHaveLength(1);
    expect(send.mock.calls[0]![0].embeds).toEqual([]);
  });
  it("correcting an entry whose card has left never posts that card again", async () => {
    const send = vi.fn(async () => ({ id: "s1" })), rows = [stored({})];
    const missing = { send, messages: { fetch: vi.fn(async () => { throw Object.assign(new Error("Unknown Message"), { code: 10008 }); }) } };
    expect((await editHallEntry(hallDb(rows), recapHallChannel(missing), "g", "12", { race: "Troll" }, [], "en")).ok).toBe(true);
    expect(rows[0]!.race).toBe("Troll");
    expect(send).not.toHaveBeenCalled();
  });
  it("still rewrites a card that is there", async () => {
    const edit = vi.fn<(payload: HallPayload) => Promise<unknown>>(async () => undefined);
    await editHallEntry(hallDb([stored({})]), recapHallChannel({ send: vi.fn(async () => ({ id: "x" })), messages: { fetch: vi.fn(async () => ({ id: "m1", edit })) } }), "g", "12", { race: "Troll" }, [], "en");
    expect(edit).toHaveBeenCalledOnce();
    expect(edit.mock.calls[0]![0]).toMatchObject({ embeds: [], attachments: [] });
  });
  it("stay compact when newer professions redraw them", async () => {
    const edit = vi.fn<(payload: HallPayload) => Promise<unknown>>(async () => undefined), send = vi.fn(async () => ({ id: "x" }));
    const rows = [stored({ reachedAt: ago(1), professions: "Mining 150" })];
    await syncHallOfFame(hallDb(rows), recapHallChannel({ send, messages: { fetch: vi.fn(async () => ({ id: "m1", edit })) } }), "g",
      board([row("Aria Stone", 60, { reachedMaxAt: ago(1), professions: ["Mining 265"], professionsAt: now })]), "en", ago(40), now);
    expect(edit).toHaveBeenCalledOnce();
    expect(edit.mock.calls[0]![0]).toMatchObject({ embeds: [], attachments: [] });
    expect(rows[0]!.professions).toContain("265");
    expect(send).not.toHaveBeenCalled();
  });
});

let n = 0;
const post = (days: number, over: Record<string, unknown> = {}) => {
  const createdTimestamp = ago(days).getTime();
  return { id: (((BigInt(createdTimestamp) - 1_420_070_400_000n) << 22n) + BigInt(n++)).toString(), author: { id: "bot" }, pinned: false, hasThread: false, createdTimestamp, embeds: [] as object[], attachments: new Map<string, { name: string }>(), delete: vi.fn(async () => undefined), ...over };
};
const file = (name: string) => ({ attachments: new Map([["a", { name }]]) });
const KEYS: Record<string, string> = { daily: "daily-recap:2026-12-18", weekly: "weekly-wow:2026-12-15T15:00:00.000Z", records: "weekly-records:2026-12-15T15:00:00.000Z" };
function setup(posts: ReturnType<typeof post>[], settings: object = {}) {
  const newest = [...posts].sort((a, b) => b.createdTimestamp - a.createdTimestamp);
  const fetch = vi.fn(async () => new Map(newest.map(p => [p.id, p])));
  const channel = { isTextBased: () => true, messages: { fetch } };
  const findMany = vi.fn<(query: unknown) => Promise<unknown[]>>(async () => [{ guildId: "g", recapChannelEnabled: true, raceBoardChannelId: "recap", weeklyReportChannelId: "recap", guild: { discordId: "guild" }, ...settings }]);
  const database = { guildSettings: { findMany }, discordJob: { findMany: vi.fn(async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.flatMap(id => KEYS[id] ? [{ id, key: KEYS[id] }] : [])) } };
  const client = { user: { id: "bot" }, guilds: { cache: new Map([["guild", { channels: { fetch: vi.fn(async () => channel) } }]]) } };
  return { client: client as never, database: database as never, channel: channel as never, findMany, fetch };
}

describe("the recap channel's cleanup", () => {
  const gone = () => [post(8, file("guilded-card-daily.png")), post(9, file(HALL_CARD_FILE)), post(9, { embeds: [{ footer: { text: `${HALL_MARKER} • g • aria stone` } }] })];
  const kept = () => [post(30, file("guilded-card-weekly.png")), post(30, file("guilded-card-records.png")), post(20, { ...file("race.png"), pinned: true }), post(6, file("guilded-card-daily.png")), post(6, file(HALL_CARD_FILE)),
    post(40, { embeds: [{ footer: { text: `${HALL_MARKER} • g • summary` } }] }), post(40, file("guilded-card-unknown.png")), post(40), post(40, { ...file(HALL_CARD_FILE), author: { id: "someone" } })];
  it("clears daily recaps and level 60 cards after a week, and nothing else", async () => {
    const go = gone(), stay = kept(), t = setup([...go, ...stay]);
    expect(await cleanupRecapChannels(t.client, t.database, now)).toBe(go.length);
    for (const p of go) expect(p.delete).toHaveBeenCalledOnce();
    for (const p of stay) expect(p.delete).not.toHaveBeenCalled();
    expect(t.findMany.mock.calls[0]![0]).toMatchObject({ where: { recapChannelEnabled: true } });
  });
  it("never touches a channel the race does not share with the weekly report", async () => {
    const go = gone(), t = setup(go, { raceBoardChannelId: "old-race" });
    expect(await cleanupRecapChannels(t.client, t.database, now)).toBe(0);
    expect(t.fetch).not.toHaveBeenCalled();
    expect(inRecapChannel({ recapChannelEnabled: true, raceBoardChannelId: "a", weeklyReportChannelId: "b" })).toBe(false);
    expect(inRecapChannel({ recapChannelEnabled: false, raceBoardChannelId: "a", weeklyReportChannelId: "a" })).toBe(false);
    expect(inRecapChannel({ recapChannelEnabled: true, raceBoardChannelId: null, weeklyReportChannelId: null })).toBe(false);
  });
  it("the preview counts them, says who would lose the race, and removes nothing", async () => {
    const go = gone(), t = setup([...go, ...kept()]);
    const sweep = await previewRecapCleanup(t.channel, t.database, "g", "bot", now);
    const text = recapPreviewText({ recapId: "recap", raceId: "race", sweep, lost: 2 }, "fr");
    expect(text).toContain("1 bilans du jour");
    expect(text).toContain("2 cartes de niveau 60");
    expect(text).toContain("<#race> resterait tel quel");
    expect(text).toContain("2 membre(s)");
    for (const p of go) expect(p.delete).not.toHaveBeenCalled();
  });
  it("counts the members who can read the race but not the recap channel, without bots", () => {
    const members = (ids: string[]) => ({ members: new Map(ids.map(id => [id, { user: { bot: id === "bot" } }])) });
    expect(losingRaceView(members(["a", "b", "bot"]), members(["b"]))).toBe(1);
    expect(losingRaceView(null, members(["b"]))).toBe(0);
  });
});

describe("the officer's switch", () => {
  const db = () => { const update = vi.fn<(query: { data: Record<string, unknown> }) => Promise<unknown>>(async () => ({})); return { update, db: { guildSettings: { update } } as never }; };
  it("is off by default, so no other server changes", () => {
    expect(readFileSync("prisma/schema.prisma", "utf8")).toMatch(/recapChannelEnabled\s+Boolean\s+@default\(false\)/);
    expect(readFileSync("prisma/migrations/20270516110000_recap_channel/migration.sql", "utf8")).toContain('"recapChannelEnabled" BOOLEAN NOT NULL DEFAULT false');
  });
  it("moves the race into the weekly report channel and remembers where it was", async () => {
    const t = db();
    await switchRecapOn(t.db, "g", { raceBoardChannelId: "race", raceBoardMessageId: "m1", weeklyReportChannelId: "recap" });
    expect(t.update.mock.calls[0]![0].data).toEqual({ recapChannelEnabled: true, raceBoardEnabled: true, raceBoardChannelId: "recap", raceBoardMessageId: null, recapOldRaceChannelId: "race", recapOldRaceMessageId: "m1" });
  });
  it("puts it back, and takes its own post out of the recap channel", async () => {
    const t = db(), remove = vi.fn(async () => undefined);
    await switchRecapOff(t.db, "g", { recapChannelEnabled: true, raceBoardChannelId: "recap", raceBoardMessageId: "m2", weeklyReportChannelId: "recap", recapOldRaceChannelId: "race", recapOldRaceMessageId: "m1" },
      { channels: { fetch: vi.fn(async () => ({ isTextBased: () => true, messages: { delete: remove } })) } } as never);
    expect(remove).toHaveBeenCalledWith("m2");
    expect(t.update.mock.calls[0]![0].data).toMatchObject({ recapChannelEnabled: false, raceBoardChannelId: "race", raceBoardMessageId: "m1", recapOldRaceChannelId: null });
  });
  it("without an old channel the race stays where it is, as the usual board", async () => {
    const t = db();
    await switchRecapOff(t.db, "g", { recapChannelEnabled: true, raceBoardChannelId: "recap", raceBoardMessageId: "m2", weeklyReportChannelId: "recap" }, null);
    expect(t.update.mock.calls[0]![0].data).toEqual({ recapChannelEnabled: false, recapOldRaceChannelId: null, recapOldRaceMessageId: null });
  });
});
