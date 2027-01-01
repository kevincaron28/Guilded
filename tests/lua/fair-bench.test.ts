import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";
import { fairBenchToLua } from "../../companion/standings-format.mjs";

// The fair bench at the bottom of the officers' Raid page (Modules/FairBench.lua), fed with what the companion writes.
let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

const NOW = Math.floor(Date.UTC(2027, 0, 5, 19) / 1000);
const iso = (seconds: number) => new Date(seconds * 1000).toISOString();
const player = (name: string, benches: number, over: Record<string, unknown> = {}) => ({ name, role: "D", class: "MAGE", benches, recorded: 5, waiting: false, ...over });
const raid = (over: Record<string, unknown> = {}) => ({ id: "r1", title: "Hyjal Summit", at: iso(NOW + 86400), nights: 5, signed: { T: 2, H: 3, D: 7 }, places: { T: 2, H: 0, D: 5 },
  players: [player("Cy", 2, { waiting: true }), player("Dee", 1, { role: "H" })], ...over });

function withBench(raids: unknown): LuaSession {
  session = newLuaSession();
  session.run(String.raw`
    NOW = ${NOW}
    function GetServerTime() return NOW end
    NS = { L = function(t) return t end, displayName = function(n) return n end }
    ${fairBenchToLua(raids).join("\n")}
    -- Labels and buttons that remember their text, place and whether they show.
    ALL = {}
    local function widget(text)
      local w = { text = text, shown = true }
      function w:SetText(t) self.text = t end
      function w:Show() self.shown = true end
      function w:Hide() self.shown = false end
      function w:SetWidth() end
      ALL[#ALL + 1] = w
      return w
    end
    ABOVE = 300
    UI = { width = 560, above = function() return ABOVE end, tip = function(w) return w end, relayout = function() LAID = (LAID or 0) + 1 end,
      newLabel = function(_, text) return widget(text) end, newButton = function(_, text, _, click) local b = widget(text); b.click = click; return b end,
      at = function(w, _, x, y) w.x, w.y = x, y; return w end }
    function SHOWN() local out = {}; for _, w in ipairs(ALL) do if w.shown and w.text ~= "" then out[#out + 1] = w.text end end; return table.concat(out, "\\n") end
  `);
  session.load("Modules/FairBench.lua");
  session.run(`NS.fairBench.buildSection({}, UI)`);
  return session;
}

describe("FairBench.lua", () => {
  it("names who sat out, who is about to again, and the roles with too many sign-ups", () => {
    const text = withBench([raid()]).run(`return SHOWN()`);
    expect(text).toContain("Hyjal Summit");
    expect(text).toContain("Who sat out in this core's last 5 raids. Advice only: you choose who goes.");
    expect(text).toContain("More sign-ups than places: DPS 7 for 5. Give the names at the top a place first.");
    expect(text).toContain("sat out 2 of 5 \u00b7 |cffffb040on the waitlist now|r");
    expect(text).toContain("sat out 1 of 5");
    expect(text).not.toContain("Next raid");
  });

  it("says so when nobody sat out, without advice about names", () => {
    const text = withBench([raid({ players: [] })]).run(`return SHOWN()`);
    expect(text).toContain("None of the sign-ups sat out in this core's last 5 raids.");
    expect(text).toContain("More sign-ups than places: DPS 7 for 5.");
    expect(text).not.toContain("Give the names");
  });

  it("is not there without data, and a raid that is over goes away", () => {
    const none = withBench(null);
    expect(none.run(`return SHOWN() .. tostring(NS.fairBench.bottom())`)).toBe("nil");
    none.close();
    const s = withBench([raid()]);
    s.run(`NOW = NOW + 86400 + 5 * 3600; NS.fairBench.refresh()`);
    expect(s.run(`return SHOWN() .. tostring(NS.fairBench.bottom())`)).toBe("nil");
  });

  it("goes round the next raids, and hangs under what is above it", () => {
    const s = withBench([raid(), raid({ id: "r2", title: "Black Temple", players: [] })]);
    expect(s.run(`return SHOWN()`)).toContain("Next raid");
    s.run(`for _, w in ipairs(ALL) do if w.text == "Next raid" then NEXT = w end end; NEXT.click()`);
    expect(s.run(`return SHOWN()`)).toContain("Black Temple");
    s.run(`NEXT.click(); FIRST = NS.fairBench.bottom(); ABOVE = 500; NS.fairBench.refresh()`);
    expect(s.run(`return SHOWN()`)).toContain("Hyjal Summit");
    expect(s.run(`return NS.fairBench.bottom() - FIRST`)).toBe("200");
  });
});
