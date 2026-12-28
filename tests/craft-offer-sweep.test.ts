/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChannelType } from "discord.js";
const state = vi.hoisted(() => ({ offers: [] as any[] }));
vi.mock("../src/database.js", () => {
  const generic = (op: string) => async () => op === "findMany" ? [] : op === "count" ? 0 : op === "updateMany" ? { count: 0 } : null;
  const craftOffer = {
    findMany: async ({ where }: any) => state.offers.filter(o => o.status === where.status && where.expiresAt.lte && o.expiresAt <= where.expiresAt.lte).map(o => ({ ...o })),
    updateMany: async ({ where, data }: any) => { for (const o of state.offers) if (where.id.in.includes(o.id) && o.status === where.status) Object.assign(o, data); return { count: 1 }; },
    findUniqueOrThrow: async ({ where }: any) => ({ ...state.offers.find(o => o.id === where.id) })
  };
  const prisma: any = new Proxy({}, { get: (_t, name: string) => name === "craftOffer" ? craftOffer
    : name === "guildSettings" ? { findUnique: async () => ({ language: "en", craftChannelId: "forum" }) }
    : name === "$transaction" ? async (fn: any) => fn(prisma) : name.startsWith("$") ? async () => 1 : name === "then" ? undefined
    : new Proxy({}, { get: (_x, op: string) => generic(op) }) });
  return { prisma };
});
import { sweepCraftOffers } from "../src/commands/craft-offers.js";

const offer = (expiresAt: Date) => ({ id: "o", guildId: "g", status: "ACTIVE", expiresAt, item: "Belt", profession: null, threadId: "t", crafter: { displayName: "K", discordUserId: "1" }, price: null, materialsProvided: false, note: null, verified: true, character: null, createdAt: new Date(), guild: { discordId: "d" } });
function setup() {
  const now = { down: true };
  const send = vi.fn(async () => ({}));
  const edit = vi.fn<(message: { components: unknown[] }) => Promise<object>>(async () => { if (now.down) throw new Error("HTTP 503"); return {}; });
  const thread = { archived: false, locked: false, fetchStarterMessage: async () => ({ edit }), setName: async () => undefined, setAppliedTags: async () => undefined, send, setLocked: async () => undefined, setArchived: async () => undefined };
  const fetchThread = vi.fn(async () => thread as unknown);
  const forum = { id: "forum", type: ChannelType.GuildForum, availableTags: [], threads: { fetch: fetchThread } };
  const client = { guilds: { cache: new Map([["d", { id: "d", channels: { fetch: async () => forum, cache: new Map([["forum", forum]]) } }]]) } } as never;
  return { now, send, edit, fetchThread, client };
}
beforeEach(() => { state.offers.length = 0; vi.spyOn(console, "error").mockImplementation(() => undefined); });

describe("expired crafter offers", () => {
  it("closes an offer's post on a later pass when Discord could not edit it, with one closing line", async () => {
    state.offers.push(offer(new Date(Date.now() - 1_000)));
    const s = setup();
    await sweepCraftOffers(s.client);
    expect(s.edit).toHaveBeenCalledTimes(1);
    s.now.down = false;
    for (let i = 0; i < 4; i++) await sweepCraftOffers(s.client);
    expect(s.edit).toHaveBeenCalledTimes(2);
    expect(s.edit.mock.calls[1]![0].components).toEqual([]);
    expect(s.send).toHaveBeenCalledTimes(1);
    expect(state.offers[0].status).toBe("EXPIRED");
  });

  it("stops trying a day after the offer ended, and at once when its post was deleted", async () => {
    state.offers.push(offer(new Date(Date.now() - 25 * 3_600_000)));
    const late = setup();
    for (let i = 0; i < 3; i++) await sweepCraftOffers(late.client);
    expect(late.edit).toHaveBeenCalledTimes(1);
    state.offers[0] = offer(new Date(Date.now() - 1_000));
    const gone = setup();
    gone.fetchThread.mockRejectedValue(Object.assign(new Error("Unknown Channel"), { code: 10003 }));
    for (let i = 0; i < 3; i++) await sweepCraftOffers(gone.client);
    expect(gone.fetchThread).toHaveBeenCalledTimes(1);
    expect(state.offers[0].status).toBe("EXPIRED");
  });
});
