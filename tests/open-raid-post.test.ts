import { describe, expect, it, vi } from "vitest";
import { openRaidFormFor, postOpenRaidFor } from "../src/services/open-raid-post.js";

// An open raid posted from the phone or the addon (roadmap FR1): the same rules as /raid open and Discord's group finder form.

const now = new Date("2027-01-01T15:00:00Z"); // 10 AM in Toronto
const guild = "123456789012345678";
const setup = (over: { settings?: object; planned?: number; twin?: boolean; member?: boolean } = {}) => {
  const create = vi.fn(async (input: { title: string; scheduledAt: Date }) => ({ id: "raid1", ...input }));
  const db = {
    member: { findFirst: async () => over.member === false ? null : { id: "m1", guildId: "g" } },
    guildSettings: { findUnique: async () => ({ openRaidsLeadersOnly: false, raidSignupChannelId: "chan", timezone: "America/Toronto", language: "en", ...over.settings }) },
    raid: { count: async () => over.planned ?? 0, findFirst: async () => over.twin ? { id: "old" } : null }
  };
  const post = (body: object, leads = false, lang?: "en" | "fr") => postOpenRaidFor(db as never, { create } as never, "u1", { guildDiscordId: guild, raid: "barrow", day: "2027-01-02", time: "8pm to 11pm", ...body }, leads, lang, () => true, now);
  return { db, create, post };
};

describe("posting an open raid from the phone or the addon", () => {
  it("makes an open raid, never a core's, led by the poster, with its end and loot", async () => {
    const { create, post } = setup();
    expect(await post({ loot: "SOFT_RES", note: " alts  welcome " })).toEqual({ status: "ok", guildId: "g", raid: { id: "raid1", title: "Barrow Deeps", at: "2027-01-03T01:00:00.000Z", end: "2027-01-03T04:00:00.000Z" } });
    const made = create.mock.calls[0]![0] as Record<string, unknown>;
    expect(made).toMatchObject({ open: true, createdBy: "u1", leaderMemberId: "m1", preset: "barrow", lootMethod: "SOFT_RES", description: "alts welcome" });
    expect(made).not.toHaveProperty("coreId");
    expect(made).not.toHaveProperty("lootDefault");
  });

  it("asks morning or evening for a bare 7:00, then takes the answer", async () => {
    const { create, post } = setup();
    const ask = await post({ time: "7:00" });
    expect(ask).toMatchObject({ status: "ask", choices: [{ half: "pm" }, { half: "am" }] });
    expect(create).not.toHaveBeenCalled();
    expect(await post({ time: "7:00", half: "am" })).toMatchObject({ status: "ok", raid: { at: "2027-01-02T12:00:00.000Z" } });
    expect(await post({ time: "7:00", half: "pm" })).toMatchObject({ status: "ok", raid: { at: "2027-01-03T00:00:00.000Z" } });
  });

  it("keeps the limits of /raid open: two planned each, leaders only when the server says so, a signup channel", async () => {
    expect(await setup({ planned: 2 }).post({})).toMatchObject({ status: "refused", code: "refused" });
    expect(await setup({ planned: 2 }).post({}, true)).toMatchObject({ status: "ok" });
    expect(await setup({ settings: { openRaidsLeadersOnly: true } }).post({})).toMatchObject({ status: "refused" });
    expect(await setup({ settings: { raidSignupChannelId: null } }).post({}, true)).toMatchObject({ status: "refused", message: expect.stringContaining("signup channel") });
    expect(await setup({ twin: true }).post({})).toMatchObject({ status: "refused", message: "You already posted this raid for that time." });
    expect(await setup({ member: false }).post({})).toEqual({ status: "gone" });
  });

  it("refuses an unknown raid, a day that is not one and a time in the past, in the phone's language", async () => {
    const { create, post } = setup();
    expect(await post({ raid: "naxx" })).toMatchObject({ status: "refused", code: "raid" });
    expect(await post({ day: "tomorrow" })).toMatchObject({ status: "refused", code: "time" });
    expect(await post({ day: "2027-01-01", time: "9am" }, false, "fr")).toMatchObject({ status: "refused", code: "time", message: expect.stringContaining("passée") });
    expect(create).not.toHaveBeenCalled();
  });

  it("offers the raids with English names in French too, two weeks of days and why I can't post", async () => {
    const { db } = setup({ settings: { openRaidsLeadersOnly: true } });
    const form = await openRaidFormFor(db as never, "u1", guild, false, "fr", () => true, now);
    expect(form!.raids[0]).toEqual({ id: "barrow", name: "Barrow Deeps", size: 10, tanks: 2, healers: expect.any(Number), dps: expect.any(Number) });
    expect(form!.days).toHaveLength(14);
    expect(form!.days[0]!.value).toBe("2027-01-01");
    expect(form!.refusal).toBeTruthy();
    expect((await openRaidFormFor(setup().db as never, "u1", guild, false, "en", () => true, now))!.refusal).toBeNull();
  });
});
