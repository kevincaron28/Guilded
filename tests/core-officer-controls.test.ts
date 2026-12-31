import { describe, expect, it, vi } from "vitest";
import { handleOfficerButton, handleOfficerModal, handleOfficerSelect, type OfficerDeps } from "../src/commands/officer-tools.js";
import { evaluateMinimums, minimumsText, parseMinimums } from "../src/services/core-minimums.js";
import { createApplicationService } from "../src/services/application.js";
import { officerId, officerModalId } from "../src/services/officer-buttons.js";
import { dpsGroupedLines } from "../src/services/raid-core.js";

// Officer controls on the core card and the raid signups (owner request, 21 December 2026).

const core = { id: "c1", guildId: "g1", name: "Pull Before Ready", schedule: null, lootRulesNote: null, officerRoleId: null, archivedAt: null as Date | null,
  applicationChannelId: null as string | null, applyMinLevel: null as number | null, applyMinItemLevel: null as number | null, applyNeedEnchants: false };
const raid = { id: "r1", guildId: "g1", title: "Barrow Deeps", status: "PLANNED", scheduledAt: new Date(Date.now() + 86_400_000), signupsCloseAt: null,
  description: null, tankLimit: null, healerLimit: null, dpsLimit: null, signupChannelId: null, open: false, createdBy: "someone", leaderMemberId: null as string | null };

function click(customId: string, officer: boolean, extra: Record<string, unknown> = {}) {
  return {
    customId, replied: false, deferred: false, guild: { id: "d1", name: "Q", roles: { cache: new Map() } },
    member: { permissions: { has: () => officer }, roles: { cache: { some: () => false } } },
    user: { id: "u1" }, client: {},
    reply: vi.fn(async () => undefined), update: vi.fn(async () => undefined), deferUpdate: vi.fn(async () => undefined),
    deferReply: vi.fn(async () => undefined), editReply: vi.fn(async () => undefined), showModal: vi.fn(async () => undefined), ...extra
  };
}

function setup(rows: { raid?: unknown; core?: unknown; signups?: unknown[] } = {}) {
  const db = {
    raid: { findFirst: vi.fn(async () => rows.raid ?? null), update: vi.fn(async () => ({})) },
    raidCore: { findFirst: vi.fn(async () => rows.core ?? null), update: vi.fn(async () => ({})) },
    raidSignup: { findMany: vi.fn(async () => rows.signups ?? []), findFirst: vi.fn(async () => (rows.signups ?? [])[0] ?? null) },
    member: { findFirst: vi.fn(async () => null) },
    auditLog: { create: vi.fn(async () => ({})) }
  };
  const deps: OfficerDeps = {
    db: db as never, guildIdFor: async () => "g1", languageFor: async () => "en",
    refreshRaid: vi.fn(async () => undefined), refreshCore: vi.fn(async () => undefined)
  };
  return { db, deps };
}

const customIds = (call: unknown) => ((call as [{ components: { toJSON(): { components: { custom_id: string }[] } }[] }])[0].components)
  .flatMap(row => row.toJSON().components.map(component => component.custom_id));

describe("core card Officer menu", () => {
  it("offers roster, players, raid dates, one-off raid and size, then the loot method, minimums and the details row", async () => {
    const { deps } = setup({ core });
    const menu = click(officerId("core", "c1", "menu"), true);
    await handleOfficerButton(menu as never, deps);
    expect(customIds(menu.reply.mock.calls[0])).toEqual([
      "offt:core:c1:roster", "offt:core:c1:players", "offt:core:c1:dates", "offt:core:c1:oneoff", "offt:core:c1:size",
      "offt:core:c1:loot", "offt:core:c1:minimums", "offt:core:c1:edit", "offt:core:c1:appchan", "offt:core:c1:back", "offt:core:c1:archive"]);
  });

  it("does not keep a loot method typed as an extra rule, and answers with the button that sets it", async () => {
    const { db, deps } = setup({ core });
    const save = async (loot: string) => {
      const values: Record<string, string> = { name: core.name, schedule: "", loot, officer: "" };
      const modal = { ...click(officerModalId("core", "c1"), true), fields: { getTextInputValue: (id: string) => values[id] ?? "" } };
      await handleOfficerModal(modal as never, deps);
      return modal.editReply.mock.calls.at(-1) as unknown as [{ content: string; components?: unknown[] }];
    };
    const [typed] = await save("MS>OS +1");
    expect(db.raidCore.update).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ lootRulesNote: null }) }));
    expect(typed.content).toContain("is a loot method");
    expect(customIds([typed])).toEqual(["offt:core:c1:loot"]);
    const [extra] = await save("Tier tokens go to raiders first");
    expect(db.raidCore.update).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ lootRulesNote: "Tier tokens go to raiders first" }) }));
    expect(extra.components).toBeUndefined();
  });

  it("an archived core only offers its details row", async () => {
    const { deps } = setup({ core: { ...core, archivedAt: new Date() } });
    const menu = click(officerId("core", "c1", "menu"), true);
    await handleOfficerButton(menu as never, deps);
    expect(customIds(menu.reply.mock.calls[0])).toEqual(["offt:core:c1:edit", "offt:core:c1:appchan", "offt:core:c1:unarchive"]);
  });

  it("refuses a plain member for every new action before reading the database", async () => {
    for (const action of ["roster", "dates", "size", "oneoff", "minimums", "back"] as const) {
      const { db, deps } = setup({ core });
      const member = click(officerId("core", "c1", action), false);
      await handleOfficerButton(member as never, deps);
      expect(member.reply).toHaveBeenCalledWith(expect.objectContaining({ flags: 64 }));
      expect(db.raidCore.findFirst).not.toHaveBeenCalled();
    }
  });

  it("saves the minimums form with an audit entry and refreshes the card", async () => {
    const { db, deps } = setup({ core });
    const values: Record<string, string> = { level: "60", itemLevel: "", enchants: "yes" };
    const form = click(officerModalId("core", "c1", "minimums"), true, { fields: { getTextInputValue: (key: string) => values[key] ?? "" } });
    await handleOfficerModal(form as never, deps);
    expect(db.raidCore.update).toHaveBeenCalledWith({ where: { id: "c1" }, data: { applyMinLevel: 60, applyMinItemLevel: null, applyNeedEnchants: true } });
    expect(db.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action: "CORE_OFFICER", metadata: expect.objectContaining({ change: "minimums" }) }) });
    expect(deps.refreshCore).toHaveBeenCalled();
  });
});

describe("raid Signups control", () => {
  it("lists the players in the raid first, then tentative, then the waitlist", async () => {
    const signups = [
      { memberId: "m3", role: "DPS", status: "WAITLISTED", characterName: null, member: { displayName: "Waiting" } },
      { memberId: "m1", role: "TANK", status: "SIGNED_UP", characterName: "Lebowski", member: { displayName: "Kev" } },
      { memberId: "m2", role: "HEALER", status: "MAYBE", characterName: null, member: { displayName: "Maybe" } }];
    const { deps } = setup({ raid, signups });
    const open = click(officerId("raid", "r1", "sig"), true);
    await handleOfficerButton(open as never, deps);
    const options = ((open.reply.mock.calls[0] as unknown as [{ components: { toJSON(): { components: { options: { value: string }[] }[] } }[] }])[0]
      .components[0]!.toJSON().components[0]!.options).map(option => option.value);
    expect(options).toEqual(["m1", "m2", "m3"]);
  });

  it("answers the leader who posted an open raid, but not for other officer actions", async () => {
    const mine = setup({ raid: { ...raid, open: true, createdBy: "u1" } });
    const sig = click(officerId("raid", "r1", "sig"), false);
    await handleOfficerButton(sig as never, mine.deps);
    expect(sig.reply).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("nobody is signed up") }));
    const lock = click(officerId("raid", "r1", "lock"), false);
    await handleOfficerButton(lock as never, mine.deps);
    expect(mine.db.raid.update).not.toHaveBeenCalled();
    const theirs = setup({ raid: { ...raid, open: true, createdBy: "someone" } });
    const denied = click(officerId("raid", "r1", "sig"), false);
    await handleOfficerButton(denied as never, theirs.deps);
    expect(denied.reply).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("Officer") }));
  });

  it("picking a player offers move up, bench and remove, with the member id on each", async () => {
    const signup = { memberId: "m1", role: "DPS", status: "SIGNED_UP", characterName: null, member: { displayName: "Kev" } };
    const { deps } = setup({ raid, signups: [signup] });
    const pickPlayer = click(officerId("raid", "r1", "sig-p"), true, { values: ["m1"] });
    await handleOfficerSelect(pickPlayer as never, deps);
    expect(customIds(pickPlayer.update.mock.calls[0])).toEqual(["offt:raid:r1:sig-up:m1", "offt:raid:r1:sig-bench:m1", "offt:raid:r1:sig-out:m1"]);
  });
});

describe("application minimums", () => {
  const now = new Date("2026-12-21T12:00:00Z");
  const fresh = (itemLevel: number | null, codes: string[] = []) => [{ itemLevel, inspectedAt: new Date(now.getTime() - 3_600_000), findings: codes.map(code => ({ code })) }];
  const minimums = { applyMinLevel: 60, applyMinItemLevel: 55, applyNeedEnchants: true };

  it("refuses a known shortfall and lists each minimum for the card", () => {
    const check = evaluateMinimums(minimums, { name: "Xaldin", level: 36, readinessSnapshots: fresh(40, ["MISSING_ENCHANTS"]) }, "en", now);
    expect(check.failures).toEqual(["level 36 (minimum 60)", "item level 40 (minimum 55)", "missing enchants"]);
    expect(check.lines).toEqual(["❌ Level 60+: 36", "❌ ilvl 55+: 40", "❌ Enchants: missing"]);
  });

  it("lets unknown data through, marked ❔ (no level, or a gear check older than a day)", () => {
    const old = [{ itemLevel: 70, inspectedAt: new Date(now.getTime() - 3 * 86_400_000), findings: [] }];
    const check = evaluateMinimums(minimums, { name: "Xaldina", level: null, readinessSnapshots: old }, "en", now);
    expect(check.failures).toEqual([]);
    expect(check.lines.every(line => line.startsWith("❔"))).toBe(true);
    expect(evaluateMinimums(minimums, null, "en", now).failures).toEqual([]);
  });

  it("passes a character that meets them", () => {
    const check = evaluateMinimums(minimums, { name: "Xaldina", level: 60, readinessSnapshots: fresh(58.6) }, "en", now);
    expect(check).toEqual({ failures: [], lines: ["✅ Level 60+: 60", "✅ ilvl 55+: 58", "✅ Enchants"] });
  });

  it("reads the officers' form, blank meaning none", () => {
    expect(parseMinimums({ level: "", itemLevel: " 55 ", enchants: "non" }, "fr")).toEqual({ applyMinLevel: null, applyMinItemLevel: 55, applyNeedEnchants: false });
    expect(() => parseMinimums({ level: "sixty", itemLevel: "", enchants: "" }, "en")).toThrow(/whole number/);
    expect(() => parseMinimums({ level: "", itemLevel: "", enchants: "maybe" }, "en")).toThrow(/yes or no/);
    expect(minimumsText({ applyMinLevel: null, applyMinItemLevel: null, applyNeedEnchants: false }, "en")).toBe("none");
    expect(minimumsText(minimums, "fr")).toBe("niveau 60 · ilvl 55 · enchantements");
  });

  function applicationDb(character: unknown) {
    const created = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: "a1", ...data, core: { name: "Pull Before Ready" } }));
    const db = {
      guildSettings: { findUnique: vi.fn(async () => ({ characterSignups: false, language: "en" })) },
      raidCore: { findFirst: vi.fn(async ({ where }: { where: { archivedAt?: unknown } }) => where.archivedAt ? null : { name: "Pull Before Ready", applyMinLevel: 60, applyMinItemLevel: null, applyNeedEnchants: false }) },
      character: { findFirst: vi.fn(async () => null), findMany: vi.fn(async () => character ? [character] : []) },
      application: { create: created }
    };
    return { db, created };
  }
  const input = { guildId: "g1", memberId: "m1", character: "Xaldin-WoW Forever", className: "Hunter", spec: "Beast Mastery", experience: "Lots", availability: "Mon", coreId: "c1", role: "DPS" as const };

  it("the application service refuses a character known to be under the level", async () => {
    const { db, created } = applicationDb({ name: "Xaldin", level: 36, readinessSnapshots: [] });
    await expect(createApplicationService(db as never).create(input)).rejects.toThrow(/level 36 \(minimum 60\)/);
    expect(created).not.toHaveBeenCalled();
  });

  it("stores the check on an application that passes", async () => {
    const { db, created } = applicationDb(null);
    await createApplicationService(db as never).create(input);
    expect(created).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ requirementCheck: "❔ Level 60+: not known" }) }));
  });
});

describe("melee and ranged on the core roster", () => {
  const spot = (name: string, className: string, spec: string | null) =>
    ({ role: "DPS" as const, bench: false, member: { displayName: name }, character: { name, className, spec } as never });
  it("groups DPS under Melee, Ranged and Spec not known", () => {
    const lines = dpsGroupedLines([spot("Rogy", "Rogue", "Combat"), spot("Xaldin", "Hunter", "Marksmanship"), spot("Bolt", "Mage", "Frost"), spot("Leaf", "Druid", null)],
      entry => entry.member.displayName, "en");
    expect(lines).toEqual(["**⚔️ Melee (1)**", "Rogy", "**🏹 Ranged (2)**", "Bolt", "Xaldin", "**❔ Spec not known (1)**", "Leaf"]);
  });
  it("keeps a plain list when no spec is known at all", () => {
    expect(dpsGroupedLines([spot("B", "Druid", null), spot("A", "Shaman", null)], entry => entry.member.displayName, "en")).toEqual(["A", "B"]);
  });
});
