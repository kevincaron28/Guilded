/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChannelType } from "discord.js";
const state = vi.hoisted(() => ({ groups: [] as any[] }));
vi.mock("../src/database.js", () => {
  const generic = (op: string) => async () => op === "findMany" ? [] : op === "count" ? 0 : op === "updateMany" ? { count: 0 } : null;
  const dungeonGroup = {
    findMany: async () => state.groups.filter(g => g.status !== "CLOSED" || g.signupMessageId || g.voiceChannelId).map(g => ({ ...g })),
    findUnique: async ({ where }: any) => { const g = state.groups.find(x => x.id === where.id); return g ? { ...g } : null; },
    findUniqueOrThrow: async ({ where }: any) => ({ ...state.groups.find(x => x.id === where.id) }),
    update: async ({ where, data }: any) => Object.assign(state.groups.find(x => x.id === where.id), data)
  };
  const prisma: any = new Proxy({}, { get: (_t, name: string) => name === "dungeonGroup" ? dungeonGroup
    : name === "guild" ? { findUnique: async () => ({ id: "g", discordId: "d", scopeKey: "default" }), findFirst: async () => ({ id: "g", scopeKey: "default" }), findMany: async () => [] }
    : name === "guildSettings" ? { findUnique: async () => ({ language: "en" }) }
    : name === "$transaction" ? async (fn: any) => fn(prisma) : name.startsWith("$") ? async () => 1 : name === "then" ? undefined
    : new Proxy({}, { get: (_x, op: string) => generic(op) }) });
  return { prisma };
});
import { cleanupDungeonGroups } from "../src/commands/dungeon-group.js";

const HOUR = 3_600_000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR);
const refusal = (code: number) => Object.assign(new Error(`Discord ${code}`), { code });
const group = (over: any = {}) => ({ id: "x", guildId: "g", title: "SM", kind: "PVP", status: "STARTED", leaderId: "l", maxSize: 5, minLevel: null, maxLevel: null, signupChannelId: "c", signupMessageId: "m",
  voiceChannelId: null, voiceEmptySince: null, createdAt: ago(120), startedAt: ago(120), closedAt: null, ...over });
const clientWith = (fetch: (id: string) => Promise<unknown>) => ({ guilds: { cache: new Map([["d", { channels: { fetch } }]]) } }) as never;
const emptyVoice = (remove: () => Promise<void>) => ({ type: ChannelType.GuildVoice, members: { size: 0 }, delete: remove });
beforeEach(() => { state.groups.length = 0; vi.spyOn(console, "warn").mockImplementation(() => undefined); });

describe("group finder cleanup", () => {
  it("closes a started group whose voice channel could not be made, a day after it started", async () => {
    state.groups.push(group({ id: "old" }), group({ id: "tonight", startedAt: ago(3) }));
    await cleanupDungeonGroups(clientWith(async () => null));
    expect(state.groups.map(g => g.status)).toEqual(["CLOSED", "STARTED"]);
  });

  it("closes the group and tries a voice channel Discord did not delete again", async () => {
    state.groups.push(group({ voiceChannelId: "v", voiceEmptySince: ago(1) }));
    let down = true, exists = true;
    const voice = emptyVoice(async () => { if (down) throw new Error("HTTP 503"); exists = false; });
    const client = clientWith(async id => id === "v" ? voice : null);
    await cleanupDungeonGroups(client);
    expect(state.groups[0]).toMatchObject({ status: "CLOSED", voiceChannelId: "v" });
    down = false;
    await cleanupDungeonGroups(client);
    expect(exists).toBe(false);
    expect(state.groups[0]).toMatchObject({ status: "CLOSED", voiceChannelId: null });
  });

  it("does not keep asking for a voice channel the bot may not delete, nor for longer than a day", async () => {
    const refused = vi.fn(async () => { throw refusal(50013); });
    state.groups.push(group({ voiceChannelId: "v", voiceEmptySince: ago(1) }));
    for (let i = 0; i < 5; i++) await cleanupDungeonGroups(clientWith(async id => id === "v" ? emptyVoice(refused) : null));
    expect(refused).toHaveBeenCalledTimes(1);
    state.groups[0] = group({ status: "CLOSED", closedAt: ago(25), signupMessageId: null, voiceChannelId: "v" });
    const down = vi.fn(async () => { throw new Error("HTTP 503"); });
    for (let i = 0; i < 5; i++) await cleanupDungeonGroups(clientWith(async id => id === "v" ? emptyVoice(down) : null));
    expect(down).toHaveBeenCalledTimes(1);
  });

  it("keeps a running group when its voice channel could not be read for now, and closes it when the channel is gone", async () => {
    state.groups.push(group({ voiceChannelId: "v", startedAt: ago(1) }));
    await cleanupDungeonGroups(clientWith(async () => { throw new Error("HTTP 503"); }));
    expect(state.groups[0].status).toBe("STARTED");
    await cleanupDungeonGroups(clientWith(async () => { throw refusal(10003); }));
    expect(state.groups[0]).toMatchObject({ status: "CLOSED", voiceChannelId: null });
  });

  it("drops a closed group whose channel was deleted from the two-minute pass", async () => {
    state.groups.push(group({ status: "CLOSED", closedAt: ago(96) }));
    const fetch = vi.fn(async () => { throw refusal(10003); });
    for (let i = 0; i < 10; i++) await cleanupDungeonGroups(clientWith(fetch));
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
