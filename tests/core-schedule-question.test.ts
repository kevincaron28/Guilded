import { beforeEach, describe, expect, it, vi } from "vitest";

// A core typed with "mercredi 7:00" is asked morning or evening in the commands too, as in its Raid dates form (CORE-TIME).
const mocks = vi.hoisted(() => ({ create: vi.fn(), language: "en" }));
vi.mock("../src/database.js", () => ({ prisma: {} }));
vi.mock("../src/commands/context.js", () => ({
  requireGuildContext: async () => ({ guildId: "g", memberId: "m" }), memberLang: async () => mocks.language,
  guildService: { getSettings: async () => ({ timezone: "America/Toronto", language: mocks.language }) }
}));
vi.mock("../src/services/raid-core.js", async (original) => ({ ...await original<object>(), createRaidCoreService: () => ({ create: mocks.create }) }));

const { executeCore } = await import("../src/commands/core.js");

function command(schedule: string, pressed: "morning" | "evening" | null) {
  return {
    id: "cmd", user: { id: "leader" }, guild: {}, client: {}, member: { permissions: { has: () => true }, roles: { cache: { some: () => true } } },
    options: { getSubcommand: () => "create", getString: (name: string) => (name === "schedule" ? schedule : name === "name" ? "Night core" : null) },
    deferReply: vi.fn(), editReply: vi.fn(),
    fetchReply: vi.fn(async () => ({ awaitMessageComponent: async () => { if (!pressed) throw new Error("expired"); return { customId: `${pressed}:cmd`, deferUpdate: vi.fn() }; } }))
  };
}
const saved = () => mocks.create.mock.calls[0]?.[3];

beforeEach(() => { mocks.create.mockReset().mockRejectedValue(new Error("stop here")); mocks.language = "en"; });

describe("/core create asks morning or evening", () => {
  it("saves the evening when that is pressed", async () => {
    const i = command("wednesday 7:00 to 10:00", "evening");
    await expect(executeCore(i as never)).rejects.toThrow("stop here");
    expect(i.editReply.mock.calls[0]![0].content).toBe("Morning or evening?");
    expect(i.editReply.mock.calls[0]![0].components[0].toJSON().components.map((button: { label: string }) => button.label))
      .toEqual(["\u{1F319} Wednesday 19:00 to 22:00", "\u2600\uFE0F Wednesday 07:00 to 10:00"]);
    expect(saved()).toBe("mercredi 19h00 à 22h00");
  });

  it("keeps what was typed when the morning is meant", async () => {
    await expect(executeCore(command("wednesday 7:00", "morning") as never)).rejects.toThrow("stop here");
    expect(saved()).toBe("wednesday 7:00");
  });

  it("creates nothing when nobody answers, and says so in the server's language", async () => {
    mocks.language = "fr";
    const i = command("mercredi 7:00", null);
    await executeCore(i as never);
    expect(mocks.create).not.toHaveBeenCalled();
    expect(i.editReply.mock.calls[0]![0].content).toMatch(/^Le matin ou le soir/);
    expect(i.editReply.mock.calls[1]![0]).toEqual({ content: expect.stringContaining("Aucun core créé"), components: [] });
  });

  it("asks nothing for a clear time", async () => {
    const i = command("wednesday 7pm; thursday 20h", null);
    await expect(executeCore(i as never)).rejects.toThrow("stop here");
    expect(i.editReply).not.toHaveBeenCalled();
    expect(saved()).toBe("wednesday 7pm; thursday 20h");
  });
});
