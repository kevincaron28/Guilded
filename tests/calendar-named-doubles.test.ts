import { describe, expect, it } from "vitest";
import { withGameRows, withoutNamedDoubles } from "../src/services/calendar-sync.js";
import { gamePlayers } from "../src/services/mobile-raid-officer.js";

// 14 Dec 2026, Québec Gold's 15 Dec raid: "Frank" signed up on Discord (no character linked) after the last calendar read had
// stored his in-game answer "Frank Shifter [DRUID]", so the post showed him twice.
const answers = ["Nekthrax Doomfist [WARRIOR] 👑", "Frank Shifter [DRUID]"];
const frank = { status: "SIGNED_UP", characterId: null, characterName: null, character: null, member: { displayName: "Frank", characters: [] } };

describe("an in-game answer of a player already signed up on Discord (14 Dec 2026)", () => {
  it("leaves out the in-game answer whose first name is the Discord name of a sign-up with no character", () => {
    expect(withoutNamedDoubles(answers, [frank])).toEqual(["Nekthrax Doomfist [WARRIOR] 👑"]);
  });

  it("matches the whole name too, ignores case", () => {
    const signup = { ...frank, member: { displayName: "frank shifter", characters: [] } };
    expect(withoutNamedDoubles(["Frank Shifter?"], [signup])).toEqual([]);
  });

  it("keeps the event's maker as lead even when the names match", () => {
    const nek = { ...frank, member: { displayName: "Nekthrax", characters: [] } };
    expect(withoutNamedDoubles(answers, [nek])).toEqual(answers);
  });

  it("keeps answers when the sign-up names a character, the member has characters, or the sign-up is cancelled", () => {
    expect(withoutNamedDoubles(answers, [{ ...frank, characterName: "Frank" }])).toEqual(answers);
    expect(withoutNamedDoubles(answers, [{ ...frank, member: { displayName: "Frank", characters: [{}] } }])).toEqual(answers);
    expect(withoutNamedDoubles(answers, [{ ...frank, status: "CANCELLED" }])).toEqual(answers);
    expect(withoutNamedDoubles(answers, [])).toEqual(answers);
    expect(withoutNamedDoubles(null, [frank])).toEqual([]);
  });

  it("the addon's list and the phone roster show Frank once", () => {
    const rows = withGameRows([{ name: "Frank", role: "D", class: "", status: "S", at: 1 }], withoutNamedDoubles(answers, [frank]));
    expect(rows.map(row => row.name)).toEqual(["Frank", "Nekthrax Doomfist"]);
    const phone = gamePlayers(withoutNamedDoubles(answers, [frank]), new Set(["frank"]));
    expect(phone.map(row => row.player.name)).toEqual(["Nekthrax Doomfist"]);
  });
});
