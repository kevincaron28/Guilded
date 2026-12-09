import { beforeEach, describe, expect, it, vi } from "vitest";

// Failures, bug reports and ops notices reach the owner's server only (owner, 9 December 2026).
vi.mock("../src/config.js", () => ({ config: { ERROR_LOG_CHANNEL_ID: "errors", OWNER_CONSOLE_GUILD_ID: "kcaron" } }));
const found = vi.hoisted(() => ({ guild: "kcaron" as string | null }));
vi.mock("../src/services/diagnostic-target.js", () => ({
  diagnosticTarget: async (_client: unknown, id: string) => found.guild ? { channel: { guild: { id: found.guild } }, id, label: "#errors" } : null
}));
const { ownerLogTarget } = await import("../src/services/owner-log-target.js");

describe("owner log target", () => {
  beforeEach(() => { found.guild = "kcaron"; });
  it("accepts a private channel in the owner's server", async () => {
    expect((await ownerLogTarget({} as never))?.id).toBe("errors");
  });
  it("refuses a channel in a guild or community server", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    found.guild = "quebec-gold";
    expect(await ownerLogTarget({} as never)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
  it("stays closed when no private channel is found", async () => {
    found.guild = null;
    expect(await ownerLogTarget({} as never)).toBeNull();
  });
});
