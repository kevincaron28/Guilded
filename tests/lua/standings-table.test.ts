import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// The Standings page's table (SP3): a page of 13 at a time, the chosen player's row lit, and the last raid this PC knows of.
let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

const WIDGETS = String.raw`
  local function widget()
    local w = { shown = true, points = {} }
    for _, name in ipairs({ "SetSize", "SetAllPoints", "SetColorTexture", "SetWordWrap", "SetJustifyV" }) do w[name] = function() end end
    function w:SetText(text) self.text = text end
    function w:SetWidth(v) self.width = v end; function w:GetWidth() return self.width or 90 end
    function w:SetHeight(v) self.height = v end
    function w:SetJustifyH(v) self.justify = v end
    function w:ClearAllPoints() self.points = {} end
    function w:SetPoint(...) self.points[#self.points + 1] = { ... } end
    function w:Show() self.shown = true end; function w:Hide() self.shown = false end
    function w:Enable() self.enabled = true end; function w:Disable() self.enabled = false end
    function w:CreateTexture() return widget() end
    return w
  end
  function USE_WIDGETS() CreateFrame = function() return widget() end end
  UI = { width = 576,
    newLabel = function(_, text) local w = widget(); w.text = text; return w end,
    newButton = function(_, text, width, click) local w = widget(); w.text = text; w.width = width; w.click = click; return w end,
    at = function(w, parent, x, y) w:ClearAllPoints(); w:SetPoint("TOPLEFT", parent, "TOPLEFT", x, y); return w end,
    resized = function() RESIZED = (RESIZED or 0) + 1 end }
  NOW = 1798250400 -- 26 December 2026, 02:00 UTC
  DB = { raids = {}, attendance = {}, presence = {} }
  NS = { getDb = function() return DB end, normalizeName = function(name) return name end, displayName = function(name) return name end,
    dungeonScorePanel = { rosterFacts = function(name) return name == "Kev" and { class = "SHAMAN" } or nil end, classColored = function(name, class) return class and "<" .. class .. ">" .. name or name end } }`;

function standings(names: number): LuaSession {
  session = newLuaSession();
  session.run(WIDGETS);
  session.load("Util.lua");
  session.load("Modules/StandingsTable.lua");
  session.run("USE_WIDGETS()");
  session.run(`
    NS.util.serverTime = function() return NOW end
    LIST = {}
    for i = 1, ${names} do LIST[i] = { name = i == 2 and "Kev" or "P" .. i, row = { pr = 10 - i / 10, ep = 1000 - i, gp = 100 + i } } end
    NS.standingsTable.build(nil, UI)
    NS.standingsTable.set(LIST, "Kev", "")
    function ROWS() local out = {} for _, r in ipairs(NS.standingsTable.rows) do if r.shown then out[#out + 1] = table.concat({ r.rank.text, r.name.text, r.pr.text, r.ep.text, r.gp.text }, " ") .. (r.lit.shown and " *" or "") end end return table.concat(out, "\\n") end`);
  return session;
}

describe("the standings table", () => {
  it("shows 13 a page, lights the chosen player and turns pages within the list", () => {
    const s = standings(32);
    const first = s.run("return ROWS()").split("\n");
    expect(first).toHaveLength(13);
    expect(first[1]).toBe("2 <SHAMAN>Kev 9.80 998 102 *");
    expect(first[0]).toBe("1 P1 9.90 999 101");
    expect(s.run("return NS.standingsTable.pageLabel.text")).toBe("Page 1 / 3");
    expect(s.run("return tostring(NS.standingsTable.previous.enabled)")).toBe("false");
    s.run("NS.standingsTable.following.click(); NS.standingsTable.following.click(); NS.standingsTable.following.click()");
    expect(s.run("return ROWS()")).toBe([27, 28, 29, 30, 31, 32].map((i) => `${i} P${i} ${(10 - i / 10).toFixed(2)} ${1000 - i} ${100 + i}`).join("\n"));
    expect(s.run("return tostring(NS.standingsTable.following.enabled)")).toBe("false");
    // The same view refreshed keeps its page; another core starts at the top.
    s.run(`NS.standingsTable.set(LIST, "Kev", "")`);
    expect(s.run("return NS.standingsTable.page")).toBe("3");
    s.run(`NS.standingsTable.set(LIST, "Kev", "core1")`);
    expect(s.run("return NS.standingsTable.page")).toBe("1");
    expect(Number(s.run("return RESIZED"))).toBeGreaterThan(3);
  });

  it("hides the page buttons for one page, and itself for an empty list", () => {
    const s = standings(4);
    expect(s.run("return tostring(NS.standingsTable.following.shown)")).toBe("false");
    s.run(`NS.standingsTable.set({}, "Kev", "")`);
    expect(s.run("return tostring(NS.standingsTable.frame.shown)")).toBe("false");
  });

  it("finds each player's last raid from attendance, presence and raid recaps, never from a test raid or an absence", () => {
    const s = standings(6);
    expect(s.run("return tostring(NS.standingsTable.heads.last.shown)")).toBe("false");
    s.run(String.raw`
      DB.raids = { { id = "a", startedAt = "2026-12-18T01:00:00Z" }, { id = "b", startedAt = "2026-12-25T01:00:00Z" }, { id = "t", startedAt = "2026-12-26T01:00:00Z", test = true } }
      DB.attendance = { a = { P1 = { status = "PRESENT" }, Kev = { status = "LATE" }, P3 = { status = "PRESENT" } }, b = { P1 = { status = "PRESENT" }, Kev = { status = "ABSENT" } }, t = { P6 = { status = "PRESENT" } } }
      DB.presence = { b = { P4 = {}, Kev = {} } }
      DB.raidRecap = { nights = { { startedAt = NOW - 10 * 86400, people = { P3 = {}, P5 = {} } } } }
      NS.standingsTable.set(LIST, "Kev", "")`);
    expect(s.run("return tostring(NS.standingsTable.heads.last.shown)")).toBe("true");
    const day = (name: string) => {
      const at = s.run(`return tostring(NS.standingsTable.lastRaids()["${name}"] or 0)`);
      return Number(at) > 0 ? new Date(Number(at) * 1000).toISOString().slice(0, 10) : "none";
    };
    expect(["P1", "Kev", "P3", "P4", "P5", "P6"].map(day)).toEqual(["2026-12-25", "2026-12-18", "2026-12-18", "2026-12-25", "2026-12-16", "none"]);
    expect(s.run("return NS.standingsTable.rows[6].last.text")).toContain("-");
    expect(s.run("return NS.standingsTable.dayText(NOW, NOW) .. ',' .. NS.standingsTable.dayText(NOW - 86400, NOW)")).toBe("today,yesterday");
    expect(s.run("return NS.standingsTable.dayText(NOW - 5 * 86400, NOW)")).toMatch(/^2[01] Dec$/);
  });
});
