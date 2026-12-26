import { describe, expect, it, vi } from "vitest";
import { readPlayCounts, sendPlayCounts } from "../src/services/trash-pull-dashboard.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";

const rows = [{ day: "2027-01-07", event: "new", count: 12 }, { day: "2027-01-07", event: "open", count: 30 }, { day: "2027-01-08", event: "d1", count: 4 }];
const now = new Date("2027-01-08T15:00:00Z"), key = "a".repeat(64);
const fake = () => { const findMany = vi.fn(async () => rows); return { findMany, prisma: { trashPullPlayCount: { findMany } } as unknown as PrismaClient }; };

describe("Trash Pull counts on the owner's dashboard", () => {
  it("groups the totals by day and asks only for known events", async () => {
    const { prisma, findMany } = fake();
    expect(await readPlayCounts(prisma, now)).toEqual({ "2027-01-07": { new: 12, open: 30 }, "2027-01-08": { d1: 4 } });
    expect(findMany).toHaveBeenCalledWith({ where: { day: { gte: "2025-12-04" }, event: { in: expect.arrayContaining(["new", "d1", "d7", "camp_loss"]) } }, orderBy: { day: "asc" } });
  });

  it("sends day totals and nothing else, with its own key", async () => {
    const fetcher = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response("{\"ok\":true}"));
    expect(await sendPlayCounts(fake().prisma, key, fetcher as typeof fetch, now)).toBe(true);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe("https://dashboard.kcaron.top/api/trash-pull");
    expect(init!.headers).toMatchObject({ authorization: `Bearer ${key}` });
    expect(JSON.parse(String(init!.body))).toEqual({ days: { "2027-01-07": { new: 12, open: 30 }, "2027-01-08": { d1: 4 } } });
  });

  it("does nothing without a key, and says when the dashboard refuses, without the key in the message", async () => {
    const { prisma, findMany } = fake(), fetcher = vi.fn(async () => new Response("", { status: 401 }));
    expect(await sendPlayCounts(prisma, undefined, fetcher as unknown as typeof fetch)).toBe(false);
    expect(fetcher).not.toHaveBeenCalled(); expect(findMany).not.toHaveBeenCalled();
    await expect(sendPlayCounts(prisma, key, fetcher as unknown as typeof fetch, now)).rejects.toThrow(/^The dashboard refused Trash Pull's counts: HTTP 401$/);
  });
});
