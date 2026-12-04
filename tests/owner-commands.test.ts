import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { OWNER_COMMAND_NAMES, withOwnerCommands } from "../src/services/owner-commands.js";

// Owner, 4 December 2026: every owner command lives in the owner's own server (K Caron Projects), none in
// the guild's community (Québec Gold), and /guilded-raidkills approve must work from there on raid night.
const QUEBEC_GOLD = "1111111111111111111";
const OWNER_SERVER = "1560962282178093169";

const raidBossKnown = { upsert: vi.fn(async () => ({})), deleteMany: vi.fn(async () => ({ count: 1 })), findMany: vi.fn(async () => []) };
vi.mock("../src/database.js", () => ({ prisma: { raidBossKnown, guild: { findMany: vi.fn(async () => []) } } }));

let builders: { toJSON(): { name: string } }[] = [];
let executeOwnerRaidKills: typeof import("../src/commands/raid-kills-admin.js").executeOwnerRaidKills;
beforeAll(async () => {
  const [season, previews, probes, kills, boards, console] = await Promise.all([
    import("../src/commands/owner-season.js"), import("../src/commands/owner-previews.js"), import("../src/commands/owner-probes.js"),
    import("../src/commands/raid-kills-admin.js"), import("../src/commands/public-boards-admin.js"), import("../src/commands/owner-console.js")]);
  builders = [season.ownerSeasonCommand, previews.ownerPreviewsCommand, probes.ownerProbesCommand, kills.ownerRaidKillsCommand, boards.ownerBoardsCommand, console.ownerConsoleCommand];
  executeOwnerRaidKills = kills.executeOwnerRaidKills;
}, 120_000);

describe("owner commands live in the owner's server only", () => {
  const owner = () => builders.map((builder) => builder.toJSON());
  const guildBody = [{ name: "setup" }, { name: "help" }];

  it("names every owner command", () => {
    expect(owner().map((command) => command.name).sort()).toEqual([...OWNER_COMMAND_NAMES].sort());
  });

  it("registers none of them in Québec Gold, and keeps its member and officer commands", () => {
    const body = withOwnerCommands(QUEBEC_GOLD, guildBody, OWNER_SERVER, owner()) as { name: string }[];
    expect(body.map((command) => command.name)).toEqual(["setup", "help"]);
  });

  it("registers all of them in the owner's server, after its own commands", () => {
    const body = withOwnerCommands(OWNER_SERVER, guildBody, OWNER_SERVER, owner()) as { name: string }[];
    expect(body.map((command) => command.name)).toEqual(["setup", "help", ...owner().map((command) => command.name)]);
  });

  it("still registers them in the owner's server when its tier has no commands", () => {
    expect((withOwnerCommands(OWNER_SERVER, null, OWNER_SERVER, owner()) as unknown[]).length).toBe(OWNER_COMMAND_NAMES.length);
    expect(withOwnerCommands(QUEBEC_GOLD, null, OWNER_SERVER, owner())).toBeNull();
  });

  it("stays hidden from non-administrators", () => {
    for (const command of builders) expect((command.toJSON() as { default_member_permissions?: string }).default_member_permissions).toBe("8");
  });

  it("main.ts registers them through the owner-server rule, never through DISCORD_GUILD_ID", () => {
    const main = readFileSync("src/main.ts", "utf8");
    expect(main).toContain("withOwnerCommands(guildId, body, config.OWNER_CONSOLE_GUILD_ID");
    expect(main).not.toMatch(/guildId === config\.DISCORD_GUILD_ID \? \[ownerSeasonCommand/);
  });

  it("/guilded-previews takes channel ids, since the owner's server can't pick another server's channels", () => {
    const previews = builders[1]!.toJSON() as unknown as { options: { name: string; options?: { name: string; type: number; required?: boolean }[] }[] };
    for (const sub of previews.options) {
      const names = (sub.options ?? []).map((option) => option.name);
      expect(names).not.toContain("channel");
      if (sub.name === "test" || sub.name === "enable") expect(names).toContain("channel_id");
      else expect(sub.options?.find((option) => option.name === "server_id")?.required).toBe(true);
    }
  });
});

describe("/guilded-raidkills approve from the owner's server", () => {
  const interaction = (userId: string, values: Record<string, unknown>) => {
    const reply = vi.fn(async () => undefined);
    return { reply, value: {
      guildId: OWNER_SERVER, user: { id: userId }, reply,
      client: { application: { fetch: async () => ({ owner: { id: "owner-1" } }) } },
      options: {
        getSubcommand: () => "approve",
        getInteger: (name: string) => values[name] as number,
        getString: (name: string) => (values[name] as string | undefined) ?? null,
        getBoolean: (name: string) => (values[name] as boolean | undefined) ?? null
      }
    } };
  };

  it("approves a boss for the public board, whatever server the command runs in", async () => {
    const call = interaction("owner-1", { instance: 409, boss: 663, "raid-name": "Molten Core", "boss-name": "Lucifron" });
    await executeOwnerRaidKills(call.value as never);
    expect(raidBossKnown.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { instanceId_encounterId: { instanceId: 409, encounterId: 663 } },
      create: expect.objectContaining({ instanceName: "Molten Core", bossName: "Lucifron", approvedBy: "owner-1" })
    }));
    expect(call.reply).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("Approved: [409:663] Lucifron · Molten Core") }));
  });

  it("refuses anyone but the bot owner, even an admin of the owner's server", async () => {
    raidBossKnown.upsert.mockClear();
    const call = interaction("admin-2", { instance: 409, boss: 663, "raid-name": "Molten Core", "boss-name": "Lucifron" });
    await executeOwnerRaidKills(call.value as never);
    expect(raidBossKnown.upsert).not.toHaveBeenCalled();
    expect(call.reply).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("Only the Guilded bot's owner") }));
  });
});
