/* eslint-disable @typescript-eslint/no-explicit-any -- small fakes of Discord */
import { describe, expect, it, vi } from "vitest";
import { handlePostSwitch, POST_SWITCHES, postSwitchData, postSwitchesMessage, type PostSettings } from "../src/commands/post-switches.js";
import { PANEL_TOOLS } from "../src/commands/officer-panel.js";
import { commands } from "../src/commands/index.js";
import { resolveCommand } from "../src/commands/router.js";
import { SETUP_STEP } from "../src/commands/settings.js";
import { setupStepName } from "../src/commands/setup.js";
import { messageProblem } from "./helpers/fake-discord.js";

const settings = (over: Partial<PostSettings> = {}): PostSettings => ({ dailyRecapEnabled: true, weeklyRecordsEnabled: false, releasePostsEnabled: true, releaseCleanupEnabled: true, timezone: "America/Toronto", language: "en", weeklyReportChannelId: null, notifyChannelId: "555", ...over });
const buttons = (message: ReturnType<typeof postSwitchesMessage>) => message.components.flatMap((row) => row.toJSON().components as any[]);
const text = (message: ReturnType<typeof postSwitchesMessage>) => message.embeds[0]!.toJSON().description!;

describe("/officer reports posts", () => {
  it("shows what is on, where it goes, and a button that does the opposite", () => {
    const message = postSwitchesMessage("g1", settings(), "en");
    expect(text(message)).toContain("**Daily recap**: on · <#555>");
    expect(text(message)).toContain("**Weekly records**: off\n");
    expect(buttons(message).map((button) => button.custom_id)).toEqual(["opanel:g1:posts-recap-off", "opanel:g1:posts-records-on", "opanel:g1:posts-release-off", "opanel:g1:posts-cleanup-off", "opanel:g1:home"]);
    expect(text(postSwitchesMessage("g1", settings({ notifyChannelId: null }), "en"))).toContain("no channel: pick one");
  });

  it("fits Discord in both languages, with the longest guild id", () => {
    for (const lang of ["en", "fr"] as const) {
      const message = postSwitchesMessage("cmabcdefghijklmnopqrstuvwx", settings({ notifyChannelId: "1".repeat(20), weeklyRecordsEnabled: true }), lang);
      expect(messageProblem({ content: "", embeds: message.embeds.map((embed) => embed.toJSON()), components: message.components.map((row) => row.toJSON()) } as any)).toBeNull();
    }
  });

  it("never posts the guild's statistics in the channel when nothing is typed", () => {
    const interaction = { commandName: "officer", options: { getSubcommand: () => "posts", getSubcommandGroup: () => "reports", getBoolean: () => null } };
    expect(resolveCommand(commands, interaction as any).handler!.name).toBe("executePostSwitches");
    expect(PANEL_TOOLS.some((tool) => tool.key === "posts")).toBe(true);
    // Every typed switch of the command has its button.
    const officer = commands.find((command) => command.name === "officer")!.toJSON() as any;
    const typed = officer.options.find((option: any) => option.name === "reports").options.find((option: any) => option.name === "posts").options.map((option: any) => option.name);
    expect(POST_SWITCHES.map((entry) => entry.option).sort()).toEqual([...typed].sort());
  });

  it("starts from now when a post is turned back on, and leaves the start alone when turned off", () => {
    const now = new Date("2026-12-31T23:00:00Z");
    expect(postSwitchData("recap", true, "America/Toronto", now)).toEqual({ dailyRecapEnabled: true, dailyRecapLastDay: expect.any(String) });
    expect(postSwitchData("recap", false, null, now)).toEqual({ dailyRecapEnabled: false });
    expect(postSwitchData("records", true, null, now)).toEqual({ weeklyRecordsEnabled: true, weeklyRecordsLastAt: now });
    expect(postSwitchData("cleanup", false, null, now)).toEqual({ releaseCleanupEnabled: false });
  });

  it("saves a press once and redraws the screen", async () => {
    let row = settings();
    const db = { guildSettings: { findUnique: vi.fn(async () => row), update: vi.fn(async ({ data }: any) => (row = { ...row, ...data })) } };
    const press = { deferUpdate: vi.fn(async () => undefined), editReply: vi.fn(async () => undefined) };
    expect(await handlePostSwitch(press as any, "g1", "posts-records-on", db as any)).toBe(true);
    expect(row.weeklyRecordsEnabled).toBe(true);
    expect((press.editReply.mock.calls as any)[0][0].components[0].toJSON().components[1].custom_id).toBe("opanel:g1:posts-records-off");
    // The same button again, from an old screen: nothing is written a second time.
    await handlePostSwitch(press as any, "g1", "posts-records-on", db as any);
    expect(db.guildSettings.update).toHaveBeenCalledTimes(1);
    for (const other of ["posts", "home", "posts-else-on", "go-server"]) expect(await handlePostSwitch(press as any, "g1", other, db as any)).toBe(false);
  });
});

describe("/config answers", () => {
  it("name the setup screen with the same setting, in both languages", () => {
    expect(setupStepName(SETUP_STEP["welcome"]!, "en")).toBe("Step 5 of 7 — Welcome message");
    expect(setupStepName(SETUP_STEP["roles"]!, "en")).toContain("New member roles");
    expect(setupStepName(SETUP_STEP["timezone"]!, "fr")).not.toBe(setupStepName(SETUP_STEP["timezone"]!, "en"));
    const config = commands.find((command) => command.name === "config")!.toJSON() as any;
    for (const name of Object.keys(SETUP_STEP)) expect(config.options.some((option: any) => option.name === name), name).toBe(true);
  });
});
