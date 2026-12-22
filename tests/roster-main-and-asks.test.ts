import { describe, expect, it, vi } from "vitest";
import { effectiveMain, refreshDefaultMain } from "../src/services/character-main.js";
import { askOwners, answerAsk, ASK_NO, ASK_YES } from "../src/services/character-ask.js";
import { queueNamedClaim } from "../src/services/link-conflict-dm.js";

describe("a player's main (owner, 21 Dec 2026)", () => {
  const alt = { id: "low", name: "Lebowski", level: 11, isMain: true, mainChosenAt: null };
  const high = { id: "high", name: "Lebowski Holyroller", level: 55, isMain: false, mainChosenAt: null };
  it("is the highest level unless the player or an officer picked one", () => {
    expect(effectiveMain([alt, high])?.id).toBe("high");
    expect(effectiveMain([{ ...alt, mainChosenAt: new Date() }, high])?.id).toBe("low");
  });
  it("moves the default main to the highest level, never a picked one", async () => {
    const update = vi.fn(), updateMany = vi.fn();
    const db = (rows: unknown[]) => ({ character: { findMany: vi.fn(async () => rows), update, updateMany }, $transaction: vi.fn(async () => []) });
    expect(await refreshDefaultMain(db([alt, high]) as never, "g", "m")).toBe(true);
    expect(update).toHaveBeenCalledWith({ where: { id: "high" }, data: { isMain: true } });
    expect(await refreshDefaultMain(db([{ ...alt, mainChosenAt: new Date() }, high]) as never, "g", "m")).toBe(false);
    expect(await refreshDefaultMain(db([{ ...alt, isMain: false }, { ...high, isMain: true }]) as never, "g", "m")).toBe(false);
  });
});

describe("Is this your character?", () => {
  const row = { id: "u1", guildId: "g", name: "Xaldina Xaldin", displayName: "Xaldina Xaldin", realm: "WoW Forever", gameEdition: "forever", className: "Priest", level: 60 };
  it("asks once by DM and records the question before sending", async () => {
    const send = vi.fn(async () => ({}));
    const upsert = vi.fn(async () => ({}));
    const db = { guildSettings: { findUnique: vi.fn(async () => ({ language: "en" })) }, characterVerifyClaim: { upsert } };
    expect(await askOwners({ users: { send } } as never, db as never, "g", [{ memberId: "m", discordUserId: "d", row: row as never }])).toBe(1);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ status: "ASKED", memberId: "m" }), update: {} }));
    const message = (send.mock.calls[0] as unknown[])[1] as { content: string; components: unknown[] };
    expect(message.content).toMatch(/Is this your character\?[\s\S]*Xaldina Xaldin/);
    expect(message.components).toHaveLength(1);
  });
  it("Not mine records the player's no and links nothing", async () => {
    const upsert = vi.fn(async () => ({}));
    const db = { unclaimedCharacter: { findUnique: vi.fn(async () => row) }, guildSettings: { findUnique: vi.fn(async () => null) },
      member: { findFirst: vi.fn(async () => ({ id: "m" })) }, characterVerifyClaim: { upsert } };
    expect(await answerAsk(db as never, "d", `${ASK_NO}u1`)).toMatch(/not yours/);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ update: { status: "BLOCKED" } }));
  });
  it("a gone character answers plainly", async () => {
    const db = { unclaimedCharacter: { findUnique: vi.fn(async () => null) } };
    expect(await answerAsk(db as never, "d", `${ASK_YES}u1`)).toMatch(/already linked or is gone/);
  });
});

describe("naming a character someone else holds", () => {
  it("never switches it: one claim for the officers, once", async () => {
    const create = vi.fn(async () => ({}));
    let existing: unknown = null;
    const db = { character: { findFirst: vi.fn(async () => ({ memberId: "owner", linkEvidence: "companion" })) },
      characterLinkConflict: { findUnique: vi.fn(async () => existing), create } };
    expect(await queueNamedClaim(db as never, "g", "claimant", "c1")).toBe(true);
    expect(create).toHaveBeenCalledWith({ data: expect.objectContaining({ status: "CLAIMED", ownerMemberId: "owner", claimantMemberId: "claimant", ownerEvidence: "companion", claimantEvidence: "named" }) });
    existing = { id: "x" };
    expect(await queueNamedClaim(db as never, "g", "claimant", "c1")).toBe(false);
    const own = { ...db, character: { findFirst: vi.fn(async () => ({ memberId: "claimant", linkEvidence: null })) } };
    expect(await queueNamedClaim(own as never, "g", "claimant", "c1")).toBe(false);
  });
});
