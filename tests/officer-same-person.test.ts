import { describe, expect, it, vi } from "vitest";
import { gameNamesOf, handleOfficerButton, handleOfficerSelect, type OfficerDeps } from "../src/commands/officer-tools.js";
import { withoutNamedDoubles } from "../src/services/calendar-sync.js";
import { officerId } from "../src/services/officer-buttons.js";
import { sameNamesFor, samePeopleOf } from "../src/services/raid-same-person.js";

// 14 Dec 2026, owner: "add to officer controls the same person option" (and keep the automatic first-name rule).
const raid = { id: "r1", guildId: "g1", title: "Raid", status: "PLANNED", scheduledAt: new Date(Date.now() + 86_400_000), signupsCloseAt: null,
  calendarUnlinked: ["Nekthrax Doomfist [WARRIOR] 👑", "Shapeshifter [DRUID]", "Shapeshifter [DRUID]?"] };

function interaction(customId: string, { officer = true, values = [] as string[] } = {}) {
  return {
    customId, values, replied: false, deferred: false, guild: { id: "d1", name: "Q", roles: { cache: new Map() } },
    member: { permissions: { has: () => officer }, roles: { cache: { some: () => false } } },
    user: { id: "u1" }, client: {},
    reply: vi.fn(async () => undefined), update: vi.fn(async () => undefined), deferUpdate: vi.fn(async () => undefined), editReply: vi.fn(async () => undefined)
  };
}

function setup(marks: { id: string; gameName: string; memberId: string; member: { displayName: string } }[] = []) {
  const db = {
    raid: { findFirst: vi.fn(async () => raid) },
    raidSignup: { findMany: vi.fn(async () => [{ memberId: "m-frank", characterName: null, member: { displayName: "Frank" } }]) },
    member: { findFirst: vi.fn(async ({ where }: { where: { id: string } }) => where.id === "m-frank" ? { id: "m-frank", displayName: "Frank" } : null) },
    raidSamePerson: {
      findMany: vi.fn(async () => marks), findFirst: vi.fn(async ({ where }: { where: { id: string } }) => marks.find(mark => mark.id === where.id) ?? null),
      upsert: vi.fn(async () => ({})), delete: vi.fn(async () => ({}))
    },
    auditLog: { create: vi.fn(async () => ({})) }
  };
  const deps: OfficerDeps = { db: db as never, guildIdFor: async () => "g1", languageFor: async () => "en", refreshRaid: vi.fn(async () => undefined), refreshCore: vi.fn(async () => undefined) };
  return { db, deps };
}

describe("same person on a raid post", () => {
  it("lists each in-game name once", () => {
    expect(gameNamesOf(raid.calendarUnlinked)).toEqual(["Nekthrax Doomfist", "Shapeshifter"]);
  });

  it("opens from the officer menu with the raid's in-game answers", async () => {
    const { deps } = setup();
    const click = interaction(officerId("raid", "r1", "same"));
    await handleOfficerButton(click as never, deps);
    const sent = (click.reply.mock.calls[0] as unknown as [{ content: string; components: { toJSON(): { components: { options: { value: string }[] }[] } }[] }])[0];
    expect(sent.content).toContain("Same person");
    expect(sent.components[0]!.toJSON().components[0]!.options.map(option => option.value)).toEqual(["Nekthrax Doomfist", "Shapeshifter"]);
  });

  it("refuses a member before reading anything", async () => {
    const { db, deps } = setup();
    const pick = interaction(`${officerId("raid", "r1", "same-m")}:Shapeshifter`, { officer: false, values: ["m-frank"] });
    await handleOfficerSelect(pick as never, deps);
    expect(db.raid.findFirst).not.toHaveBeenCalled();
    expect(db.raidSamePerson.upsert).not.toHaveBeenCalled();
  });

  it("asks which member, then saves the mark, audits it and redraws the post", async () => {
    const { db, deps } = setup();
    const first = interaction(officerId("raid", "r1", "same-g"), { values: ["Shapeshifter"] });
    await handleOfficerSelect(first as never, deps);
    const step = (first.update.mock.calls[0] as unknown as [{ components: { toJSON(): { components: { custom_id: string }[] } }[] }])[0];
    expect(step.components[0]!.toJSON().components[0]!.custom_id).toBe("offt:raid:r1:same-m:Shapeshifter");

    const second = interaction("offt:raid:r1:same-m:Shapeshifter", { values: ["m-frank"] });
    await handleOfficerSelect(second as never, deps);
    expect(db.raidSamePerson.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { guildId_gameKey: { guildId: "g1", gameKey: "shapeshifter" } },
      create: expect.objectContaining({ memberId: "m-frank", gameName: "Shapeshifter", createdBy: "u1" })
    }));
    expect(db.auditLog.create).toHaveBeenCalled();
    expect(deps.refreshRaid).toHaveBeenCalled();
  });

  it("undoes a mark", async () => {
    const { db, deps } = setup([{ id: "x1", gameName: "Shapeshifter", memberId: "m-frank", member: { displayName: "Frank" } }]);
    await handleOfficerSelect(interaction(officerId("raid", "r1", "same-x"), { values: ["x1"] }) as never, deps);
    expect(db.raidSamePerson.delete).toHaveBeenCalledWith({ where: { id: "x1" } });
  });

  it("the post leaves out a marked answer only while that member is signed up", async () => {
    const marks = await samePeopleOf({ raidSamePerson: { findMany: async () => [{ memberId: "m-frank", gameKey: "shapeshifter" }] } } as never, "g1");
    const signed = [{ memberId: "m-frank", status: "SIGNED_UP", characterName: "Frank", member: { displayName: "Frank", characters: [{}] } }];
    expect(withoutNamedDoubles(raid.calendarUnlinked, signed, sameNamesFor(marks, signed))).toEqual(["Nekthrax Doomfist [WARRIOR] 👑"]);
    const out = [{ ...signed[0]!, status: "CANCELLED" }];
    expect(withoutNamedDoubles(raid.calendarUnlinked, out, sameNamesFor(marks, out))).toEqual(raid.calendarUnlinked);
    // A server whose table can't be read (old fakes) has no marks.
    expect((await samePeopleOf({}, "g1")).size).toBe(0);
  });
});
