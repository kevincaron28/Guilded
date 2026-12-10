import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

function util(): LuaSession {
  session = newLuaSession();
  session.load("Util.lua");
  return session;
}

describe("future-proof API wrappers", () => {
  it("chatLocked follows C_ChatInfo.InChatMessagingLockdown and tolerates its absence", () => {
    const s = util();
    expect(s.run(`return tostring(NS.util.chatLocked())`)).toBe("false");
    s.run(`C_ChatInfo = C_ChatInfo or {}; C_ChatInfo.InChatMessagingLockdown = function() return true end`);
    expect(s.run(`return tostring(NS.util.chatLocked())`)).toBe("true");
    s.run(`C_ChatInfo.InChatMessagingLockdown = function() error("boom") end`);
    expect(s.run(`return tostring(NS.util.chatLocked())`)).toBe("false");
  });

  it("getItemInfo prefers C_Item and falls back to the global", () => {
    const s = util();
    s.run(`C_Item = nil; GetItemInfo = function(i) return "Old" .. i, "link" end`);
    expect(s.run(`local a, b = NS.util.getItemInfo(5); return a .. b`)).toBe("Old5link");
    s.run(`C_Item = { GetItemInfo = function(i) return "New" .. i, "l2" end }`);
    expect(s.run(`local a, b = NS.util.getItemInfo(5); return a .. b`)).toBe("New5l2");
    s.run(`C_Item = nil; GetItemInfo = nil`);
    expect(s.run(`return tostring(NS.util.getItemInfo(5))`)).toBe("nil");
  });

  it("getSpellName tries C_Spell.GetSpellName, C_Spell.GetSpellInfo, then GetSpellInfo", () => {
    const s = util();
    s.run(`C_Spell = nil; GetSpellInfo = function(i) return "G" .. i end`);
    expect(s.run(`return NS.util.getSpellName(7)`)).toBe("G7");
    s.run(`C_Spell = { GetSpellInfo = function(i) return { name = "I" .. i } end }`);
    expect(s.run(`return NS.util.getSpellName(7)`)).toBe("I7");
    s.run(`C_Spell.GetSpellName = function(i) return "N" .. i end`);
    expect(s.run(`return NS.util.getSpellName(7)`)).toBe("N7");
  });
});
