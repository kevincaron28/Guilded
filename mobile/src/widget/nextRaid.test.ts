import { describe, expect, it } from "vitest";
import { countdownText, parseWidgetData, widgetData, widgetView } from "./nextRaid";

const now = Date.parse("2026-12-09T18:00:00");
const at = (hours: number) => new Date(now + hours * 3_600_000).toISOString();

describe("home-screen raid widget", () => {
  it("keeps the next raids I did not decline, soonest first, with my answer", () => {
    const data = widgetData([
      { id: "b", title: "Second", at: at(30), core: null },
      { id: "a", title: "Molten night", at: at(2), core: "Core A" },
      { id: "x", title: "Declined", at: at(1), core: null },
      { id: "old", title: "Last week", at: at(-48), core: null },
    ], { a: { status: "SIGNED_UP", late: true }, x: { status: "CANCELLED" } }, "en", now);
    expect(data.raids.map((raid) => raid.title)).toEqual(["Molten night", "Second"]);
    expect(data.raids[0]).toMatchObject({ answer: "SIGNED_UP", late: true });
    expect(data.raids[1]).toMatchObject({ answer: null, late: false });
  });

  it("shows the countdown, my answer and the raid after it", () => {
    const data = widgetData([{ id: "a", title: "Molten night", at: at(2.5), core: "Core A" }, { id: "b", title: "Second", at: at(26), core: null }],
      { a: { status: "SIGNED_UP", late: true } }, "en", now);
    const view = widgetView(parseWidgetData(JSON.stringify(data)), now);
    expect(view).toMatchObject({ title: "Molten night · Core A", when: "in 2 h 30 · 8:30 PM", status: "You're in · running late", answered: true, link: "guilded://raids?raidId=a" });
    expect(view.next).toMatch(/^Then: Second, tomorrow /);
  });

  it("asks for an answer, says raid night is on, and handles no data", () => {
    const data = widgetData([{ id: "a", title: "Raid", at: at(-1), core: null }], {}, "fr", now);
    expect(widgetView(data, now)).toMatchObject({ when: "Le raid est commencé", status: "Pas répondu : touche pour répondre", answered: false });
    expect(widgetView(data, now + 5 * 3_600_000).title).toBe("Aucun raid prévu");
    expect(widgetView(null, now).status).toMatch(/Open Guilded/);
    expect(parseWidgetData("not json")).toBeNull();
  });

  it("counts down in minutes, hours, then days", () => {
    expect(countdownText(at(0.5), now, "en")).toBe("in 30 min");
    expect(countdownText(at(3), now, "fr")).toBe("dans 3 h");
    expect(countdownText(at(26), now, "en")).toMatch(/^tomorrow \d\d:\d\d$/);
  });

  it("opens the raid, says who's coming and when the copy is old", () => {
    const data = widgetData([{ id: "r1", title: "Molten", at: at(3), core: null, signups: [{ role: "T", status: "S" }, { role: "H", status: "S" }, { role: "D", status: "S" }, { role: "D", status: "M" }] },
      { id: "r2", title: "Onyxia", at: at(30), core: null }, { id: "r3", title: "ZG", at: at(50), core: null }, { id: "r4", title: "AQ", at: at(70), core: null }], { r2: { status: "MAYBE" } }, "en", now, "123456789");
    const read = parseWidgetData(JSON.stringify(data));
    const view = widgetView(read, now);
    expect(view.link).toBe("guilded://raids?raidId=r1&guild=123456789");
    expect(view.who).toBe("3 signed up · 1 tank · 1 healer");
    expect(view.old).toBeNull();
    expect(view.rows.map((row) => row.title)).toEqual(["Molten", "Onyxia", "ZG"]);
    expect(view.rows[1]).toMatchObject({ status: "Maybe", answered: true });
    expect(widgetView(read, now + 7 * 3_600_000).old).toBe("Updated 7 h ago · open Guilded");
    expect(widgetView(widgetData([], {}, "fr", now), now + 3 * 86_400_000).old).toBe("Mis à jour il y a 3 jours · ouvre Guilded");
  });

  it("reads an older saved copy without ids or counts", () => {
    const view = widgetView(parseWidgetData(JSON.stringify({ savedAt: new Date(now).toISOString(), lang: "en", raids: [{ title: "Old", at: at(2), core: null, answer: null, late: false }] })), now);
    expect(view).toMatchObject({ link: "guilded://raids", who: null, answered: false });
  });
});
