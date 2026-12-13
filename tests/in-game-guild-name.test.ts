import { describe, expect, it, vi } from "vitest";
import { inGameGuildNames } from "../src/services/in-game-guild-name.js";
import { joinStrip } from "../src/services/join-cta.js";

const rows = <T>(data: T[]) => ({ findMany: vi.fn(async () => data) });
// Honours where.guildId.in, as the database would: a source is only asked about guilds still unnamed.
const byGuild = <T extends { guildId: string }>(data: T[]) => ({ findMany: vi.fn(async ({ where }: { where: { guildId: { in: string[] } } }) => data.filter((row) => where.guildId.in.includes(row.guildId))) });

describe("in-game guild names on the boards (Kevin, 13 December 2026)", () => {
  it("prefers the registered in-game guild, then the armory, then members' runs, then companions, never the Discord name", async () => {
    const names = await inGameGuildNames({
      wowGuild: rows([
        { guildId: "server", scopeGuildId: "scoped", name: "Scoped Guild" },
        { guildId: "single", scopeGuildId: null, name: "Only One" },
        { guildId: "two", scopeGuildId: null, name: "First" },
        { guildId: "two", scopeGuildId: null, name: "Second" }
      ]),
      armoryGuild: byGuild([{ guildId: "armory", wowGuildName: "Armory Spelling" }, { guildId: "scoped", wowGuildName: "Not This" }]),
      dungeonRunPlayer: rows([
        { guild: "Quebec Gold", run: { guildId: "runs" } }, { guild: "quebec gold", run: { guildId: "runs" } }, { guild: "Other", run: { guildId: "runs" } },
        { guild: "  ", run: { guildId: "two" } }
      ]),
      companionDevice: rows([{ guildId: "devices", wowGuildName: "Device Guild" }, { guildId: "devices", wowGuildName: "Device Guild" }, { guildId: "devices", wowGuildName: "Alt Guild" }])
    } as never, ["scoped", "single", "two", "armory", "runs", "devices", "unknown"]);
    expect(Object.fromEntries(names)).toEqual({ scoped: "Scoped Guild", single: "Only One", armory: "Armory Spelling", runs: "Quebec Gold", devices: "Device Guild" });
  });

  it("treats a failing or missing source as unknown", async () => {
    const names = await inGameGuildNames({ wowGuild: { findMany: vi.fn(async () => { throw new Error("down"); }) }, companionDevice: rows([{ guildId: "g", wowGuildName: "Kept" }]) } as never, ["g"]);
    expect(names.get("g")).toBe("Kept");
    expect((await inGameGuildNames({} as never, ["g"])).size).toBe(0);
  });
});

describe("Get your guild on this board strip (marketing plan step 10)", () => {
  const ctx = (lang: "en" | "fr") => ({ lang, t: (en: string, fr: string) => (lang === "fr" ? fr : en) });
  it("offers the download button in English and French", () => {
    expect(joinStrip(ctx("en"))).toContain("Get your guild on this board");
    expect(joinStrip(ctx("en"))).toMatch(/class="button" href="[^"]*\/download\//);
    expect(joinStrip(ctx("fr"))).toContain("Mettez votre guilde sur ce classement");
    expect(joinStrip(ctx("fr"))).toContain("/fr/download/");
  });
});
