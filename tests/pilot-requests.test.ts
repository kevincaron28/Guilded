import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ButtonInteraction, Client, Guild } from "discord.js";
import { createPilotRequests } from "../src/services/pilot-requests.js";
import { editPilotApprovals, pilotFilePolicy } from "../src/services/pilot-admin.js";

const primary = "111111111111111111", guest = "222222222222222222", owner = "333333333333333333";
const dirs: string[] = [];
afterEach(async () => { await Promise.all(dirs.splice(0).map(path => rm(path, { recursive: true, force: true }))); });
async function fixture(limit = 5) {
  const dir = await mkdtemp(join(tmpdir(), "guilded-pilot-")); dirs.push(dir);
  const envPath = join(dir, ".env.local"), statePath = join(dir, "requests.json");
  await writeFile(envPath, `DISCORD_GUILD_ID=${primary}\nDISCORD_CLIENT_ID=${primary}\nHOSTED_PILOT=true\nHOSTED_GUILD_LIMIT=${limit}\n`);
  const ids = [primary], send = vi.fn(async () => ({ id: "message" })), activate = vi.fn(async () => undefined);
  const guild = { id: guest, name: "Test @everyone", ownerId: guest, memberCount: 12, leave: vi.fn(async () => undefined) };
  const client = { application: { fetch: vi.fn(async () => ({ owner: { id: owner } })) }, users: { fetch: vi.fn(async () => ({ send })) }, guilds: { cache: new Map([[guest, guild]]) } };
  const options = { enabled: true, allows: (id: string) => ids.includes(id), replace: (next: string[]) => { ids.splice(0, ids.length, ...next); }, activate, envPath, statePath };
  const manager = createPilotRequests(client as unknown as Client, options);
  const request = () => manager.request(guild as unknown as Guild);
  const button = (action: "approve" | "block", userId = owner) => {
    const payload = send.mock.calls[0] as unknown as [{ components: { components: { data: { custom_id: string } }[] }[] }];
    const interaction = { customId: payload[0].components[0]!.components[action === "approve" ? 0 : 1]!.data.custom_id, guildId: null,
      user: { id: userId }, message: { id: "message", edit: vi.fn(async () => undefined) },
      reply: vi.fn(async () => undefined), deferReply: vi.fn(async () => undefined), editReply: vi.fn(async () => undefined) };
    return { interaction, handle: () => manager.handle(interaction as unknown as ButtonInteraction) };
  };
  return { manager, client, options, guild, request, button, send, ids, envPath, activate };
}
describe("private hosted pilot decisions", () => {
  it("keeps a new guild disabled and sends only one owner DM, including after restart", async () => {
    const f = await fixture(); await Promise.all([f.request(), f.request()]);
    expect(f.ids).not.toContain(guest); expect(f.send).toHaveBeenCalledTimes(1);
    expect(f.client.users.fetch).toHaveBeenCalledWith(owner);
    expect(f.send).toHaveBeenCalledWith(expect.objectContaining({ allowedMentions: { parse: [] } }));
    await createPilotRequests(f.client as unknown as Client, f.options).request(f.guild as unknown as Guild);
    expect(f.send).toHaveBeenCalledTimes(1); expect(f.guild.leave).not.toHaveBeenCalled();
  });
  it("rejects non-owner clicks without changing approval or leaving", async () => {
    const f = await fixture(); await f.request(); const b = f.button("approve", guest); await b.handle();
    expect(b.interaction.reply).toHaveBeenCalled(); expect(f.ids).not.toContain(guest); expect(f.activate).not.toHaveBeenCalled();
  });
  it("persists approval, updates running admission, and activates exactly once on repeated clicks", async () => {
    const f = await fixture(); await f.request(); const b = f.button("approve"); await Promise.all([b.handle(), b.handle()]);
    expect(f.ids).toContain(guest); expect(pilotFilePolicy(await readFile(f.envPath, "utf8")).allows(guest)).toBe(true);
    expect(f.activate).toHaveBeenCalledTimes(1);
  });
  it("enforces capacity without consuming the pending request", async () => {
    const f = await fixture(1); await f.request(); const b = f.button("approve"); await b.handle();
    expect(b.interaction.editReply).toHaveBeenCalledWith(expect.stringContaining("hosting limit is reached"));
    expect(f.ids).not.toContain(guest); expect(f.activate).not.toHaveBeenCalled();
    await f.button("block").handle(); expect(f.guild.leave).toHaveBeenCalledTimes(1);
  });
  it("blocks persistently and suppresses reinvite notifications", async () => {
    const f = await fixture(); await f.request(); await f.button("block").handle();
    await createPilotRequests(f.client as unknown as Client, f.options).request(f.guild as unknown as Guild);
    expect(f.guild.leave).toHaveBeenCalledTimes(2); expect(f.send).toHaveBeenCalledTimes(1); expect(f.ids).not.toContain(guest);
  });
  it("rejects forged or stale request messages", async () => {
    const f = await fixture(); await f.request(); const b = f.button("approve"); b.interaction.message.id = "forged";
    await b.handle(); expect(f.ids).not.toContain(guest); expect(f.activate).not.toHaveBeenCalled();
  });
  it("welcomes the approved server's owner once, and a failed DM does not undo approval", async () => {
    const f = await fixture(); const welcome = vi.fn(async () => true);
    const manager = createPilotRequests(f.client as unknown as Client, { ...f.options, welcome });
    await manager.request(f.guild as unknown as Guild);
    const payload = f.send.mock.calls[0] as unknown as [{ components: { components: { data: { custom_id: string } }[] }[] }];
    const click = () => ({ customId: payload[0].components[0]!.components[0]!.data.custom_id, guildId: null, user: { id: owner },
      message: { id: "message", edit: vi.fn(async () => undefined) }, reply: vi.fn(async () => undefined),
      deferReply: vi.fn(async () => undefined), editReply: vi.fn(async () => undefined) });
    const first = click(), second = click();
    await Promise.all([manager.handle(first as unknown as ButtonInteraction), manager.handle(second as unknown as ButtonInteraction)]);
    expect(welcome).toHaveBeenCalledTimes(1); expect(welcome).toHaveBeenCalledWith(f.guild);
    expect(first.editReply).toHaveBeenCalledWith(expect.stringContaining("welcome message"));

    const g = await fixture(); const failing = vi.fn(async () => { throw new Error("DMs closed"); });
    const other = createPilotRequests(g.client as unknown as Client, { ...g.options, welcome: failing });
    await other.request(g.guild as unknown as Guild);
    const b = g.button("approve"); await other.handle(b.interaction as unknown as ButtonInteraction);
    expect(g.ids).toContain(guest); expect(g.activate).toHaveBeenCalledTimes(1);
    expect(b.interaction.editReply).toHaveBeenCalledWith(expect.stringContaining("Could not DM the server owner"));
  });
  it("builds a bilingual owner welcome that points at /setup start", async () => {
    const { approvalWelcome, welcomeApprovedOwner } = await import("../src/services/pilot-welcome.js");
    const text = approvalWelcome("My *Guild*").toJSON().description ?? "";
    expect(text).toContain("/setup start"); expect(text).toContain("approved"); expect(text).not.toContain("approuvé"); expect(approvalWelcome("G", "fr").toJSON().description).toContain("approuvé"); expect(text).toContain("My \\*Guild\\*");
    const dm = vi.fn(async () => undefined);
    const client = { users: { fetch: vi.fn(async () => ({ bot: false, send: dm })) } };
    expect(await welcomeApprovedOwner(client as unknown as Client, { ownerId: guest, name: "G" } as unknown as Guild)).toBe(true);
    expect(client.users.fetch).toHaveBeenCalledWith(guest);
    dm.mockRejectedValueOnce(new Error("Cannot send messages to this user"));
    expect(await welcomeApprovedOwner(client as unknown as Client, { ownerId: guest, name: "G" } as unknown as Guild)).toBe(false);
  });
  it("retries a failed DM without granting access", async () => {
    const f = await fixture(); f.send.mockRejectedValueOnce(new Error("DM closed"));
    await expect(f.request()).rejects.toThrow("DM closed"); await f.request();
    expect(f.send).toHaveBeenCalledTimes(2); expect(f.ids).not.toContain(guest);
  });
});

describe("automatic approval of Lite servers", () => {
  const DAY = 86_400_000;
  async function auto(ready = true, days = 3, members = 5) {
    const f = await fixture(); let clock = Date.UTC(2026, 10, 4);
    const isReady = vi.fn(async () => ready);
    const manager = createPilotRequests(f.client as unknown as Client, { ...f.options, liteLimit: 5, now: () => clock,
      autoApprove: { days, members, ready: isReady } });
    await manager.request(f.guild as unknown as Guild);
    return { ...f, manager, isReady, advance: (ms: number) => { clock += ms; } };
  }
  it("approves a set-up, active Lite server after the wait, activates it and tells the owner", async () => {
    const a = await auto();
    expect(a.send.mock.calls[0]).toEqual([expect.objectContaining({ content: expect.stringContaining("Approved automatically on 2026-11-07") })]);
    a.advance(2 * DAY); await a.manager.sweepAutoApprove();
    expect(a.ids).not.toContain(guest);
    a.advance(DAY); await a.manager.sweepAutoApprove();
    expect(a.ids).toContain(guest); expect(pilotFilePolicy(await readFile(a.envPath, "utf8")).allows(guest)).toBe(true);
    expect(a.activate).toHaveBeenCalledTimes(1);
    expect(a.send).toHaveBeenLastCalledWith(expect.objectContaining({ content: expect.stringContaining(`npm run pilot -- revoke ${guest}`) }));
    // The original request's buttons are now stale.
    const b = a.button("block"); await b.handle();
    expect(a.guild.leave).not.toHaveBeenCalled(); expect(a.ids).toContain(guest);
  });
  it("waits while the server is not set up, too small or idle", async () => {
    const notReady = await auto(false); notReady.advance(4 * DAY); await notReady.manager.sweepAutoApprove();
    expect(notReady.ids).not.toContain(guest); expect(notReady.isReady).toHaveBeenCalled();
    const small = await auto(true, 3, 50); small.advance(4 * DAY); await small.manager.sweepAutoApprove();
    expect(small.ids).not.toContain(guest);
    const idle = await auto(); idle.advance(8 * DAY); await idle.manager.sweepAutoApprove();
    expect(idle.ids).not.toContain(guest);
  });
  it("stays manual when days is 0, and a blocked server is never approved", async () => {
    const off = await auto(true, 0); off.advance(30 * DAY); await off.manager.sweepAutoApprove();
    expect(off.ids).not.toContain(guest); expect(off.send).not.toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("automatically on") }));
    const blocked = await auto(); await blocked.button("block").handle(); blocked.advance(4 * DAY);
    await blocked.manager.sweepAutoApprove();
    expect(blocked.ids).not.toContain(guest); expect(blocked.activate).not.toHaveBeenCalled();
  });
});

describe("instant approval (owner, 12 December 2026)", () => {
  it("approves a new server the moment it asks, activates it and tells the owner", async () => {
    const f = await fixture();
    const manager = createPilotRequests(f.client as unknown as Client, { ...f.options, liteLimit: 5,
      autoApprove: { days: 0, members: 5, instant: true, ready: async () => false } });
    await manager.request(f.guild as unknown as Guild);
    expect(f.ids).toContain(guest); expect(pilotFilePolicy(await readFile(f.envPath, "utf8")).allows(guest)).toBe(true);
    expect(f.activate).toHaveBeenCalledTimes(1);
    expect(f.send).toHaveBeenCalledTimes(1);
    expect(f.send).toHaveBeenLastCalledWith(expect.objectContaining({ content: expect.stringContaining(`npm run pilot -- revoke ${guest}`) }));
  });
  it("approves servers already waiting on Lite at the next sweep, with no wait or condition", async () => {
    const f = await fixture();
    const waiting = createPilotRequests(f.client as unknown as Client, { ...f.options, liteLimit: 5 });
    await waiting.request(f.guild as unknown as Guild);
    expect(f.ids).not.toContain(guest);
    const manager = createPilotRequests(f.client as unknown as Client, { ...f.options, liteLimit: 5,
      autoApprove: { days: 0, members: 500, instant: true, ready: async () => false } });
    await manager.sweepAutoApprove();
    expect(f.ids).toContain(guest); expect(f.activate).toHaveBeenCalledTimes(1);
  });
  it("falls back to the usual request when the hosting limit is full", async () => {
    const f = await fixture(1);
    const manager = createPilotRequests(f.client as unknown as Client, { ...f.options, liteLimit: 5,
      autoApprove: { days: 0, members: 5, instant: true, ready: async () => true } });
    await manager.request(f.guild as unknown as Guild);
    expect(f.ids).not.toContain(guest); expect(f.activate).not.toHaveBeenCalled();
    expect(f.send).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("access request") }));
  });
});

describe("a server the owner took away is never approved again by itself", () => {
  const instant = { days: 0, members: 5, instant: true, ready: async () => true };
  async function approved(overrides: Record<string, unknown> = {}) {
    const f = await fixture();
    const boot = () => createPilotRequests(f.client as unknown as Client, { ...f.options, approved: () => f.ids, liteLimit: 5, autoApprove: instant, ...overrides });
    const manager = boot();
    await manager.request(f.guild as unknown as Guild);
    expect(f.ids).toContain(guest);
    const settled = () => { expect(f.ids).not.toContain(guest); expect(f.activate).toHaveBeenCalledTimes(1); };
    // What a restart, the hourly check and a new invite do.
    const everyWayBack = async () => {
      const next = boot();
      await next.restore(); await next.request(f.guild as unknown as Guild); await next.sweepAutoApprove(); settled();
      await next.forget(guest); await next.request(f.guild as unknown as Guild); await next.sweepAutoApprove(); settled();
      return next;
    };
    const lastMessage = () => (f.send.mock.calls.at(-1) as unknown as [{ content: string; components: { components: { data: { custom_id: string; label: string } }[] }[] }])[0];
    const press = (on: ReturnType<typeof boot>, customId: string, userId = owner) => {
      const interaction = { customId, guildId: null, user: { id: userId }, message: { id: "message", edit: vi.fn(async () => undefined) },
        reply: vi.fn(async () => undefined), deferReply: vi.fn(async () => undefined), editReply: vi.fn(async () => undefined) };
      return on.handle(interaction as unknown as ButtonInteraction).then(() => interaction);
    };
    return { f, manager, boot, everyWayBack, lastMessage, press };
  }

  it("after the owner console moved it back to Lite", async () => {
    const t = await approved();
    expect(await t.manager.setTier(guest, "lite")).toContain("Guilded Lite");
    await t.manager.sweepAutoApprove();
    await t.everyWayBack();
    expect(t.lastMessage().content).toContain("never approved by itself");
  });
  it("after the revoke command and a restart", async () => {
    const t = await approved();
    t.f.ids.splice(0, t.f.ids.length, primary);
    await writeFile(t.f.envPath, editPilotApprovals(await readFile(t.f.envPath, "utf8"), "revoke", guest));
    await t.everyWayBack();
  });
  it("after the revoke command on a server approved from the command line only", async () => {
    const f = await fixture(); f.ids.push(guest);
    const boot = () => createPilotRequests(f.client as unknown as Client, { ...f.options, approved: () => f.ids, liteLimit: 5, autoApprove: instant });
    await boot().restore();
    f.ids.splice(0, f.ids.length, primary);
    const next = boot(); await next.restore(); await next.request(f.guild as unknown as Guild); await next.sweepAutoApprove();
    expect(f.ids).not.toContain(guest); expect(f.activate).not.toHaveBeenCalled();
  });
  it("after the owner console made the bot leave it", async () => {
    const t = await approved();
    await t.manager.remove(guest, "Test");
    expect(pilotFilePolicy(await readFile(t.f.envPath, "utf8")).allows(guest)).toBe(false);
    await t.everyWayBack();
  });
  it("after it idled on Lite and the bot left", async () => {
    let at = Date.parse("2027-01-01T00:00:00Z");
    const t = await approved({ now: () => at });
    await t.manager.setTier(guest, "lite");
    at += 31 * 86_400_000; await t.manager.sweepIdle(); at += 8 * 86_400_000; await t.manager.sweepIdle();
    expect(t.f.guild.leave).toHaveBeenCalledTimes(1);
    await t.everyWayBack();
  });
  it("also with approval after some days", async () => {
    let at = Date.parse("2027-01-01T00:00:00Z");
    const t = await approved({ now: () => at });
    await t.manager.setTier(guest, "lite");
    const daily = t.boot();
    const slow = createPilotRequests(t.f.client as unknown as Client, { ...t.f.options, liteLimit: 5, now: () => at, autoApprove: { days: 1, members: 5, ready: async () => true } });
    at += 2 * 86_400_000; await slow.touch(guest); await slow.sweepAutoApprove(); await daily.sweepAutoApprove();
    expect(t.f.ids).not.toContain(guest);
  });
  it("until the owner approves it again, from the message or the console", async () => {
    const t = await approved();
    await t.manager.remove(guest, "Test");
    const next = await t.everyWayBack();
    await t.press(next, t.lastMessage().components[0]!.components[0]!.data.custom_id);
    expect(t.f.ids).toContain(guest);
    await next.setTier(guest, "lite"); expect(await next.setTier(guest, "approved")).toContain("Approved");
    await next.sweepAutoApprove(); expect(t.f.ids).toContain(guest);
  });
  it("the automatic approval message has a Block button that takes access away for good", async () => {
    const t = await approved();
    const buttons = t.lastMessage().components[0]!.components;
    expect(buttons.map((button) => button.data.label)).toEqual(["Bloquer / Block"]);
    const id = buttons[0]!.data.custom_id;
    await t.press(t.manager, id, guest); expect(t.f.ids).toContain(guest);
    // Still there after a restart, and an Approve press made up for it does nothing.
    const next = t.boot(); await next.restore();
    await t.press(next, id);
    expect(t.f.guild.leave).toHaveBeenCalledTimes(1);
    expect(pilotFilePolicy(await readFile(t.f.envPath, "utf8")).allows(guest)).toBe(false);
    await t.press(next, id.replace(":block:", ":approve:"));
    await t.everyWayBack();
    expect(t.f.guild.leave).toHaveBeenCalledTimes(3);
  });
  it("a new server and one that left by itself are still approved at once", async () => {
    const f = await fixture(1), auto = { ...f.options, liteLimit: 5, autoApprove: instant };
    const full = createPilotRequests(f.client as unknown as Client, auto);
    await full.request(f.guild as unknown as Guild); await full.forget(guest);
    await writeFile(f.envPath, (await readFile(f.envPath, "utf8")).replace("HOSTED_GUILD_LIMIT=1", "HOSTED_GUILD_LIMIT=5"));
    await full.request(f.guild as unknown as Guild);
    expect(f.ids).toContain(guest);
  });
});
