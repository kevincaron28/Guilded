/* eslint-disable @typescript-eslint/no-explicit-any -- small fakes of Discord */
import { describe, expect, it, vi } from "vitest";
import { handleOfficerForm, newRaidForm, pickList, undoForm, warnForm } from "../src/commands/officer-forms.js";
import { officerSubjectMessage, PANEL_SUBJECTS } from "../src/commands/officer-panel.js";
import { messageProblem } from "./helpers/fake-discord.js";

// The officer menu's buttons that ask something first (ROADMAP OM3).
const GUILD = "cmabcdefghijklmnopqrstuvwx", ENTRY = "cmzyxwvutsrqponmlkjihgfedc";
const press = (over: Record<string, unknown> = {}) => ({
  isModalSubmit: () => false, isStringSelectMenu: () => false, showModal: vi.fn(async () => undefined), deferReply: vi.fn(async () => undefined), editReply: vi.fn(async () => undefined), ...over
}) as any;
const sent = (texts: Record<string, string>, menus: Record<string, string[]> = {}, user?: object) => press({
  isModalSubmit: () => true,
  fields: { fields: new Map([...Object.keys(texts), ...Object.keys(menus)].map((name) => [name, {}])), getTextInputValue: (name: string) => texts[name], getStringSelectValues: (name: string) => menus[name] ?? [], getSelectedUsers: () => ({ first: () => user }) }
});
const deps = (db: object = {}, language = "fr") => ({ db, settings: async () => ({ language, timezone: "America/Toronto" }), run: vi.fn(async () => undefined) }) as any;
/** What Discord counts on a form: five boxes, a title of 45, labels of 45, descriptions of 100. */
const check = (form: { toJSON(): any }) => {
  const json = form.toJSON();
  expect(json.title.length).toBeLessThanOrEqual(45);
  expect(json.custom_id.length).toBeLessThanOrEqual(100);
  expect(json.components.length).toBeGreaterThan(0);
  expect(json.components.length).toBeLessThanOrEqual(5);
  for (const label of json.components) {
    expect(label.label.length).toBeLessThanOrEqual(45);
    expect((label.description ?? "").length).toBeLessThanOrEqual(100);
    if (label.component.options) { expect(label.component.options.length).toBeGreaterThan(0); expect(label.component.options.length).toBeLessThanOrEqual(25); }
  }
  return json;
};

describe("officer menu forms", () => {
  it("fit Discord's limits in both languages", () => {
    const cores = Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, name: "N".repeat(120) }));
    for (const lang of ["en", "fr"] as const) {
      expect(check(newRaidForm(GUILD, cores, "America/Argentina/ComodRivadavia", lang)).components).toHaveLength(4);
      // No core yet: no empty menu, which Discord refuses.
      expect(check(newRaidForm(GUILD, [], "America/Toronto", lang)).components).toHaveLength(3);
      check(warnForm(GUILD, lang));
      check(undoForm(GUILD, ENTRY, lang));
      const list = pickList(GUILD, "pick-undo", "Which?", "None", Array.from({ length: 30 }, (_, i) => ({ name: "x".repeat(120), value: `e${i}` })));
      expect(messageProblem({ content: list.content, components: list.components.map((row) => row.toJSON()) })).toBeNull();
    }
    expect(pickList(GUILD, "pick-undo", "Which?", "None", [])).toMatchObject({ content: "None", components: [] });
  });

  it("has a button for each, and only the harsher moderation is still typed", () => {
    expect(PANEL_SUBJECTS.flatMap((subject) => (subject.forms ?? []).map((form) => form.key))).toEqual(["newraid", "warn", "raidep", "undo"]);
    expect(PANEL_SUBJECTS.flatMap((subject) => (subject.typed ?? []).map((entry) => entry.path))).toEqual(["/mod timeout"]);
    const points = officerSubjectMessage(GUILD, PANEL_SUBJECTS.find((subject) => subject.key === "points")!, "en");
    expect(JSON.stringify(points.components.map((row) => row.toJSON()))).toContain(`opanel:${GUILD}:undo`);
  });

  it("a new raid runs /lead create with what was typed and picked", async () => {
    const d = deps({ raidCore: { findMany: async () => [] } }), button = press();
    expect(await handleOfficerForm(button, GUILD, "newraid", d)).toBe(true);
    expect(button.showModal).toHaveBeenCalledTimes(1);
    expect(d.run).not.toHaveBeenCalled();
    await handleOfficerForm(sent({ title: " Hyjal ", time: "vendredi 20h" }, { preset: ["hyjal"] }), GUILD, "send-newraid", d);
    const [command, view] = d.run.mock.calls[0];
    expect(command).toBe("raid");
    expect(view.options.getSubcommand()).toBe("create");
    expect(["title", "time", "preset", "core", "description"].map((name) => view.options.getString(name))).toEqual(["Hyjal", "vendredi 20h", "hyjal", null, null]);
    expect(view.options.getInteger("tanks")).toBeNull();
  });

  it("a warning goes to the picked member, with the reason", async () => {
    const d = deps(), user = { id: "u1" };
    await handleOfficerForm(sent({ reason: "No show" }, { player: [] }, user), GUILD, "send-warn", d);
    const [command, view] = d.run.mock.calls[0];
    expect([command, view.options.getSubcommand(), view.options.getUser("player"), view.options.getString("reason")]).toEqual(["mod", "warn", user, "No show"]);
  });

  it("a raid's EP and a point entry are picked from a list, and an undo asks why first", async () => {
    const d = deps({ raid: { findMany: async () => [{ id: "r1", title: "Hyjal", scheduledAt: new Date("2026-12-30T01:00:00Z"), status: "COMPLETED" }] }, epgpTransaction: { findMany: async () => [] } });
    const ep = press();
    await handleOfficerForm(ep, GUILD, "raidep", d);
    expect(ep.editReply.mock.calls[0][0].components[0].toJSON().components[0]).toMatchObject({ custom_id: `opanel:${GUILD}:pick-raidep`, options: [{ value: "r1" }] });
    await handleOfficerForm(press({ isStringSelectMenu: () => true, values: ["r1"] }), GUILD, "pick-raidep", d);
    expect(d.run.mock.calls[0][0]).toBe("raid");
    expect([d.run.mock.calls[0][1].options.getSubcommand(), d.run.mock.calls[0][1].options.getString("raid")]).toEqual(["award-ep", "r1"]);

    const empty = press();
    await handleOfficerForm(empty, GUILD, "undo", d);
    expect(empty.editReply.mock.calls[0][0].content).toBe("Il n'y a aucune entrée de points à annuler.");
    const picked = press({ isStringSelectMenu: () => true, values: [ENTRY] });
    await handleOfficerForm(picked, GUILD, "pick-undo", d);
    expect(d.run).toHaveBeenCalledTimes(1);
    expect(picked.showModal.mock.calls[0][0].toJSON().custom_id).toBe(`opanel:${GUILD}:send-undo-${ENTRY}`);
    await handleOfficerForm(sent({ reason: "Wrong player" }), GUILD, `send-undo-${ENTRY}`, d);
    expect([d.run.mock.calls[1][0], d.run.mock.calls[1][1].options.getString("entry"), d.run.mock.calls[1][1].options.getString("reason")]).toEqual(["epgp", ENTRY, "Wrong player"]);
  });

  it("leaves every other press to the menu", async () => {
    const d = deps();
    expect(await handleOfficerForm(press(), GUILD, "bank", d)).toBe(false);
    expect(await handleOfficerForm(press({ isStringSelectMenu: () => true, values: ["r1"] }), GUILD, "pick-raid", d)).toBe(false);
    expect(await handleOfficerForm(sent({}), GUILD, "other", d)).toBe(false);
  });
});
