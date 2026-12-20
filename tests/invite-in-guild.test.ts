import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../src/hosted-pilot.js", () => ({ hostedPilot: { allows: () => true } }));
const { handleInGuildButton, handleInviteDismissButton, sweepInGuild } = await import("../src/services/invite-in-guild.js");
const { applyInviteReports, handleInviteConfirmButton, sweepInviteExpiry } = await import("../src/services/invite-expiry.js");
const { inviteListForAddon } = await import("../src/services/invite-queue.js");
const { notifyInviters } = await import("../src/services/invite-notify.js");

const DAY = 86_400_000, NOW = new Date("2026-12-20T18:00:00Z");
type Row = Record<string, unknown>;
const request = (over: Row = {}): Row => ({ id: "req_000001", guildId: "g1", nameKey: "copjr voldemort", displayName: "Copjr Voldemort", discordUserId: "u1", channelId: "c1", messageId: "post", notifyMessageId: "tag",
  status: "PENDING", createdAt: new Date(NOW.getTime() - 5 * DAY), invitesSent: 1, gameState: "inguild", gameStateAt: new Date(NOW.getTime() - 4 * DAY), inGuildAskedAt: null, requeuedAt: null,
  confirmAskedAt: null, expiryBaseAt: new Date(NOW.getTime() - DAY), expiryBaseSent: 0, notifiedAt: new Date(NOW.getTime() - 5 * DAY), closedAt: null, closeReason: null, cleanupAt: null, ...over });

const matches = (row: Row, where: Row): boolean => Object.entries(where).every(([key, value]) => {
  if (key === "OR") return (value as Row[]).some((part) => matches(row, part));
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const v = value as { in?: unknown[]; not?: unknown; lte?: Date };
    if (v.in) return v.in.includes(row[key]);
    if ("not" in v) return row[key] !== v.not && row[key] !== null;
    if (v.lte) return row[key] instanceof Date && (row[key] as Date) <= v.lte;
  }
  return value instanceof Date ? (row[key] as Date | null)?.getTime() === value.getTime() : row[key] === value;
});

function world(rows: Row[], options: { own?: boolean; dmClosed?: boolean; dm?: boolean; expiry?: boolean; roster?: string[] } = {}) {
  const settings = { guildId: "g1", language: "en", inviteQueueEnabled: true, inviteExpiryEnabled: options.expiry !== false, inviteExpiryDmEnabled: options.dm !== false, inviteNotifyEnabled: true, guild: { id: "g1", discordId: "d1", name: "Québec Gold" } };
  const database = {
    inviteRequest: {
      findMany: async ({ where }: { where: Row }) => rows.filter((row) => matches(row, where)).map((row) => ({ ...row })),
      findFirst: async ({ where }: { where: Row }) => rows.find((row) => matches(row, where)) ?? null,
      findUnique: async ({ where }: { where: Row }) => { const row = rows.find((item) => item["id"] === where["id"]); return row ? { ...row } : null; },
      count: async ({ where }: { where: Row }) => rows.filter((row) => matches(row, where)).length,
      update: async ({ where, data }: { where: Row; data: Row }) => Object.assign(rows.find((row) => row["id"] === where["id"])!, data),
      updateMany: async ({ where, data }: { where: Row; data: Row }) => { const hit = rows.filter((row) => matches(row, where)); hit.forEach((row) => Object.assign(row, data)); return { count: hit.length }; }
    },
    guildSettings: { findMany: async ({ where }: { where: Row }) => where["inviteExpiryEnabled"] && !settings.inviteExpiryEnabled ? [] : [settings], findUnique: async () => settings, findFirst: async () => settings },
    guildRosterEntry: { findMany: async ({ where }: { where: Row }) => where["lastOnlineAt"] ? [] : (options.roster ?? []).map((name) => ({ name })), findFirst: async () => null },
    character: { findMany: async () => [], findFirst: async () => null }
  };
  const messages = new Map<string, { id: string; author: { id: string }; content: string; components: unknown[]; payload?: Record<string, unknown> }>();
  const wrap = (id: string) => {
    const message = messages.get(id);
    if (!message) throw Object.assign(new Error("Unknown Message"), { code: 10008 });
    return { ...message, react: async () => undefined, reactions: { cache: new Map() }, reply: async () => null, delete: async () => { messages.delete(id); }, edit: async (data: Record<string, unknown>) => { Object.assign(message, data); } };
  };
  messages.set("post", { id: "post", author: { id: options.own === false ? "u1" : "bot" }, content: "<@u1> → **Copjr Voldemort**", components: [{}] });
  messages.set("tag", { id: "tag", author: { id: "bot" }, content: "<@&officer> invite please", components: [] });
  let next = 1;
  const channel = { id: "c1", isTextBased: () => true, messages: { fetch: async (id: string) => wrap(id) },
    send: async (payload: Record<string, unknown>) => { const id = `sent${next++}`; messages.set(id, { id, author: { id: "bot" }, content: String(payload["content"]), components: (payload["components"] as unknown[]) ?? [], payload }); return wrap(id); } };
  const dms: Array<{ content: string; components: unknown[] }> = [];
  const client = { user: { id: "bot" }, channels: { fetch: async () => channel },
    guilds: { fetch: async () => ({ id: "d1", roles: { fetch: async () => new Map([["officer", { id: "officer", name: "Officer" }]]) }, members: { fetch: async (id: string) => ({ id }) } }) },
    users: { fetch: async () => ({ send: async (payload: { content: string; components: unknown[] }) => { if (options.dmClosed) throw new Error("Cannot send messages to this user"); dms.push(payload); } }) } };
  return { rows, database: database as never, client: client as never, messages, dms, channel };
}
const ids = (components: unknown) => [...JSON.stringify(components).matchAll(/"custom_id":"([^"]+)"/g)].map((match) => match[1]);
const press = (w: ReturnType<typeof world>, customId: string, over: Row = {}) => ({ customId, user: { id: "u1" }, guildId: null as string | null, client: w.client, message: { id: "dm" },
  reply: vi.fn(), update: vi.fn(async () => undefined), followUp: vi.fn(async () => undefined), deferReply: vi.fn(), deferUpdate: vi.fn(), editReply: vi.fn(), ...over });

describe("a character that is already in another guild", () => {
  beforeEach(() => { vi.restoreAllMocks(); });

  it("tells the member once, removes the officers' tag and marks the request", async () => {
    const w = world([request()]);
    expect(await sweepInGuild(w.client, w.database, NOW)).toEqual({ asked: 1, closed: 0 });
    expect(w.dms).toHaveLength(1);
    expect(w.dms[0]!.content).toContain("Copjr Voldemort");
    expect(ids(w.dms[0]!.components)).toEqual(["invite:left:req_000001", "invite:stop:req_000001"]);
    expect([...w.messages.keys()]).toEqual(["post"]);
    expect(w.messages.get("post")!.content).toBe("<@u1> → **Copjr Voldemort** ⏳ in another guild");
    expect(ids(w.messages.get("post")!.components)).toEqual(["invite:done:d1", "invite:dismiss:d1"]);
    expect(w.rows[0]).toMatchObject({ status: "PENDING", inGuildAskedAt: NOW, notifyMessageId: null });
    expect(await sweepInGuild(w.client, w.database, new Date(NOW.getTime() + DAY))).toEqual({ asked: 0, closed: 0 });
    expect(w.dms).toHaveLength(1);
  });

  it.each([["their DMs are closed", { dmClosed: true }], ["the server turned these DMs off", { dm: false }]])("puts the note in the channel and pings only them when %s", async (_why, options) => {
    const w = world([request()], options);
    await sweepInGuild(w.client, w.database, NOW);
    expect(w.dms).toHaveLength(0);
    const note = w.messages.get("sent1")!;
    expect(note.payload!["allowedMentions"]).toEqual({ parse: [], users: ["u1"], repliedUser: false });
    expect(ids(note.components)).toEqual(["invite:left:req_000001", "invite:stop:req_000001", "invite:dismiss:d1"]);
    expect(w.rows[0]!["notifyMessageId"]).toBe("sent1");
  });

  it("leaves a quiet note with Dismiss under a member's own post, which the bot cannot edit", async () => {
    const w = world([request()], { own: false });
    await sweepInGuild(w.client, w.database, NOW);
    expect(w.messages.get("post")!.content).not.toContain("⏳");
    expect(w.messages.has("tag")).toBe(false);
    expect(ids(w.messages.get("sent1")!.components)).toEqual(["invite:dismiss:d1"]);
    expect(w.messages.get("sent1")!.payload!["allowedMentions"]).toEqual({ parse: [], repliedUser: false });
  });

  it("closes after 2 days with no answer and hands the messages to the clean-up", async () => {
    const w = world([request({ inGuildAskedAt: NOW })]);
    expect((await sweepInGuild(w.client, w.database, new Date(NOW.getTime() + 2 * DAY - 1))).closed).toBe(0);
    const later = new Date(NOW.getTime() + 2 * DAY);
    expect((await sweepInGuild(w.client, w.database, later)).closed).toBe(1);
    expect(w.rows[0]).toMatchObject({ status: "CLOSED", closeReason: "in_guild", cleanupAt: later });
  });

  it("never asks someone who already joined this guild to leave it", async () => {
    const w = world([request()], { roster: ["Copjr Voldemort"] });
    expect((await sweepInGuild(w.client, w.database, NOW)).asked).toBe(0);
    expect(w.dms).toHaveLength(0);
    expect(w.rows[0]!["status"]).toBe("INVITED");
  });

  it("does nothing with the automatic closing switched off, nor for other answers", async () => {
    const off = world([request()], { expiry: false });
    expect(await sweepInGuild(off.client, off.database, NOW)).toEqual({ asked: 0, closed: 0 });
    const other = world([request({ gameState: "declined" }), request({ id: "req_000002", gameState: null })]);
    expect(await sweepInGuild(other.client, other.database, NOW)).toEqual({ asked: 0, closed: 0 });
  });

  it("goes back to a normal request when an officer invites again and the game no longer refuses", async () => {
    const w = world([request({ inGuildAskedAt: NOW, gameState: null })]);
    await sweepInGuild(w.client, w.database, new Date(NOW.getTime() + 3 * DAY));
    expect(w.rows[0]).toMatchObject({ status: "PENDING", inGuildAskedAt: null });
    expect(w.messages.get("post")!.content).toBe("<@u1> → **Copjr Voldemort**");
  });

  it("is left out of the general \"still want it?\" question", async () => {
    const w = world([request({ expiryBaseAt: null })]);
    expect(await sweepInviteExpiry(w.client, w.database, NOW)).toEqual({ asked: 0, closed: 0 });
  });

  it("answers an older \"Yes, keep me\" with what to do, and does not extend the deadline", async () => {
    const w = world([request({ inGuildAskedAt: NOW })]);
    const click = press(w, "invite:keep:req_000001");
    await handleInviteConfirmButton(click as never, w.database);
    expect(ids((click.update.mock.calls[0] as unknown as [{ components: unknown }])[0].components)).toContain("invite:left:req_000001");
    expect(w.rows[0]!["inGuildAskedAt"]).toBe(NOW);
  });
});

describe("I left my guild / cancel", () => {
  it("puts the request back as new, tags the inviters again, and ignores the game's old answer", async () => {
    const w = world([request({ inGuildAskedAt: new Date(NOW.getTime() - DAY), notifyMessageId: null })]);
    const click = press(w, "invite:left:req_000001");
    await handleInGuildButton(click as never, w.database, NOW);
    expect(w.rows[0]).toMatchObject({ status: "PENDING", gameState: null, inGuildAskedAt: null, requeuedAt: NOW, expiryBaseSent: 1, notifyMessageId: "sent1" });
    expect(w.messages.get("sent1")!.content).toContain("<@&officer>");
    expect(click.editReply).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("back on the list"), components: [] }));
    expect(inviteListForAddon(w.rows as never)[0]).toMatchObject({ at: NOW.toISOString() });
    expect(inviteListForAddon(w.rows as never)[0]).not.toHaveProperty("state");
    await applyInviteReports(w.database, "g1", [{ id: "req_000001", sent: 1, state: "inguild", at: Math.floor(NOW.getTime() / 1000) - 3600 }]);
    expect(w.rows[0]!["gameState"]).toBeNull();
    // Pressing again does not tag again.
    await handleInGuildButton(press(w, "invite:left:req_000001") as never, w.database, NOW);
    expect([...w.messages.keys()].filter((id) => id.startsWith("sent"))).toHaveLength(1);
  });

  it("cancel closes it; someone else's press and a closed request change nothing", async () => {
    const w = world([request({ inGuildAskedAt: NOW })]);
    const stranger = press(w, "invite:stop:req_000001", { user: { id: "u2" }, guildId: "d1" });
    await handleInGuildButton(stranger as never, w.database, NOW);
    expect(stranger.reply).toHaveBeenCalledOnce();
    expect(w.rows[0]!["status"]).toBe("PENDING");
    await handleInGuildButton(press(w, "invite:stop:req_000001") as never, w.database, NOW);
    expect(w.rows[0]).toMatchObject({ status: "CLOSED", closeReason: "member_cancelled" });
    await handleInGuildButton(press(w, "invite:left:req_000001") as never, w.database, NOW);
    expect(w.rows[0]!["status"]).toBe("CLOSED");
  });
});

describe("Dismiss", () => {
  const member = (officer: boolean) => ({ roles: { cache: new Map() }, permissions: { has: () => officer } });
  it.each(["post", "tag"])("an officer closes the request from the %s", async (id) => {
    const w = world([request({ gameState: null })]);
    const click = press(w, "invite:dismiss:d1", { guildId: "d1", message: { id }, user: { id: "boss" }, member: member(true) });
    await handleInviteDismissButton(click as never, w.database, NOW);
    expect(w.rows[0]).toMatchObject({ status: "CLOSED", closeReason: "officer_dismissed", cleanupAt: NOW });
    expect(click.update).toHaveBeenCalledWith({ components: [] });
  });
  it("refuses everyone else, the requester included", async () => {
    const w = world([request()]);
    const click = press(w, "invite:dismiss:d1", { guildId: "d1", message: { id: "post" }, member: { roles: { cache: { some: () => false, values: () => [] } }, permissions: { has: () => false } } });
    await handleInviteDismissButton(click as never, w.database, NOW);
    expect(w.rows[0]!["status"]).toBe("PENDING");
    expect(click.reply).toHaveBeenCalledOnce();
  });
  it("is on the bot's tag under a member's own post, not under the bot's own request", async () => {
    for (const memberPost of [true, false]) {
      const w = world([request({ notifiedAt: null })]);
      await notifyInviters(w.database, { guildId: "g1", discordGuild: await (w.client as unknown as { guilds: { fetch: () => Promise<never> } }).guilds.fetch(), channel: w.channel as never, requestMessageId: "post", requesterId: "u1", displayName: "Copjr Voldemort", memberPost });
      expect(ids(w.messages.get("sent1")!.components)).toEqual(memberPost ? ["invite:dismiss:d1"] : []);
    }
  });
});
