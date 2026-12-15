import { describe, expect, it, vi } from "vitest";

vi.mock("../src/hosted-pilot.js", () => ({ hostedPilot: { allows: () => true } }));

import { answerCharacterDm } from "../src/services/dm-character-link.js";
import { submitInviteRequest } from "../src/services/invite-request.js";
import { parseInviteName } from "../src/services/invite-queue.js";
import { memberPlaysWow, playsWow } from "../src/services/wow-role.js";

// Owner, 15 December 2026: "make sure the character link is only for people that select world of warcraft game".
const wow = { id: "wow", name: "World of Warcraft" };
const poe = { id: "poe", name: "Path of Exile 2" };
const parsed = parseInviteName("Lebowski Holyroller")!;

describe("character linking is for World of Warcraft players", () => {
  it("needs the server's WoW role, or no WoW role on the server at all", () => {
    expect(playsWow([wow, poe], new Set(["wow"]), null)).toBe(true);
    expect(playsWow([wow, poe], new Set(["poe"]), null)).toBe(false);
    expect(playsWow([wow, poe], null, null)).toBe(false);
    expect(playsWow([poe], new Set(), null)).toBe(true);
    expect(playsWow([wow, { id: "custom", name: "Raiders" }], new Set(["custom"]), "custom")).toBe(true);
  });

  it("checks the member's roles on a server from a DM", async () => {
    const client = (roleIds: string[]) => ({ guilds: { fetch: vi.fn(async () => ({ roles: { cache: new Map([["wow", wow]]) }, members: { fetch: vi.fn(async () => ({ roles: { cache: new Set(roleIds) } })) } })) } });
    const database = { guildSettings: { findFirst: vi.fn(async () => ({ inviteWowRoleId: null })) } };
    expect(await memberPlaysWow(client(["wow"]) as never, database as never, "d1", "u1")).toBe(true);
    expect(await memberPlaysWow(client([]) as never, database as never, "d1", "u1")).toBe(false);
  });

  it("answers a DM from a non-WoW member with the WoW-only line, links nothing and posts no request", async () => {
    const database = {
      member: { findMany: vi.fn(async () => [{ id: "m1", guildId: "g1", guild: { discordId: "d1", name: "Server", settings: { language: "fr" } } }]) },
      character: { findMany: vi.fn(async () => []), findFirst: vi.fn(async () => null) },
      unclaimedCharacter: { findMany: vi.fn(async () => [{ id: "un1", name: "Lebowski Holyroller", guildId: "g1" }]) }
    };
    const requestInvite = vi.fn(async () => "posted");
    const answer = await answerCharacterDm(database as never, "u1", parsed, { canLink: async () => false, requestInvite });
    expect(answer?.content).toContain("joueurs de World of Warcraft");
    expect(requestInvite).not.toHaveBeenCalled();
    expect(database.unclaimedCharacter.findMany).not.toHaveBeenCalled();
  });

  it("refuses an invite request from a member without the WoW role", async () => {
    const send = vi.fn();
    const client = {
      guilds: { fetch: vi.fn(async () => ({ roles: { cache: new Map([["wow", wow]]) }, members: { fetch: vi.fn(async () => ({ id: "u1", roles: { cache: new Set(["poe"]) } })) } })) },
      channels: { fetch: vi.fn(async () => ({ id: "chan", isTextBased: () => true, send })) }
    };
    const database = { guildSettings: { findFirst: vi.fn(async () => ({ guildId: "g1", inviteChannelId: "chan", language: "en", inviteWowRoleId: null })) }, inviteRequest: { findFirst: vi.fn(async () => null) } };
    const outcome = await submitInviteRequest(client as never, database as never, { discordGuildId: "d1", discordUserId: "u1", parsed });
    expect(outcome.status).toBe("notWow");
    expect(send).not.toHaveBeenCalled();
  });
});
