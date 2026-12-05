import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";
import { tocFiles as dungeonsToc } from "../../scripts/build-dungeons-addon.mjs";
import { tocFiles as duelsToc } from "../../scripts/build-duels-addon.mjs";

// (5 December 2026) A player with only Guilded Dungeons or only Guilded Duels gets the companion guide full Guilded has: the three
// steps, the Microsoft Store link first and the website's download second, in chat and in a window with the links to copy, from
// /gdungeons companion, /gduels companion and a Companion button, plus one first-run line while no companion was ever seen.
let s: LuaSession;
afterEach(() => s?.close());

const STORE = "https://apps.microsoft.com/detail/9N680XX3QFL9";
const DOWNLOAD = "https://guildedwow.com/downloads/Guilded.Companion.Setup.exe";

type Options = { dungeons?: boolean; duels?: boolean; before?: string; dungeonsGenerated?: string; duelsGenerated?: string };
/** Loads the standalone addons from their own .toc order. `*Generated` replaces the companion's file (Accepted.lua, Companion.lua). */
function load({ dungeons = false, duels = false, before = "", dungeonsGenerated, duelsGenerated }: Options) {
  s = newLuaSession();
  const loaded = [dungeons ? '"GuildedDungeons"' : null, duels ? '"GuildedDuels"' : null].filter(Boolean).join(", ");
  s.run(`NS = {}; NS2 = {}; GuildedDB = nil; GuildedDungeonsDB = nil; GuildedDuelsDB = nil
    LOADED = {}; for _, name in ipairs({ ${loaded} }) do LOADED[name] = true end
    C_AddOns = { IsAddOnLoaded = function(name) return LOADED[name] == true end }
    ${before}`);
  const loadAddon = (name: string, files: string[], ns: string, generated: Record<string, string | undefined>) => {
    s.run(`TEST_ADDON_NAME = "${name}"`);
    for (const file of files) {
      const source = generated[file] ?? readFileSync(new URL(`../../addon/${name}/${file}`, import.meta.url), "utf8");
      s.run(`loadaddon("${name}", [=====[${source}]=====], ${ns})`);
    }
  };
  if (dungeons) loadAddon("GuildedDungeons", dungeonsToc(), "NS", { "Accepted.lua": dungeonsGenerated });
  if (duels) loadAddon("GuildedDuels", duelsToc(), dungeons ? "NS2" : "NS", { "Companion.lua": duelsGenerated });
  s.run(`TEST_ADDON_NAME = nil; fire_event("PLAYER_LOGIN")`);
}
const chat = () => s.chat().join("\n");
// Frames that keep their text, shown state and level, for building the addons' windows.
const RICH_FRAMES = `local oldCreate = CreateFrame
  function CreateFrame(...)
    local f = oldCreate(...)
    f.CreateFontString = function() return CreateFrame() end
    f.CreateTexture = function() return CreateFrame() end
    f.SetText = function(self, text) self.text = text end
    f.GetText = function(self) return self.text end
    f.Show = function(self) self.shown = true end
    f.Hide = function(self) self.shown = false end
    f.IsShown = function(self) return self.shown == true end
    f.GetFrameLevel = function() return 1 end
    return f
  end`;

describe("Guilded Dungeons alone: the companion guide", () => {
  it("/gdungeons companion says the three steps, then the Store link, then the website's download, and opens the copy window", () => {
    load({ dungeons: true });
    s.run(`CHAT_LOG = {}; SlashCmdList["GUILDEDDUNGEONS"]("companion")`);
    const out = chat();
    expect(out).toContain("[Guilded Dungeons] Sync with Discord in 3 steps");
    expect(out).toContain("1) Get it from the Microsoft Store");
    expect(out.indexOf(STORE)).toBeGreaterThan(out.indexOf("3) Keep it open"));
    expect(out.indexOf(DOWNLOAD)).toBeGreaterThan(out.indexOf(STORE));
    expect(s.run(`local w = NS.openCompanionWindow(); return w.storeBox.link .. "|" .. w.downloadBox.link`)).toBe(`${STORE}|${DOWNLOAD}`);
    // /gdungeons setup is the same guide (the standalone addon has no setup window).
    s.run(`CHAT_LOG = {}; SlashCmdList["GUILDEDDUNGEONS"]("setup")`);
    expect(chat()).toContain(STORE);
  });

  it("says one first-run line at the first login with no companion, never twice", () => {
    load({ dungeons: true });
    expect(chat()).toContain("[Guilded Dungeons] Your runs can count on the Guilded leaderboards with the free Guild Sync Companion (Windows): type /gdungeons companion.");
    expect(s.run(`return tostring(GuildedDungeonsDB.companionHintShown)`)).toBe("true");
    s.run(`CHAT_LOG = {}; fire_event("PLAYER_LOGIN")`);
    expect(chat()).not.toContain("Guild Sync Companion");
  });

  it("says nothing at login once a companion wrote its Accepted.lua, and the guide says it synced before", () => {
    const accepted = `GuildedDungeonAccepted = GuildedDungeonAccepted or {}\nGuildedCompanionFeatures = { ["group-relay"] = true, ["carry-records"] = true, hb = 1, at = 1800000000 }\n`;
    load({ dungeons: true, dungeonsGenerated: accepted });
    expect(chat()).not.toContain("Guild Sync Companion");
    s.run(`CHAT_LOG = {}; SlashCmdList["GUILDEDDUNGEONS"]("companion")`);
    expect(s.chat()[0]).toContain("A Guilded companion has synced from this PC before");
  });

  it("has a Companion button where Guilded's guild board tab would be", () => {
    load({ dungeons: true });
    s.run(RICH_FRAMES);
    s.run(`P = NS.dungeonScorePanel.build(UIParent)`);
    expect(s.run(`return tostring(P.companionButton ~= nil)`)).toBe("true");
    s.run(`OPENED = 0; local open = NS.openCompanionWindow; NS.openCompanionWindow = function() OPENED = OPENED + 1; return open() end
      P.companionButton:GetScript("OnClick")()`);
    expect(s.run(`return tostring(OPENED)`)).toBe("1");
  });

  it("speaks French in tu", () => {
    load({ dungeons: true, before: `GuildedDungeonsDB = { settings = { language = "fr" } }` });
    expect(chat()).toContain("Tes donjons peuvent compter dans les classements Guilded avec le Guild Sync Companion gratuit (Windows) : tape /gdungeons companion.");
    s.run(`CHAT_LOG = {}; SlashCmdList["GUILDEDDUNGEONS"]("companion")`);
    expect(chat()).toContain("1) Prends-le dans le Microsoft Store");
  });
});

describe("Guilded Duels alone: the companion guide", () => {
  it("/gduels companion says the guide with the Store link first, and the window has a Companion button", () => {
    load({ duels: true });
    s.run(`CHAT_LOG = {}; SlashCmdList["GUILDEDDUELS"]("companion")`);
    const out = chat();
    expect(out).toContain("[Guilded Duels] Sync with Discord in 3 steps");
    expect(out.indexOf(DOWNLOAD)).toBeGreaterThan(out.indexOf(STORE));
    expect(out.indexOf(STORE)).toBeGreaterThan(-1);
    s.run(RICH_FRAMES);
    expect(s.run(`return tostring(NS.openWindow())`)).toBe("true");
    s.run(`OPENED = 0; local open = NS.openCompanionWindow; NS.openCompanionWindow = function() OPENED = OPENED + 1; return open() end`);
    // The button is the window's child kept on the window table.
    s.run(`for _, f in ipairs(FRAMES) do local b = rawget(f, "companionButton"); if b then b:GetScript("OnClick")() end end`);
    expect(s.run(`return tostring(OPENED)`)).toBe("1");
  });

  it("says its own first-run line once, with /gduels companion", () => {
    load({ duels: true });
    expect(chat()).toContain("[Guilded Duels] Your duels can count on the Guilded duel ladders with the free Guild Sync Companion (Windows): type /gduels companion.");
    s.run(`CHAT_LOG = {}; fire_event("PLAYER_LOGIN")`);
    expect(chat()).not.toContain("Guild Sync Companion");
  });

  it("stays quiet at login when the companion's Companion.lua is there", () => {
    load({ duels: true, duelsGenerated: `GuildedCompanionFeatures = { ["group-relay"] = true, ["carry-records"] = true, hb = 1, at = 1800000000 }\n` });
    expect(chat()).not.toContain("Guild Sync Companion");
  });

  it("beside Guilded Dungeons, only Guilded Dungeons says the first-run line", () => {
    load({ dungeons: true, duels: true });
    const lines = s.chat().filter((line) => line.includes("Guild Sync Companion"));
    expect(lines).toEqual(["[Guilded Dungeons] Your runs can count on the Guilded leaderboards with the free Guild Sync Companion (Windows): type /gdungeons companion."]);
  });
});
