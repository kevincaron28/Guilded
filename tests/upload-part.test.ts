import { describe, expect, it } from "vitest";
import { laterSplitPart, uploadPart } from "../src/services/upload-part.js";
import { acceptedParts, partOutcome, refusedSummary } from "../companion/upload-split.mjs";

const answer = (status: number, body: Record<string, unknown>) => ({ response: { status, ok: status >= 200 && status < 300 }, body });

describe("the bot's per-part answer (client audit 2 Dec 2026, finding 1)", () => {
  it("counts the split lists it read and gives a reason only when it did not accept", () => {
    expect(uploadPart({ dungeonRuns: [1, 2, 3], milestones: [], characters: [{}] }, true, "ignored")).toEqual({ part: { accepted: true, received: { dungeonRuns: 3, characters: 1 } } });
    expect(uploadPart({ dungeonRuns: [1] }, false, "Database busy")).toEqual({ part: { accepted: false, received: { dungeonRuns: 1 }, reason: "Database busy" } });
    expect(uploadPart(null, false).part).toEqual({ accepted: false, received: {} });
  });

  it("only part 2 and later of a split upload is kept in the apply lane", () => {
    expect(laterSplitPart("1/4")).toBe(false);
    expect(laterSplitPart("2/4")).toBe(true);
    expect(laterSplitPart(" 4/4 ")).toBe(true);
    expect(laterSplitPart("5/4")).toBe(false);
    expect(laterSplitPart(undefined)).toBe(false);
    expect(laterSplitPart("x")).toBe(false);
  });
});

describe("the companion reads each part's answer", () => {
  it("uses the part field when the bot sends one", () => {
    expect(partOutcome(answer(201, { importId: "a", part: { accepted: true, received: {} } }))).toMatchObject({ accepted: true, known: true });
    expect(partOutcome(answer(201, { importId: "a", applyError: "x", part: { accepted: false, received: {}, reason: "Run storage failed" } }))).toMatchObject({ accepted: false, known: true, reason: "Run storage failed", retryable: false });
    // A 409 for an export the bot already applied is accepted; one it could not apply is not.
    expect(partOutcome(answer(409, { importId: "a", status: "APPLIED", part: { accepted: true, received: {} } })).accepted).toBe(true);
  });

  it("reads an older bot's answer from its status, and an apply error or wrong server is never accepted", () => {
    expect(partOutcome(answer(201, { importId: "a", autoApplied: {} }))).toMatchObject({ accepted: true, known: false });
    expect(partOutcome(answer(201, { importId: "a", applyError: "Database busy" }))).toMatchObject({ accepted: false, reason: "Database busy" });
    expect(partOutcome(answer(200, { skipped: "wrong-server" })).accepted).toBe(false);
    expect(partOutcome(answer(413, { error: "too large" }))).toMatchObject({ accepted: false, reason: "too large", retryable: false });
    expect(partOutcome(answer(503, {}))).toMatchObject({ accepted: false, retryable: true });
    expect(partOutcome(answer(409, { error: "already received" })).accepted).toBe(false);
  });

  it("an older bot is all-or-nothing; a bot with per-part answers is per part", () => {
    const ok = { accepted: true, known: false, counts: { dungeonRuns: 400 } };
    const refused = { accepted: false, known: false, counts: { dungeonRuns: 200 } };
    expect(acceptedParts([ok, ok])).toHaveLength(2);
    expect(acceptedParts([ok, refused])).toEqual([]);
    const newOk = { ...ok, known: true };
    expect(acceptedParts([newOk, refused])).toEqual([newOk]);
    expect(refusedSummary([refused, refused])).toBe("400 dungeonRuns");
  });
});
