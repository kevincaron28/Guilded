import { describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { createGroupJoinWatch, createInviteHelper, inviteLine } from "../companion/group-joins.mjs";

// Party invite helper (app audit, live dungeon finder stage 3): the leader's companion says who joined and copies the /invite line.
const MINE = "kevin caron\nmy alt";
const member = (name: string, role = "D", over: Record<string, unknown> = {}) => ({ name, role, class: "MAGE", level: 60, waiting: false, ...over });
const group = (members: unknown[], over: Record<string, unknown> = {}) => ({ id: "g1", title: "Scarlet Monastery", leader: "Kevin Caron", members: [member("Kevin Caron", "T"), ...members], ...over });

describe("who joined a group this PC's player leads", () => {
  it("takes the first answer as a baseline, then names each new seat once", () => {
    const watch = createGroupJoinWatch();
    expect(watch.observe([group([member("Old Friend")])], MINE)).toEqual([]);
    const joined = watch.observe([group([member("Old Friend"), member("Lebowski Dude", "H")])], MINE);
    expect(joined).toEqual([{ groupId: "g1", title: "Scarlet Monastery", name: "Lebowski Dude", role: "healer", character: true }]);
    expect(watch.observe([group([member("Old Friend"), member("Lebowski Dude", "H")])], MINE)).toEqual([]);
  });

  it("tells a group first seen later, a waitlisted player who gets a seat, and somebody who came back", () => {
    const watch = createGroupJoinWatch();
    watch.observe([], MINE);
    expect(watch.observe([group([member("Fast Joiner"), member("Waiting One", "D", { waiting: true })])], MINE).map((row) => row.name)).toEqual(["Fast Joiner"]);
    expect(watch.observe([group([member("Waiting One")])], MINE).map((row) => row.name)).toEqual(["Waiting One"]);
    expect(watch.observe([group([member("Waiting One"), member("Fast Joiner")])], MINE).map((row) => row.name)).toEqual(["Fast Joiner"]);
  });

  it("says nothing for someone else's group, the player's own alt, or an answer without groups", () => {
    const watch = createGroupJoinWatch();
    watch.observe([group([], { leader: "Somebody Else" }), group([], { id: "g2" })], MINE);
    expect(watch.observe([group([member("New One")], { leader: "Somebody Else" }), group([member("My Alt")], { id: "g2" })], MINE)).toEqual([]);
    expect(watch.observe(undefined, MINE)).toEqual([]);
    expect(watch.observe([group([member("New One")], { leader: "Somebody Else" }), group([member("My Alt"), member("Real Join")], { id: "g2" })], MINE).map((row) => row.name)).toEqual(["Real Join"]);
  });
});

describe("the notification and the copied line", () => {
  const setup = (over: Record<string, unknown> = {}) => {
    const copy = vi.fn(), notify = vi.fn();
    const text = (key: string, ...values: string[]) => key.replace(/\{(\d)\}/g, (_all, index) => values[Number(index)] ?? "");
    return { copy, notify, run: createInviteHelper({ enabled: () => true, gameOpen: () => true, streaming: () => false, copy, notify, text, now: () => 1000, ...over }) };
  };
  const join = { groupId: "g1", title: "Scarlet Monastery", name: "Lebowski Dude", role: "healer", character: true };

  it("copies /invite and says who and as what, once even when two connections report it", () => {
    const { run, copy, notify } = setup();
    expect(run([join])).toBe(1);
    expect(run([join])).toBe(0);
    expect(copy).toHaveBeenCalledExactlyOnceWith("/invite Lebowski Dude");
    expect(notify.mock.calls[0]![0]).toMatchObject({ title: "Lebowski Dude joined your group as healer", line: "/invite Lebowski Dude" });
  });

  it("does nothing when switched off or while WoW is closed", () => {
    for (const over of [{ enabled: () => false }, { gameOpen: () => false }]) {
      const { run, copy, notify } = setup(over);
      expect(run([join])).toBe(0);
      expect(copy).not.toHaveBeenCalled();
      expect(notify).not.toHaveBeenCalled();
    }
  });

  it("hides the name in streamer mode and never copies a name the game would not take", () => {
    const hidden = setup({ streaming: () => true });
    hidden.run([join]);
    expect(hidden.notify.mock.calls[0]![0].title).toBe("A player joined your group");
    const discordOnly = setup();
    discordOnly.run([{ ...join, name: "xX_dude_Xx", character: false }]);
    expect(discordOnly.copy).not.toHaveBeenCalled();
    expect(inviteLine("Élo Dupré")).toBe("/invite Élo Dupré");
    for (const bad of ["Bad\n/quit", "x; /run", "", "A"]) expect(inviteLine(bad)).toBeNull();
  });
});

describe("wiring", () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  it("is packaged, switched in the window and translated", () => {
    expect(read("companion-app/package.json")).toContain('"group-joins.mjs"');
    expect(read("companion-app/main.cjs")).toMatch(/onGroupJoins: \(joins\) => inviteHelper\(\)\(joins\)/);
    expect(read("companion-app/renderer/main.html")).toContain('id="inviteHelper"');
    const fr = createRequire(import.meta.url)("../companion-app/locales/fr.json") as Record<string, string>;
    for (const role of ["tank", "healer", "damage"]) expect(fr[`{0} joined your group as ${role}`]).toBeTruthy();
  });
});
