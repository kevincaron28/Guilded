/* eslint-disable @typescript-eslint/no-explicit-any -- small fakes of Discord */
import { describe, expect, it, vi } from "vitest";
import { asCommand, handleOfficerPanelButton, officerPanelMessage, OFFICER_PANEL_PREFIX, PANEL_TOOLS } from "../src/commands/officer-panel.js";
import { commands } from "../src/commands/index.js";
import { resolveCommand } from "../src/commands/router.js";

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

  it("offers one button per tool, with ids short enough and pinned to the guild", () => {
    for (const lang of ["en", "fr"] as const) {
      const message = officerPanelMessage("cmabcdefghijklmnopqrstuvwx", lang);
      const buttons = message.components.flatMap((row) => row.toJSON().components as any[]);
      expect(buttons.map((entry) => entry.custom_id)).toEqual([...PANEL_TOOLS.map((tool) => `opanel:cmabcdefghijklmnopqrstuvwx:${tool.key}`), "opanel:cmabcdefghijklmnopqrstuvwx:recruit"]);
      for (const entry of buttons) expect(entry.custom_id.length).toBeLessThanOrEqual(100);
      expect(message.content.length).toBeLessThanOrEqual(2000);
    }
  });

  it("only runs read-only lists", () => {
    expect(PANEL_TOOLS.map((tool) => `${tool.command} ${tool.sub}`)).toEqual([
      "promotion list", "dni list", "bank list", "raid-kills list", "dungeon-admin sync", "dungeon-admin flagged"
    ]);
  });

  it("shows the button to a handler as that command, with nothing typed", () => {
    const view = asCommand(button(), "bank", "list") as any;
    expect(view.commandName).toBe("bank");
    expect(view.options.getSubcommand()).toBe("list");
    expect(view.options.getSubcommandGroup()).toBeNull();
    for (const get of ["getString", "getInteger", "getBoolean", "getUser", "getChannel", "get"]) expect(view.options[get]("x")).toBeNull();
  });

  it("refuses anyone who is not an officer and runs the tool for an officer", async () => {
    const run = vi.fn(async () => undefined);
    const tools = [{ ...PANEL_TOOLS[2]!, run }];
    const member = button();
    await handleOfficerPanelButton(member, tools);
    expect(run).not.toHaveBeenCalled();
    expect(member.reply).toHaveBeenCalled();
    const officer = button({ member: { permissions: { has: () => true }, roles: { cache: { some: () => true } } } });
    await handleOfficerPanelButton(officer, tools);
    expect(run).toHaveBeenCalledTimes(1);
    expect((run.mock.calls[0] as any)[0].options.getSubcommand()).toBe("list");
  });
});
