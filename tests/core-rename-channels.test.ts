import { describe, expect, it, vi } from "vitest";

vi.mock("../src/database.js", () => ({ prisma: {} }));
const { renameCoreDiscord } = await import("../src/services/core-channels.js");

// 10 Dec 2026: renaming "Soiffards" to "Pull Before Ready" left soiffards-candidatures behind.
describe("renameCoreDiscord", () => {
  it("renames every channel of the core, the applications channel too", async () => {
    const names = new Map<string, string>();
    const channel = (id: string) => ({ setName: async (name: string) => { names.set(id, name); } });
    const guild = { channels: { fetch: async (id: string) => channel(id) }, roles: { fetch: async () => null } };
    await renameCoreDiscord(guild as never, {
      id: "c", name: "Pull Before Ready", roleId: null, categoryId: "cat", rosterChannelId: "ros", signupChannelId: "sig", lootChannelId: "loot",
      raidLogChannelId: "log", chatChannelId: "chat", voiceChannelId: "voice", attendanceChannelId: "att", officerChannelId: "off", applicationChannelId: "app"
    }, "fr", "Soiffards");
    expect(names.get("app")).toBe("pull-before-ready-candidatures");
    expect(names.get("ros")).toBe("pull-before-ready-roster");
  });
});
