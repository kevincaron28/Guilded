import { describe, expect, it, vi } from "vitest";
import { createWebApp, type WebResponse } from "../src/services/web-app.js";
import { csrfToken, hashToken, SESSION_COOKIE, sign } from "../src/services/web-auth.js";
import { RETIRED_TOOLS, retiredToolsRoute } from "../src/services/retired-pages.js";
import { groupsFor, joinGroupFor, leaveGroupFor, type GroupRow, type GroupsService } from "../src/services/mobile-groups.js";
import { createWebGroupFinder, filterFinderGroups, refusalText, withGroupFinderLink, ME_GROUPS_PATH, type WebGroupFinderDeps } from "../src/services/web-group-finder.js";
import { memoryWebStore } from "./helpers/memory-web-store.js";

// WP10: the members' group finder on My Guilded, through the real web app (sign-in, origin and CSRF checks) and the phone's own
// list and join logic (groupsFor / joinGroupFor / leaveGroupFor) on an in-memory stand-in for Prisma and the dungeon group service.

const NOW = new Date("2026-12-23T20:00:00Z");
const SECRET = "s".repeat(40);
const member = { id: "m1", guildId: "g1", displayName: "Kev", guild: { name: "Québec Gold", gameEdition: "forever" } };
const leader = { id: "m2", displayName: "Leader", characters: [{ id: "c9", name: "Borin", displayName: null, className: "Warrior", level: 60, readinessSnapshots: [{ itemLevel: 57, inspectedAt: new Date("2026-12-22T20:00:00Z") }] }] };
const me = { id: "m1", displayName: "Kev", characters: [{ id: "c1", name: "Mira", displayName: null, className: "Mage", level: 60, readinessSnapshots: [] }] };
const group = (over: Record<string, unknown> = {}) => ({
  id: "grp1", guildId: "g1", title: "Stratholme Live", kind: "DUNGEON", activity: null, maxSize: 5, minLevel: 55, maxLevel: 60, leaderId: "m2", status: "OPEN",
  createdAt: new Date("2026-12-23T18:00:00Z"), dungeonName: "Stratholme",
  signups: [{ memberId: "m2", role: "TANK", status: "SIGNED_UP", joinedAt: new Date(), member: leader }], ...over
});
const myCharacters = [
  { id: "c1", name: "Mira", displayName: null, className: "Mage", level: 60, raidRole: "DPS", realm: null, race: null, ruleset: null },
  { id: "c2", name: "Aria", displayName: null, className: "Priest", level: 58, raidRole: "HEALER", realm: null, race: null, ruleset: null },
  { id: "c3", name: "Lowbie", displayName: null, className: "Rogue", level: 20, raidRole: "DPS", realm: null, race: null, ruleset: null }
];
function db(rows: unknown[] = [group()]) {
  const first = rows[0] as { signups: { memberId: string }[] } | undefined;
  return {
    member: { findFirst: vi.fn(async ({ where }: { where: { guild: { discordId: string } } }) => where.guild.discordId === "123456" ? member : null) },
    character: { findMany: vi.fn(async () => myCharacters) },
    dungeonGroup: {
      findMany: vi.fn(async () => rows),
      // The "already in this group" read names signups; the group read does not.
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => where["signups"] ? (first?.signups.some(signup => signup.memberId === "m1") ? first : null) : first ?? null)
    },
    guildSettings: { findUnique: vi.fn(async () => null) },
    pugRequest: { findMany: vi.fn(async () => []), findUnique: vi.fn(async () => null) },
    pugBoardGuild: { findUnique: vi.fn(async () => null) },
    pugBlock: { findMany: vi.fn(async () => []) },
    pugSignup: { deleteMany: vi.fn(async () => ({ count: 1 })) }
  };
}
const service = () => ({
  create: vi.fn(),
  join: vi.fn(async () => ({ group: group(), signup: { status: "SIGNED_UP" }, promoted: [] })),
  leave: vi.fn(async () => ({ removed: {}, promoted: [] }))
});

async function setup(options: { rows?: unknown[]; guilds?: { discordId: string; name: string }[] } = {}) {
  const memory = memoryWebStore().store;
  const account = await memory.upsertAccount({ id: "user1", username: "Tester", displayName: "Tester" }, NOW);
  await memory.createSession(account.id, hashToken("session"), new Date(NOW.getTime() + 600_000));
  const database = db(options.rows);
  const groups = service();
  const changed = vi.fn();
  const deps: WebGroupFinderDeps = {
    guilds: async () => options.guilds ?? [{ discordId: "123456", name: "Québec Gold" }],
    list: (user, guild) => groupsFor(database as never, user, guild, () => true, NOW, async () => null),
    join: (user, body) => joinGroupFor(database as never, groups as unknown as GroupsService, user, body, () => true, NOW),
    leave: (user, body) => leaveGroupFor(database as never, groups as unknown as GroupsService, user, body, () => true),
    changed
  };
  const finder = createWebGroupFinder(deps);
  const app = createWebApp({ store: memory, auth: { clientId: "1", clientSecret: "x", siteUrl: "https://guildedwow.com", sessionSecret: SECRET }, allows: () => true, postApplication: async () => null, now: () => NOW, routes: [retiredToolsRoute, finder.route] });
  const cookie = `${SESSION_COOKIE}=${sign(SECRET, "session")}`;
  const get = async (query = "", signedIn = true): Promise<WebResponse> =>
    (await app.respond({ method: "GET", path: ME_GROUPS_PATH, query: new URLSearchParams(query), headers: signedIn ? { cookie } : {} })) as WebResponse;
  const post = async (fields: Record<string, string>, opts: { csrf?: string | null; lang?: string } = {}): Promise<WebResponse> => {
    const body = new URLSearchParams({ guild: "123456", group: "grp1", kind: "dungeon", ...fields });
    if (opts.csrf !== null) body.set("csrf", opts.csrf ?? csrfToken(SECRET, "session"));
    return (await app.respond({ method: "POST", path: ME_GROUPS_PATH, query: new URLSearchParams(`lang=${opts.lang ?? "en"}`), headers: { cookie, "content-type": "application/x-www-form-urlencoded", origin: "https://guildedwow.com" }, body: body.toString() })) as WebResponse;
  };
  return { get, post, groups, changed, finder };
}

describe("the group finder on My Guilded", () => {
  it("is back on the website: no longer a retired tool, and asks a signed-out visitor to sign in", async () => {
    expect(RETIRED_TOOLS.test("/me/groups")).toBe(false);
    const { get } = await setup();
    const answer = await get("", false);
    expect(answer.status).toBe(401);
    expect(answer.body).toContain("/auth/login");
    expect(answer.body).not.toContain("Stratholme");
  });

  it("lists the open groups with levels, seats, player lines and Tank / Healer / DPS to join", async () => {
    const { get } = await setup();
    const answer = await get();
    expect(answer.status).toBe(200);
    const body = answer.body;
    expect(body).toContain("Stratholme Live");
    expect(body).toContain("Levels 55–60");
    expect(body).toContain("Seats: Tank 1/1 · Healer 0/1 · DPS 0/3");
    expect(body).toMatch(/<strong>Borin<\/strong> · Tank · Warrior · lvl 60 · ilvl 57 <em>\(leader\)<\/em>/);
    expect(body).toContain(`name="csrf" value="${csrfToken(SECRET, "session")}"`);
    for (const role of ["TANK", "HEALER", "DPS"]) expect(body).toContain(`name="role" value="${role}"`);
    expect(body).toMatch(/value="TANK">Tank <small>\(waitlist\)<\/small>/);
    // Only the characters that could join it in game: Lowbie is outside the levels.
    expect(body).toContain('<option value="Mira" selected>Mira</option>');
    expect(body).toContain('<option value="Aria">Aria</option>');
    expect(body).not.toContain('value="Lowbie"');
    const fr = (await get("lang=fr")).body;
    expect(fr).toContain("Recherche de groupe");
    expect(fr).toContain("Rejoindre comme");
    expect(fr).toContain("Stratholme Live");
  });

  it("joins with my picked character and role through the phone's service, then refreshes Discord and the phones", async () => {
    const { post, groups, changed } = await setup();
    const answer = await post({ intent: "join", role: "HEALER", character: "Aria" });
    expect(answer.status).toBe(303);
    expect(answer.headers["location"]).toContain("done=joined");
    expect(answer.headers["location"]).toContain("#group-grp1");
    expect(groups.join).toHaveBeenCalledWith("grp1", "g1", "m1", "HEALER", "c2");
    expect(changed).toHaveBeenCalledWith(expect.objectContaining({ guildId: "g1", groupId: "grp1", guildDiscordId: "123456", waitlisted: false }));
    groups.join.mockResolvedValueOnce({ group: group(), signup: { status: "WAITLISTED" }, promoted: [] });
    expect((await post({ intent: "join", role: "TANK", character: "Mira" })).headers["location"]).toContain("done=waitlisted");
  });

  it("refuses a form without the session's token, a character outside the levels, someone else's character and a closed group", async () => {
    const { post, groups, changed } = await setup();
    expect((await post({ intent: "join", role: "DPS", character: "Mira" }, { csrf: null })).status).toBe(403);
    const low = await post({ intent: "join", role: "DPS", character: "Lowbie" });
    expect(low.status).toBe(409);
    expect(low.body).toContain("Your character is outside this group&#39;s levels.");
    expect((await post({ intent: "join", role: "DPS", character: "Lowbie" }, { lang: "fr" })).body).toContain("Ton personnage n&#39;est pas dans les niveaux de ce groupe.");
    expect((await post({ intent: "join", role: "DPS", character: "Zed" })).status).toBe(409);
    expect((await post({ intent: "join", role: "BARD", character: "Mira" })).status).toBe(400);
    expect((await post({ intent: "steal", role: "DPS", character: "Mira" })).status).toBe(400);
    expect(groups.join).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
    const closed = await setup({ rows: [group({ status: "CLOSED" })] });
    expect((await closed.post({ intent: "join", role: "DPS", character: "Mira" })).status).toBe(404);
  });

  it("shows my seat with Change role and Leave, and leaves through the same service", async () => {
    const joined = group({ signups: [...group().signups, { memberId: "m1", role: "DPS", status: "SIGNED_UP", joinedAt: new Date(), member: me }] });
    const { get, post, groups, changed } = await setup({ rows: [joined] });
    const body = (await get()).body;
    expect(body).toContain("You are in as DPS.");
    expect(body).toContain("Change role");
    expect(body).toContain("Leave this group");
    expect(body).not.toContain('name="role" value="DPS"');
    const answer = await post({ intent: "leave" });
    expect(answer.status).toBe(303);
    expect(answer.headers["location"]).toContain("done=left");
    expect(groups.leave).toHaveBeenCalledWith("grp1", "g1", "m1");
    expect(changed).toHaveBeenCalledTimes(1);
    expect((await get("guild=123456&done=left")).body).toContain("You left the group.");
  });

  it("lets a member of several servers choose, and keeps other servers' groups to their members", async () => {
    const { get } = await setup({ guilds: [{ discordId: "123456", name: "Québec Gold" }, { discordId: "654321", name: "Other Guild" }] });
    const chooser = (await get()).body;
    expect(chooser).toContain("Choose a server");
    expect(chooser).toContain("guild=654321");
    expect((await get("guild=654321")).status).toBe(403);
    expect((await get("guild=nope")).status).toBe(400);
  });

  it("says why none of my characters can join, and shows the empty list", async () => {
    const { get } = await setup({ rows: [group({ minLevel: 10, maxLevel: 15 })] });
    expect((await get()).body).toContain("None of your characters can join this group in game");
    const empty = await setup({ rows: [] });
    expect((await empty.get()).body).toContain("No open group right now");
  });
});

describe("group finder helpers", () => {
  const row = (over: Partial<GroupRow>) => ({ id: "x", kind: "dungeon", title: "Scholomance", dungeon: "Scholomance", openRoles: ["DPS"], ...over }) as unknown as GroupRow;
  it("filters by title or dungeon, a role with a free seat, and dungeons or PvP", () => {
    const rows = [row({ id: "a" }), row({ id: "b", kind: "pvp", title: "Warsong Gulch", dungeon: null, openRoles: ["TANK", "HEALER", "DPS"] })];
    expect(filterFinderGroups(rows, { q: "scholo", need: "", kind: "" }).map(r => r.id)).toEqual(["a"]);
    expect(filterFinderGroups(rows, { q: "", need: "TANK", kind: "" }).map(r => r.id)).toEqual(["b"]);
    expect(filterFinderGroups(rows, { q: "", need: "", kind: "dungeon" }).map(r => r.id)).toEqual(["a"]);
  });
  it("reads a bilingual refusal in the page's language and leaves others as they are", () => {
    expect(refusalText("This group is of the other faction. / Ce groupe est de l'autre faction.", "fr")).toBe("Ce groupe est de l'autre faction.");
    expect(refusalText("That dungeon group is closed.", "fr")).toBe("That dungeon group is closed.");
  });
  it("adds the finder line under My Guilded's characters section only when it shows", async () => {
    const line = () => "<p>finder</p>";
    expect(await withGroupFinderLink(async () => "<p>chars</p>", line)({} as never)).toBe("<p>chars</p><p>finder</p>");
    expect(await withGroupFinderLink(async () => "", line)({} as never)).toBe("");
  });
});
