import { describe, expect, it } from "vitest";
import { guildIconUrl } from "../src/services/guild-icon.js";

const client = (url: string | null) => ({ guilds: { cache: { get: (id: string) => id === "123" ? { iconURL: () => url } : undefined } } });

describe("guild icon on the phone banner (page review 16)", () => {
  it("gives the server's icon from the bot's cache", () => {
    expect(guildIconUrl(client("https://cdn.discordapp.com/icons/123/abc.png?size=64"), "123")).toBe("https://cdn.discordapp.com/icons/123/abc.png?size=64");
  });
  it("gives null without an icon, for a server the bot cannot see, or without a client", () => {
    expect(guildIconUrl(client(null), "123")).toBeNull();
    expect(guildIconUrl(client("https://cdn.discordapp.com/x.png"), "999")).toBeNull();
    expect(guildIconUrl(null, "123")).toBeNull();
  });
  it("only passes Discord's own image address", () => {
    expect(guildIconUrl(client("https://example.com/x.png"), "123")).toBeNull();
  });
});
