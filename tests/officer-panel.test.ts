/* eslint-disable @typescript-eslint/no-explicit-any -- small fakes of Discord */
import { describe, expect, it, vi } from "vitest";
import { asCommand } from "../src/commands/officer-forms.js";
import { handleOfficerPanel, officerPanelMessage, officerSubjectMessage, OFFICER_PANEL_PREFIX, panelCommand, PANEL_SUBJECTS, PANEL_TOOLS } from "../src/commands/officer-panel.js";
import { commands } from "../src/commands/index.js";
import { resolveCommand } from "../src/commands/router.js";
import { messageProblem } from "./helpers/fake-discord.js";

const button = (over: Record<string, unknown> = {}) => ({
  customId: `${OFFICER_PANEL_PREFIX}g1:bank`, guild: { roles: { cache: { filter: () => new Map() } } },
  member: { permissions: { has: () => false }, roles: { cache: { some: () => false } } }, reply: vi.fn(async () => undefined), ...over
}) as any;

describe("officer panel", () => {
  it("is /officer panel", () => {
    const officer = commands.find((command) => command.name === "officer")!.toJSON() as any;
    expect(officer.options.find((option: any) => option.name === "panel").options.map((option: any) => option.name)).toEqual(["post"]);
    const interaction = { commandName: "officer", options: { getSubcommand: () => "panel", getSubcommandGroup: () => null } };
    expect(resolveCommand(commands, interaction).legacy).toBe("officerpanel");
  });

  it("opens on six subjects, and every screen fits Discord's limits in both languages", () => {
    const guild = "cmabcdefghijklmnopqrstuvwx", choices = Array.from({ length: 25 }, (_, i) => ({ id: `cm${i}`, label: "R".repeat(120), description: "D".repeat(120) }));
    for (const lang of ["en", "fr"] as const) {
      const home = officerPanelMessage(guild, lang);
      expect(home.components.flatMap((row) => row.toJSON().components as any[]).map((entry) => entry.custom_id)).toEqual(PANEL_SUBJECTS.map((subject) => `opanel:${guild}:go-${subject.key}`));
      for (const message of [home, ...PANEL_SUBJECTS.map((subject) => officerSubjectMessage(guild, subject, lang, choices))]) {
        const json = { content: message.content, embeds: message.embeds.map((embed) => embed.toJSON()), components: message.components.map((row) => row.toJSON()) };
        expect(messageProblem(json)).toBeNull();
      }
    }
  });

  it("keeps the buttons of menus posted before", () => {
    for (const key of ["promotions", "dni", "bank", "raidkills", "sync", "held"]) expect(PANEL_TOOLS.some((tool) => tool.key === key), key).toBe(true);
    expect(new Set(PANEL_TOOLS.map((tool) => tool.key)).size).toBe(PANEL_TOOLS.length);
  });

  it("stands for real commands that need nothing typed", async () => {
    for (const path of [...PANEL_TOOLS.map((tool) => tool.path), ...PANEL_SUBJECTS.flatMap((subject) => (subject.typed ?? []).map((entry) => entry.path))]) {
      const [name, ...rest] = path.slice(1).split(" ");
      let option = commands.find((command) => command.name === name)!.toJSON() as any;
      for (const part of rest) { option = option.options?.find((entry: any) => entry.name === part); expect(option, path).toBeTruthy(); }
      if (PANEL_TOOLS.some((tool) => tool.path === path)) expect((option.options ?? []).some((entry: any) => entry.required), path).toBe(false);
    }
    for (const tool of PANEL_TOOLS) expect((await panelCommand(tool)).run, tool.path).toBeTypeOf("function");
  });

  it("shows the button to a handler as that command, with nothing typed", () => {
    const view = asCommand(button(), "bank", "list") as any;
    expect(view.commandName).toBe("bank");
    expect(view.options.getSubcommand()).toBe("list");
    expect(view.options.getSubcommandGroup()).toBeNull();
    for (const get of ["getString", "getInteger", "getBoolean", "getUser", "getChannel", "get"]) expect(view.options[get]("x")).toBeNull();
  });

  it("refuses anyone who is not an officer, and runs the command or opens the raid for an officer", async () => {
    const run = vi.fn(async () => undefined), open = vi.fn(async () => undefined);
    const deps = { db: {} as any, command: async () => ({ run, view: (pressed: any) => pressed }), open } as any;
    const member = button({ isModalSubmit: () => false, isStringSelectMenu: () => false });
    await handleOfficerPanel(member, deps);
    expect(run).not.toHaveBeenCalled();
    expect(member.reply).toHaveBeenCalled();
    const officer = { member: { permissions: { has: () => true }, roles: { cache: { some: () => true } } } };
    await handleOfficerPanel(button({ ...officer, isModalSubmit: () => false, isStringSelectMenu: () => false }), deps);
    expect(run).toHaveBeenCalledTimes(1);
    await handleOfficerPanel(button({ ...officer, customId: `${OFFICER_PANEL_PREFIX}g1:pick-raid`, values: ["r1"], isModalSubmit: () => false, isStringSelectMenu: () => true }), deps);
    expect((open.mock.calls[0] as any)[0].customId).toBe("offt:raid:r1:menu");
  });
});
