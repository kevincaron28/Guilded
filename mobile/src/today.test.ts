import { describe, expect, it } from "vitest";
import type { HelpPin } from "./guildMap";
import { myAnswer, openCalls, raidWhen } from "./today";

const H = 3_600_000;
const now = Date.parse("2026-12-05T20:00:00Z");

describe("the Today card", () => {
  it("names my answer to the next raid", () => {
    expect(myAnswer(undefined)).toBe("none");
    expect(myAnswer({ raidId: "r", status: "SIGNED_UP", role: "TANK", late: false, closesAt: null })).toBe("in");
    expect(myAnswer({ raidId: "r", status: "WAITLISTED", role: "DPS", late: false, closesAt: null })).toBe("waitlist");
    expect(myAnswer({ raidId: "r", status: "MAYBE", role: null, late: false, closesAt: null })).toBe("maybe");
    expect(myAnswer({ raidId: "r", status: "CANCELLED", role: null, late: false, closesAt: null })).toBe("out");
    expect(myAnswer({ raidId: "r", status: null, role: null, late: false, closesAt: null })).toBe("none");
  });
  it("calls a raid tonight within 18 hours, and while it runs", () => {
    expect(raidWhen(new Date(now + 3 * H).toISOString(), now)).toBe("tonight");
    expect(raidWhen(new Date(now - 2 * H).toISOString(), now)).toBe("tonight");
    expect(raidWhen(new Date(now + 30 * H).toISOString(), now)).toBe("later");
    expect(raidWhen(new Date(now - 5 * H).toISOString(), now)).toBe("past");
    expect(raidWhen("soon", now)).toBe("later");
  });
  it("keeps only open calls for help, newest first", () => {
    const pin = (name: string, minutes: number, active: boolean, cleared = false): HelpPin => ({ character: name, name, mine: false, zone: "Z", subzone: null, continentId: 1, cx: null, cy: null, attackers: [], calledAt: new Date(now - minutes * 60_000).toISOString(), active, cleared });
    expect(openCalls([pin("old", 9, true), pin("done", 1, false), pin("new", 2, true), pin("cleared", 1, true, true)]).map((call) => call.name)).toEqual(["new", "old"]);
  });
});
