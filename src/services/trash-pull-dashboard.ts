import type { PrismaClient } from "../generated/prisma/client.js";
import { COUNTER_EVENTS, utcDay } from "./trash-pull-counter.js";

// Trash Pull's launch numbers on the owner's dashboard (Kevin, 25 December 2026: "Start all five"). The anonymous daily
// totals (trash-pull-counter.ts) go to the private dashboard once an hour. The bot sends them out, so no address here
// gives them away, and the key (OWNER_DASHBOARD_KEY) can write these counts and nothing else. Without a key nothing is sent.

const DASHBOARD_URL = "https://dashboard.kcaron.top/api/trash-pull";
export const DASHBOARD_EVERY_MS = 3_600_000;
const DAYS_SENT = 400;

export type DayCounts = Record<string, Record<string, number>>;

/** Every kept day's totals, oldest first: {"2027-01-07": {new: 12, open: 30}}. */
export async function readPlayCounts(prisma: PrismaClient, now = new Date()): Promise<DayCounts> {
  const since = utcDay(new Date(now.getTime() - DAYS_SENT * 86_400_000));
  const rows = await prisma.trashPullPlayCount.findMany({ where: { day: { gte: since }, event: { in: [...COUNTER_EVENTS] } }, orderBy: { day: "asc" } });
  const days: DayCounts = {};
  for (const row of rows) (days[row.day] ??= {})[row.event] = row.count;
  return days;
}

/** Sends the totals to the dashboard. False when no key is set; throws when the dashboard refuses or can't be reached. */
export async function sendPlayCounts(prisma: PrismaClient, key: string | undefined, fetcher: typeof fetch = fetch, now = new Date()): Promise<boolean> {
  if (!key) return false;
  const res = await fetcher(DASHBOARD_URL, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(20_000),
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ days: await readPlayCounts(prisma, now) })
  });
  if (!res.ok) throw new Error(`The dashboard refused Trash Pull's counts: HTTP ${res.status}`);
  return true;
}
