import { describe, expect, it } from "vitest";
import { ApiError, type Grant } from "./api";
import { POLL_MS, POLL_RETRY_MAX_MS, pollRefused, pollStep } from "./signInPoll";

const grant: Grant = { companionCredential: "a".repeat(43), guildDiscordId: "123456", guildName: "Northwind", gameEdition: null, personal: false };
const later = new Date(10_000).toISOString();
const fail = (status: number) => async (): Promise<"pending"> => { throw new ApiError("no", status); };

describe("waiting for a Discord sign-in", () => {
  it("keeps waiting through no network, a timeout, a busy or a broken server, slowing down", async () => {
    for (const status of [0, 408, 429, 500, 502, 503, 200]) {
      expect(await pollStep(fail(status), later, 0, 0)).toEqual({ kind: "wait", delayMs: POLL_MS, failures: 1 });
    }
    expect(await pollStep(async () => { throw new TypeError("Network request failed"); }, later, 1, 0)).toEqual({ kind: "wait", delayMs: 2 * POLL_MS, failures: 2 });
    expect(await pollStep(fail(0), later, 50, 0)).toEqual({ kind: "wait", delayMs: POLL_RETRY_MAX_MS, failures: 51 });
  });
  it("ends on expiry or a definite refusal only", async () => {
    expect((await pollStep(fail(410), later, 3, 0)).kind).toBe("refused");
    expect(pollRefused(new ApiError("no", 403))).toBe(true);
    expect((await pollStep(async () => "pending", later, 0, 10_000)).kind).toBe("expired");
  });
  it("resets after an answer and hands over the grant", async () => {
    expect(await pollStep(async () => "pending", later, 4, 0)).toEqual({ kind: "wait", delayMs: POLL_MS, failures: 0 });
    expect(await pollStep(async () => grant, later, 0, 0)).toEqual({ kind: "granted", grant });
  });
});
