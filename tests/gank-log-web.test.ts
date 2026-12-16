import { describe, expect, it, vi } from "vitest";
import { createGankLogWeb, gankLogBody, loadGankLogView, type GankLogView } from "../src/services/gank-log-web.js";
import type { WebContext, WebKit } from "../src/services/web-app.js";

const account = { id: "account", discordUserId: "member", username: "Name", displayName: null };
const context = (query = "", path = "/me/gank-log", signedIn = true): WebContext => ({ account: signedIn ? account : null, request: { path, method: "GET", query: new URLSearchParams(query), headers: {} },
  lang: "en", t: (en) => en, now: new Date("2026-12-16T12:00:00Z"), sessionToken: null, csrf: null, form: null, auth: null });
const kit: WebKit = { page: (status, _title, body) => ({ status, headers: {}, body }), redirect: (location) => ({ status: 303, headers: { location }, body: "" }), signInPrompt: () => ({ status: 401, headers: {}, body: "Sign in" }) };
const guild = { id: "g1", name: "Pull Before Ready", edition: "forever" };
const on = { gankLog: true, enemies: true };
const view = (patch: Partial<GankLogView> = {}): GankLogView => ({
  switches: on,
  lines: [
    { kind: "call", character: "Thrall", zone: "Stranglethorn Vale", attackers: ["Badguy", "<script>x</script>"], calledAt: new Date("2026-12-16T10:00:00Z"), cleared: true },
    { kind: "death", character: "Jaina", zone: "Tanaris", attackers: ["Rogueboi"], calledAt: new Date("2026-12-15T22:30:00Z"), cleared: false },
    { kind: "call", character: "Rexxar", zone: "Ashenvale", attackers: [], calledAt: new Date("2026-12-15T20:00:00Z"), cleared: false }
  ],
  enemies: [{ name: "Badguy", note: "camps the flight path", listed: true }, { name: "Maybe", note: null, listed: false }],
  ...patch
});

describe("gank log page body", () => {
  it("shows each line with who, what, attackers, zone and time, marks listed enemies and escapes names", () => {
    const html = gankLogBody(view(), (en) => en);
    expect(html).toContain("2026-12-16 10:00");
    expect(html).toContain("Thrall"); expect(html).toContain("Stranglethorn Vale"); expect(html).toContain("All clear");
    expect(html).toContain("🎯 Badguy");
    expect(html).toContain("Killed"); expect(html).toContain("Rogueboi");
    expect(html).toContain("no name seen");
    expect(html).not.toContain("<script>"); expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("camps the flight path");
    expect(html).toContain("1 suggestion(s) waiting");
    expect(html).not.toContain("<li>🎯 <strong>Maybe");
  });
  it("follows each officer switch and says so when both are off", () => {
    expect(gankLogBody(view({ switches: { gankLog: false, enemies: true } }), (en) => en)).not.toContain("Gank log (last 7 days)");
    expect(gankLogBody(view({ switches: { gankLog: true, enemies: false } }), (en) => en)).not.toContain("Enemy list");
    expect(gankLogBody(view({ switches: { gankLog: false, enemies: false } }), (en) => en)).toContain("turned the gank log and the enemy list off");
  });
  it("has empty states", () => {
    const html = gankLogBody(view({ lines: [], enemies: [] }), (en) => en);
    expect(html).toContain("No call for help or death in the last 7 days.");
    expect(html).toContain("Nobody yet.");
  });
});

describe("/me/gank-log route", () => {
  const access = (allowed: boolean, guilds = [guild]) => ({ authorize: vi.fn(async () => allowed ? guild : null), guilds: vi.fn(async () => guilds) });
  it("ignores other paths and needs sign-in", async () => {
    const page = createGankLogWeb(access(true), vi.fn(async () => view()));
    expect(await page.route(context("", "/me/data"), kit)).toBeNull();
    expect((await page.route(context("", "/me/gank-log", false), kit))?.status).toBe(401);
  });
  it("sends a member of one guild straight to it, and lists several", async () => {
    const one = createGankLogWeb(access(true), vi.fn(async () => view()));
    const redirect = await one.route(context(), kit);
    expect(redirect?.status).toBe(303); expect(String(redirect?.headers["location"])).toContain("guild=g1");
    expect((await one.route(context("pick=1"), kit))?.body).toContain("Pull Before Ready");
    const two = createGankLogWeb(access(true, [guild, { id: "g2", name: "Other", edition: "forever" }]), vi.fn(async () => view()));
    const list = await two.route(context(), kit);
    expect(list?.status).toBe(200); expect(list?.body).toContain("Other");
  });
  it("refuses someone who is not an active member of that guild without loading anything", async () => {
    const load = vi.fn(async () => view());
    const page = createGankLogWeb(access(false), load);
    expect((await page.route(context("guild=g1"), kit))?.status).toBe(403);
    expect(load).not.toHaveBeenCalled();
  });
  it("renders the guild's log, never cached, and answers 503 without leaking a database error", async () => {
    const load = vi.fn(async () => view());
    const page = createGankLogWeb(access(true), load);
    const result = await page.route(context("guild=g1"), kit);
    expect(result?.status).toBe(200); expect(result?.body).toContain("Thrall");
    expect(result?.headers["cache-control"]).toBe("private, no-store");
    expect(load).toHaveBeenCalledWith("g1", expect.any(Date));
    load.mockRejectedValueOnce(new Error("secret database error"));
    const failed = await page.route(context("guild=g1"), kit);
    expect(failed?.status).toBe(503); expect(failed?.body).not.toContain("secret");
  });
  it("links from /me/ only for members", async () => {
    const member = createGankLogWeb(access(true), vi.fn(async () => view()));
    expect(await member.meSection.visible!(context())).toBe(true);
    expect(await member.meSection.render(context())).toContain("/me/gank-log");
    const stranger = createGankLogWeb(access(true, []), vi.fn(async () => view()));
    expect(await stranger.meSection.visible!(context())).toBe(false);
  });
});

describe("loading the view", () => {
  it("skips what the officer switches turned off", async () => {
    const db = {
      guildSettings: { findUnique: vi.fn(async () => ({ pvpGankLogEnabled: false, pvpEnemyListEnabled: true })) },
      guildHelpCall: { findMany: vi.fn(async () => []) }, worldPvpEvent: { findMany: vi.fn(async () => []) },
      guildEnemy: { findMany: vi.fn(async () => [{ name: "Badguy", note: null, listed: true }]) }
    };
    const result = await loadGankLogView(db as never, "g1", new Date("2026-12-16T12:00:00Z"));
    expect(db.guildHelpCall.findMany).not.toHaveBeenCalled();
    expect(db.worldPvpEvent.findMany).not.toHaveBeenCalled();
    expect(result.lines).toEqual([]); expect(result.enemies).toHaveLength(1);
  });
  it("merges calls and deaths newest first", async () => {
    const db = {
      guildSettings: { findUnique: vi.fn(async () => null) },
      guildHelpCall: { findMany: vi.fn(async () => [{ memberId: "m1", character: "Thrall", zone: "Duskwood", attackers: [{ name: "Badguy" }], calledAt: new Date("2026-12-16T09:00:00Z"), clearedAt: null }]) },
      worldPvpEvent: { findMany: vi.fn(async () => [{ at: new Date("2026-12-16T11:00:00Z"), zone: "Tanaris", killer: "Rogueboi", member: { displayName: "Jaina", characters: [] } }]) },
      guildEnemy: { findMany: vi.fn(async () => []) }
    };
    const result = await loadGankLogView(db as never, "g1", new Date("2026-12-16T12:00:00Z"));
    expect(result.lines.map((line) => line.character)).toEqual(["Jaina", "Thrall"]);
    expect(result.lines[0]?.kind).toBe("death");
  });
});
