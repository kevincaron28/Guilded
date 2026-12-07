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
    expect(view).toMatchObject({ title: "Molten night · Core A", when: "in 2 h 30", status: "You're in · running late", answered: true });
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
});
