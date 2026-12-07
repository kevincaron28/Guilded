import { beforeEach, describe, expect, it, vi } from "vitest";
import { PermissionFlagsBits } from "discord.js";

vi.mock("../src/commands/context.js", () => ({ guildService: {
  ensureGuild: vi.fn().mockResolvedValue({ id: "record" }),
  getSettings: vi.fn().mockResolvedValue({ language: "fr" })
} }));
const { CLASS_SLOTS, RAID_SLOTS, SELF_MENU_PREFIX, handleSelfMenu, panelComponents, panelRoles, postClassRolePanel } = await import("../src/commands/selfrole-menu.js");
const { executeSelfRoles } = await import("../src/commands/selfroles.js");

type FakeRole = { id: string; name: string; managed: boolean; position: number; permissions: { bitfield: bigint } };
const safe = (id: string, name: string, position = 1): FakeRole => ({ id, name, managed: false, position, permissions: { bitfield: PermissionFlagsBits.SendMessages } });
class Roles extends Map<string, FakeRole> { find(test: (role: FakeRole) => boolean) { return [...this.values()].find(test); } }

function fakeGuild(roles: FakeRole[], memberRoles: string[] = []) {
  const all = new Roles(roles.map(role => [role.id, role]));
  let next = 100;
  const member = { roles: { cache: new Set(memberRoles), add: vi.fn(), remove: vi.fn() } };
  const guild = {
    id: "guild", name: "Québec Gold",
    roles: {
      fetch: vi.fn(async (id?: string) => id ? all.get(id) ?? null : all),
      create: vi.fn(async ({ name }: { name: string }) => { const role = safe(`new${next++}`, name); all.set(role.id, role); return role; })
    },
    members: { fetch: vi.fn().mockResolvedValue(member), fetchMe: vi.fn().mockResolvedValue({ roles: { highest: { position: 10 } } }) }
  };
  return { guild, member, all };
}
const officer = { permissions: { has: () => true } };

describe("class and raid role menus (audit 3 Dec, item 7)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("keeps a server's older French Soigneur role instead of creating Heal", async () => {
    const { guild } = fakeGuild([safe("heal", "Soigneur")]);
    const interaction = { deferReply: vi.fn(), editReply: vi.fn(), followUp: vi.fn() };
    await postClassRolePanel(interaction as never, guild as never, "Classes", "fr");
    expect(guild.roles.create).not.toHaveBeenCalledWith(expect.objectContaining({ name: "Heal" }));
  });
  it("finds roles by English or French name, creates the missing ones and posts two menus", async () => {
    const { guild } = fakeGuild([safe("war", "Guerrier"), safe("tank", "tank"), safe("mod", "Mods", 20)]);
    const interaction = { deferReply: vi.fn(), editReply: vi.fn(), followUp: vi.fn() };
    await postClassRolePanel(interaction as never, guild as never, "Classes", "fr");
    expect(guild.roles.create).toHaveBeenCalledTimes(CLASS_SLOTS.length + RAID_SLOTS.length - 2);
    expect(guild.roles.create).toHaveBeenCalledWith(expect.objectContaining({ name: "Heal", permissions: [], mentionable: false }));
    expect(guild.roles.create).toHaveBeenCalledWith(expect.objectContaining({ name: "Démoniste", colors: { primaryColor: 0x9482c9 } }));
    const panel = interaction.editReply.mock.calls[0]![0];
    expect(panel.content).toContain("**Classes**");
    const rows = panel.components.map((row: { toJSON(): unknown }) => row.toJSON());
    expect(rows[0].components[0]).toMatchObject({ custom_id: `${SELF_MENU_PREFIX}class`, max_values: 1, min_values: 0 });
    expect(rows[0].components[0].options).toHaveLength(9);
    expect(rows[0].components[0].options[0]).toEqual({ label: "Guerrier", value: "warrior:war" });
    expect(rows[1].components[0]).toMatchObject({ custom_id: `${SELF_MENU_PREFIX}raid`, max_values: 3 });
    expect(rows[2].components[0].custom_id).toBe(`${SELF_MENU_PREFIX}edit`);
    expect(interaction.followUp).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("Existants utilisés : Guerrier, tank") }));
  });

  it("leaves out an existing role that is unsafe or above the bot", async () => {
    const { guild } = fakeGuild([{ ...safe("war", "Warrior"), permissions: { bitfield: PermissionFlagsBits.BanMembers } }, safe("mage", "Mage", 12)]);
    const interaction = { deferReply: vi.fn(), editReply: vi.fn(), followUp: vi.fn() };
    await postClassRolePanel(interaction as never, guild as never, "Classes", "en");
    const roles = panelRoles({ components: interaction.editReply.mock.calls[0]![0].components });
    expect(roles.has("warrior")).toBe(false);
    expect(roles.has("mage")).toBe(false);
    expect(interaction.followUp.mock.calls[0]![0].content).toContain("Left out (unsafe, above my role, or could not be created): Warrior, Mage");
  });

  it("gives the picked roles and removes the menu's other roles, never roles outside the menu", async () => {
    const { guild, member } = fakeGuild([safe("tank", "Tank"), safe("heal", "Healer"), safe("dps", "DPS")], ["dps", "other"]);
    const message = { id: "panel", components: panelComponents(new Map([["tank", "tank"], ["healer", "heal"], ["dps", "dps"]]), "en") };
    const interaction = {
      guild, message, customId: `${SELF_MENU_PREFIX}raid`, values: ["tank:tank", "healer:heal"], user: { id: "player" },
      isButton: () => false, isStringSelectMenu: () => true, isRoleSelectMenu: () => false,
      deferReply: vi.fn(), editReply: vi.fn()
    };
    await handleSelfMenu(interaction as never, "en");
    expect(member.roles.add).toHaveBeenCalledWith(["tank", "heal"], expect.any(String));
    expect(member.roles.remove).toHaveBeenCalledWith(["dps"], expect.any(String));
    expect(interaction.editReply.mock.calls[0]![0].content).toBe("Your roles from this panel: **Tank**, **Healer**");
  });

  it("clearing the class menu removes only the class role", async () => {
    const { guild, member } = fakeGuild([safe("war", "Warrior"), safe("tank", "Tank")], ["war", "tank"]);
    const message = { id: "panel", components: panelComponents(new Map([["warrior", "war"], ["tank", "tank"]]), "fr") };
    const interaction = {
      guild, message, customId: `${SELF_MENU_PREFIX}class`, values: [], user: { id: "player" },
      isButton: () => false, isStringSelectMenu: () => true, isRoleSelectMenu: () => false,
      deferReply: vi.fn(), editReply: vi.fn()
    };
    await handleSelfMenu(interaction as never, "fr");
    expect(member.roles.remove).toHaveBeenCalledWith(["war"], expect.any(String));
    expect(member.roles.add).not.toHaveBeenCalled();
    expect(interaction.editReply.mock.calls[0]![0].content).toBe("Tu n'as plus de rôle de ce menu.");
  });

  it("lets only officers change a menu entry, and edits the panel in place", async () => {
    const { guild } = fakeGuild([safe("war", "Warrior"), safe("berserk", "Berserkers")]);
    const panel = { id: "panel", components: panelComponents(new Map([["warrior", "war"]]), "en"), edit: vi.fn() };
    const member = { reply: vi.fn(), member: { permissions: { has: () => false }, roles: { cache: { some: () => false } } } };
    await handleSelfMenu({ ...member, customId: `${SELF_MENU_PREFIX}edit`, message: panel, isButton: () => true } as never, "en");
    expect(member.reply).toHaveBeenCalledWith(expect.objectContaining({ content: "Only officers can change which roles this panel gives." }));

    const update = vi.fn();
    await handleSelfMenu({
      guild, member: officer, customId: `${SELF_MENU_PREFIX}role:panel:warrior`, values: ["berserk"], update,
      channel: { messages: { fetch: vi.fn().mockResolvedValue(panel) } },
      isButton: () => false, isStringSelectMenu: () => false, isRoleSelectMenu: () => true
    } as never, "en");
    const edited = panelRoles({ components: panel.edit.mock.calls[0]![0].components });
    expect(edited.get("warrior")).toBe("berserk");
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ content: "Saved: this entry now gives **Berserkers** (Warrior).", components: [] }));
  });

  it("refuses an unsafe role picked by an officer", async () => {
    const { guild } = fakeGuild([{ ...safe("admin", "Admins"), permissions: { bitfield: PermissionFlagsBits.Administrator } }]);
    const panel = { id: "panel", components: panelComponents(new Map(), "en"), edit: vi.fn() };
    const update = vi.fn();
    await handleSelfMenu({
      guild, member: officer, customId: `${SELF_MENU_PREFIX}role:panel:mage`, values: ["admin"], update,
      channel: { messages: { fetch: vi.fn().mockResolvedValue(panel) } },
      isButton: () => false, isStringSelectMenu: () => false, isRoleSelectMenu: () => true
    } as never, "en");
    expect(panel.edit).not.toHaveBeenCalled();
    expect(update.mock.calls[0]![0].content).toContain("cannot be self-assigned");
  });

  it("/setup selfroles classes:true posts the menus; without roles or classes it explains", async () => {
    const { guild } = fakeGuild([]);
    const reply = vi.fn();
    const base = { guild, member: officer, reply, deferReply: vi.fn(), editReply: vi.fn(), followUp: vi.fn() };
    await executeSelfRoles({ ...base, options: { getBoolean: () => false, getString: () => "Rôles", getRole: () => null } } as never);
    expect(reply).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("Choisis au moins un rôle") }));
    await executeSelfRoles({ ...base, options: { getBoolean: () => true, getString: () => "Rôles", getRole: () => null } } as never);
    expect(base.editReply.mock.calls[0]![0].content).toContain("Choisis ta classe");
  });

  it("answers a non-officer in the server's language", async () => {
    const reply = vi.fn();
    await executeSelfRoles({ guild: { id: "g", name: "QG" }, member: { permissions: { has: () => false }, roles: { cache: { some: () => false } } }, reply } as never);
    expect(reply.mock.calls[0]![0].content).toContain("Seuls les officiers");
  });
});
