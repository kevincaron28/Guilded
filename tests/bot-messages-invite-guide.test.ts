import { describe, expect, it, vi } from "vitest";
import { updateBotMessages } from "../src/services/bot-messages.js";

const guild = { channels: { fetch: async () => null } } as never;

describe("Update bot messages and the invite guide", () => {
  it("refreshes the invite guide when the server has an invite channel", async () => {
    const inviteGuide = vi.fn(async () => "123");
    const text = await updateBotMessages(guild, { inviteChannelId: "9" } as never, "en", { inviteGuide });
    expect(inviteGuide).toHaveBeenCalledOnce();
    expect(text).toContain("invite guide");
  });

  it("skips it without an invite channel and survives a failure", async () => {
    const skipped = vi.fn(async () => "1");
    await updateBotMessages(guild, { inviteChannelId: null } as never, "en", { inviteGuide: skipped });
    expect(skipped).not.toHaveBeenCalled();
    const text = await updateBotMessages(guild, { inviteChannelId: "9" } as never, "en", { inviteGuide: async () => { throw new Error("no rights"); } });
    expect(text).not.toContain("invite guide");
  });
});
