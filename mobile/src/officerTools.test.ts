import { describe, expect, it } from "vitest";
import { attendanceCounts, clockOf, dayChoices, everyoneHere, parseEnded, unmarkedFirst, type AttendancePlayer } from "./officerRaid";

const player = (memberId: string, over: Partial<AttendancePlayer> = {}): AttendancePlayer => ({ memberId, name: memberId, role: "DPS", signup: "SIGNED_UP", late: false, attendance: null, ...over });

describe("officer raid tools (page review 4)", () => {
  it("marks every signed-up player not marked yet, late ones as Late", () => {
    const players = [player("a"), player("b", { late: true }), player("c", { attendance: "BENCHED" }), player("d", { signup: "MAYBE" })];
    expect(everyoneHere(players)).toEqual([{ memberId: "a", status: "PRESENT" }, { memberId: "b", status: "LATE" }]);
  });
  it("counts the marks and puts the unmarked first", () => {
    const players = [player("a", { attendance: "PRESENT" }), player("b"), player("c", { attendance: "LATE" })];
    expect(attendanceCounts(players)).toEqual({ PRESENT: 1, LATE: 1, BENCHED: 0, ABSENT: 0, unmarked: 1 });
    expect(unmarkedFirst(players).map((p) => p.memberId)).toEqual(["b", "a", "c"]);
  });
  it("offers days the bot can read, at the template's usual time", () => {
    expect(clockOf("friday 20:30")).toBe("20:30");
    expect(clockOf("thursday 8pm")).toBe("8pm");
    // A template with an end keeps its start: the day chips posted the raid at 23:00 before.
    expect(clockOf("friday 20:00 to 23:00")).toBe("20:00");
    expect(clockOf("vendredi 20h à 23h")).toBe("20h");
    expect(clockOf(null)).toBe("20:00");
    const days = dayChoices(new Date(2026, 11, 22, 10), "20:30"); // a Tuesday
    expect(days.map((d) => d.time)).toEqual(["tonight 20:30", "tomorrow 20:30", "thursday 20:30", "friday 20:30", "saturday 20:30"]);
  });
  it("reads what happened to the EP after ending from the phone", () => {
    expect(parseEnded({ ok: true, ended: { proposal: "posted" } })).toBe("posted");
    expect(parseEnded({ ok: true })).toBeNull();
  });
});
