import { describe, expect, it } from "vitest";
import { fitLines, listView, mineView, whoRequestRows } from "../src/commands/craft-views.js";
import { craftCommand } from "../src/commands/craft.js";

const base = { quantity: 1, profession: "Alchemy", materialsProvided: false, note: null, createdAt: new Date("2026-12-01T00:00:00Z"), requester: { displayName: "Ann" } };
const ids = (view: { components: { toJSON(): unknown }[] }) =>
  view.components.flatMap((row) => (row.toJSON() as { components: { custom_id?: string }[] }).components.map((c) => c.custom_id));

describe("/craft views", () => {
  it("request has item autocomplete", () => {
    const sub = craftCommand.toJSON().options?.find((o) => o.name === "request") as { options: { name: string; autocomplete?: boolean }[] };
    expect(sub.options.find((o) => o.name === "item")?.autocomplete).toBe(true);
  });

  it("list gives a claim button per request and a next step when empty", () => {
    const view = listView([{ ...base, id: "r1", item: "Flask" }, { ...base, id: "r2", item: "Elixir" }]);
    expect(ids(view)).toEqual(["craft:r1:claim", "craft:r2:claim"]);
    expect(listView([], "Alchemy").content).toContain("/craft request");
    expect(listView([]).components).toEqual([]);
  });

  it("list says how many it hides instead of cutting a line", () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ ...base, id: `r${i}`, item: `Item ${i} ${"x".repeat(80)}`, note: "n".repeat(60) }));
    const view = listView(many);
    expect(view.content.length).toBeLessThan(2000);
    expect(view.content).toMatch(/more not shown|Showing the oldest/);
    expect(view.components.length).toBeLessThanOrEqual(5);
  });

  it("mine puts Done and Give back on claimed work and Cancel on own requests", () => {
    const view = mineView([
      { ...base, id: "a", item: "Flask", requesterId: "me", status: "OPEN", crafter: null },
      { ...base, id: "b", item: "Elixir", requesterId: "other", status: "CLAIMED", crafter: { displayName: "Me" } }
    ], "me");
    expect(ids(view)).toEqual(["craft:a:cancel", "craft:b:done", "craft:b:release"]);
    expect(mineView([], "me").content).toContain("/craft request");
  });

  it("mine never exceeds five button rows", () => {
    const rows = Array.from({ length: 8 }, (_, i) => ({ ...base, id: `r${i}`, item: "Flask", requesterId: "me", status: "OPEN", crafter: null }));
    expect(mineView(rows, "me").components).toHaveLength(5);
  });

  it("who offers Request buttons on the existing ask handler", () => {
    expect(ids({ components: whoRequestRows([{ itemKey: 42, itemName: "Flask" }]) })).toEqual(["craft:ask:42"]);
    expect(fitLines(["a", "b"], 3)).toEqual({ text: "a", hidden: 1 });
  });
});
