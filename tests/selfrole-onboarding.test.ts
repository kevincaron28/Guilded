/* eslint-disable @typescript-eslint/no-explicit-any -- small fakes of Discord */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PermissionFlagsBits } from "discord.js";

vi.mock("../src/commands/context.js", () => ({ guildService: { ensureGuild: vi.fn().mockResolvedValue({ id: "record" }), getSettings: vi.fn().mockResolvedValue({ language: "en" }) } }));
const { SELF_MENU_PREFIX, handleSelfMenu, panelComponents } = await import("../src/commands/selfrole-menu.js");

const role = (id: string, name: string, position = 1, bits: bigint = PermissionFlagsBits.SendMessages) => ({ id, name, managed: false, position, permissions: { bitfield: bits } });

const panelMessage = () => ({
  id: "m1",
  components: panelComponents(new Map([["mage", "r-mage"], ["priest", "r-priest"], ["tank", "r-tank"], ["warrior", "r-war"]]), "en", true)
});

function setup(over: { features?: string[]; officer?: boolean; manageGuild?: boolean; fail?: boolean } = {}) {
  const roles = new Map([role("r-mage", "Mage"), role("r-priest", "Priest"), role("r-tank", "Tank"), role("r-war", "Warrior", 1, PermissionFlagsBits.BanMembers)].map((entry) => [entry.id, entry]));
  const editOnboarding = vi.fn(async () => undefined);
  const panel = panelMessage();
  const guild = {
    id: "guild", features: over.features ?? ["COMMUNITY"],
    roles: { fetch: vi.fn(async () => roles) }, members: { fetchMe: vi.fn(async () => ({ roles: { highest: { position: 10 } } })) },
    fetchOnboarding: vi.fn(async () => { if (over.fail) throw new Error("no"); return { prompts: new Map() }; }), editOnboarding
  };
  const button = (customId: string) => ({
    isButton: () => true, isStringSelectMenu: () => false, isRoleSelectMenu: () => false, customId, guild, message: panel,
    member: { permissions: { has: () => over.officer !== false }, roles: { cache: { some: () => over.officer !== false } } },
    memberPermissions: { has: () => over.manageGuild !== false },
    channel: { messages: { fetch: vi.fn(async () => panel) } },
    reply: vi.fn(async () => undefined), deferUpdate: vi.fn(async () => undefined), editReply: vi.fn(async () => undefined)
  }) as any;
  return { guild, editOnboarding, button };
}

describe("class panel: Discord onboarding", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows the onboarding button only on servers with the Community feature", () => {
    const labels = (onboarding: boolean) => panelComponents(new Map([["mage", "r"]]), "en", onboarding).at(-1)!.toJSON().components.map((c: any) => c.custom_id);
    expect(labels(true)).toEqual([`${SELF_MENU_PREFIX}edit`, `${SELF_MENU_PREFIX}onboard`]);
    expect(labels(false)).toEqual([`${SELF_MENU_PREFIX}edit`]);
  });

  it("asks an officer with Manage Server first, and tells anyone else no", async () => {
    const { button, editOnboarding } = setup();
    const click = button(`${SELF_MENU_PREFIX}onboard`);
    await handleSelfMenu(click, "en");
    expect(click.reply.mock.calls[0][0].content).toContain("Only these two questions change");
    expect(editOnboarding).not.toHaveBeenCalled();
    for (const over of [{ officer: false }, { manageGuild: false }]) {
      const denied = setup(over).button(`${SELF_MENU_PREFIX}onboard`);
      await handleSelfMenu(denied, "en");
      expect(denied.reply.mock.calls[0][0].content).toContain("Only officers");
    }
    const none = setup({ features: [] }).button(`${SELF_MENU_PREFIX}onboard`);
    await handleSelfMenu(none, "en");
    expect(none.reply.mock.calls[0][0].content).toContain("Community");
  });

  it("adds the class and raid questions with the panel's safe roles only, and touches nothing else", async () => {
    const { button, editOnboarding } = setup();
    const click = button(`${SELF_MENU_PREFIX}onboard-add:m1`);
    await handleSelfMenu(click, "en");
    const sent = (editOnboarding.mock.calls[0] as unknown as [{ prompts: any[] }])[0];
    expect(sent).not.toHaveProperty("enabled");
    expect(sent).not.toHaveProperty("defaultChannels");
    expect(sent.prompts.map((prompt) => [prompt.title, prompt.singleSelect])).toEqual([["Your class", true], ["Your raid role(s)", false]]);
    // The warrior role is unsafe (ban permission) so it is not offered.
    expect(sent.prompts[0].options.map((option: any) => option.roles[0])).toEqual(["r-priest", "r-mage"]);
    expect(sent.prompts[1].options.map((option: any) => option.roles[0])).toEqual(["r-tank"]);
    expect(click.editReply.mock.calls[0][0].content).toContain("Done");
  });

  it("removes only Guilded's questions, and says so when Discord refuses", async () => {
    const { button, editOnboarding } = setup();
    const click = button(`${SELF_MENU_PREFIX}onboard-remove`);
    await handleSelfMenu(click, "en");
    expect((editOnboarding.mock.calls[0] as unknown as [{ prompts: unknown[] }])[0].prompts).toEqual([]);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const refused = setup({ fail: true }).button(`${SELF_MENU_PREFIX}onboard-remove`);
    await handleSelfMenu(refused, "en");
    expect(refused.editReply.mock.calls[0][0].content).toContain("refused");
  });
});
