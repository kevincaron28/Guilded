import { describe, expect, it } from "vitest";
import { TARGETS, goblinProblem, healthProblem, watch } from "../scripts/external-uptime.mjs";

const now = Date.parse("2026-12-03T12:00:00Z");
const hoursAgo = (hours: number) => now / 1000 - hours * 3600;
const status = (prices: number, ok = prices, failedRuns = 0) =>
  JSON.stringify({ v: 1, prices, indexes: { ok, failedRuns }, recaps: { ok: prices, failedRuns: 0 } });

describe("external uptime check", () => {
  it("reads the bot's health answer, and judges the backup time only once it is published", () => {
    expect(healthProblem('{"ok":true,"database":"ok"}', now)).toBeNull();
    expect(healthProblem('{"ok":false,"database":"unavailable"}', now)).toBe("database unavailable");
    expect(healthProblem("<html>", now)).toBe("not ok");
    expect(healthProblem('{"ok":true,"backupAt":"2026-12-03T03:49:00Z"}', now)).toBeNull();
    expect(healthProblem('{"ok":true,"backupAt":"2026-12-01T03:49:00Z"}', now)).toContain("56 hours old");
  });

  it("finds stale prices and stalled indexes in status.json", () => {
    expect(goblinProblem(status(hoursAgo(1)), now)).toBeNull();
    expect(goblinProblem(status(hoursAgo(13)), now)).toBe("prices are 13 hours old");
    expect(goblinProblem(status(hoursAgo(1), hoursAgo(1), 2), now)).toBe("indexes failed 2 runs in a row");
    expect(goblinProblem(status(hoursAgo(1), hoursAgo(5)), now)).toBe("indexes are behind the prices");
    expect(goblinProblem("404: Not Found", now)).toBe("status.json cannot be read");
    const withRun = (run: number) => JSON.stringify({ ...JSON.parse(status(hoursAgo(1))), run });
    expect(goblinProblem(withRun(hoursAgo(1)), now)).toBeNull();
    expect(goblinProblem(withRun(hoursAgo(4)), now)).toBe("no collector run for 4 hours");
  });

  it("judges a recap backlog like Trading-Wow's watchdog, not by recaps.ok", () => {
    const prices = hoursAgo(1);
    const withRecaps = (recaps: object) => JSON.stringify({ v: 1, prices, indexes: { ok: prices, failedRuns: 0 }, recaps });
    // 7 Dec 2026 15:30 UTC: a backlog still being built after a refresh, ok 5 hours behind, progress every run.
    expect(goblinProblem(withRecaps({ ok: hoursAgo(6), failedRuns: 0, pending: 4, oldestDue: hoursAgo(6), ran: prices }), now)).toBeNull();
    expect(goblinProblem(withRecaps({ ok: hoursAgo(6), failedRuns: 2, pending: 4, oldestDue: hoursAgo(6), ran: prices }), now))
      .toBe("recaps made no progress 2 runs in a row (4 houses pending)");
    expect(goblinProblem(withRecaps({ ok: hoursAgo(60), failedRuns: 0, pending: 3, oldestDue: hoursAgo(50), ran: prices }), now))
      .toBe("recaps backlog: 3 houses pending, the oldest due 49 hours ago");
    expect(goblinProblem(withRecaps({ ok: hoursAgo(5), failedRuns: 0, pending: 0, oldestDue: null, ran: hoursAgo(5) }), now))
      .toBe("recaps have not run for 4 hours");
    // Before 3 Dec 2026 (no `ran`): the old rule.
    expect(goblinProblem(withRecaps({ ok: hoursAgo(5), failedRuns: 0 }), now)).toBe("recaps are behind the prices");
  });

  it("keeps checking every 10 minutes and stops at the first failure that survives three tries", async () => {
    let clock = now, visits = 0;
    const fetch = async () => {
      visits++;
      // The second round's single failure is retried; from the third round the page stays down.
      const up = visits !== 2 && visits < 4;
      return new Response(up ? "fine" : "bad gateway", { status: up ? 200 : 502 });
    };
    const checks = [{ name: "page", url: "https://example.invalid/", problem: () => null }];
    const failed = await watch(checks, {
      watchMinutes: 60, fetch, now: () => clock, log: () => {},
      sleep: async (ms: number) => { clock += ms; }
    });
    expect(failed).toEqual(["page: HTTP 502"]);
    expect(visits).toBe(6);
    expect(clock - now).toBe(2 * 600_000 + 3 * 20_000);
  });

  it("checks once when no watch time is given", async () => {
    let visits = 0;
    const failed = await watch(TARGETS.goblin, {
      fetch: async () => { visits++; return new Response(status(hoursAgo(1))); },
      now: () => now, log: () => {}, sleep: async () => {}
    });
    expect(failed).toEqual([]);
    expect(visits).toBe(1);
  });
});
