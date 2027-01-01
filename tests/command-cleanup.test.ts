import { describe, expect, it } from "vitest";
import { commands, HIDDEN_FROM_MEMBERS } from "../src/commands/index.js";
import { resolveCommand } from "../src/commands/router.js";
import { executeProfile } from "../src/commands/profile.js";
import { executeSystem, stoppedDeliveriesLine } from "../src/commands/system.js";
import { executeUninstall } from "../src/commands/uninstall.js";

type Option = { name: string; type: number; options?: Option[] };
const json = (name: string) => commands.find((command) => command.name === name)!.toJSON() as unknown as Option;
const resolve = (commandName: string, sub: string | null, group: string | null = null) =>
  resolveCommand(commands, { commandName, options: { getSubcommand: () => sub, getSubcommandGroup: () => group } } as never);

// 7.3.0 command cleanup: fewer top-level commands, same handlers and the same permission checks.
describe("merged commands", () => {
  it("has no top-level /profile, /system or /uninstall any more", () => {
    const names = commands.map((command) => command.name);
    for (const gone of ["profile", "system", "uninstall"]) expect(names).not.toContain(gone);
    expect(Object.keys(HIDDEN_FROM_MEMBERS)).not.toContain("system");
    expect(Object.keys(HIDDEN_FROM_MEMBERS)).not.toContain("uninstall");
  });

  it("mounts /setup system as a group and /setup uninstall next to /setup reset", () => {
    const setup = json("setup").options!;
    expect(setup.find((option) => option.name === "system")?.options?.map((option) => option.name)).toEqual(["status", "retry", "permissions"]);
    expect(setup.map((option) => option.name)).toEqual(expect.arrayContaining(["start", "reset", "uninstall"]));
    expect(resolve("setup", "status", "system").handler).toBe(executeSystem);
    expect(resolve("setup", "uninstall").handler).toBe(executeUninstall);
  });

  it("tells officers in /setup system status how many posts stopped, in both languages", () => {
    // In the server's language (31 December 2026), not both in one line.
    expect(stoppedDeliveriesLine(2, "en")).toContain("2 post(s) stopped");
    expect(stoppedDeliveriesLine(2, "en")).not.toContain("publication");
    expect(stoppedDeliveriesLine(2, "fr")).toContain("2 publication(s) arrêtée(s)");
    expect(stoppedDeliveriesLine(2, "fr")).not.toContain("stopped");
  });

  it("puts the member profile under /character", () => {
    expect(json("character").options!.map((option) => option.name)).toContain("profile");
    expect(resolve("character", "profile").handler).toBe(executeProfile);
  });
});
