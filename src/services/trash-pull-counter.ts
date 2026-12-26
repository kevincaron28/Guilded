import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client.js";
import { windowLimiter } from "./companion-device.js";

// POST /api/v1/trashpull/count (Trash Pull 1.1, Kevin 22 December 2026: "Add the counter"): anonymous play counts, so we can
// see where new players stop. The phone sends only event names and how many times each happened since its last send: no
// account id, no device id, no name. The server adds them to that UTC day's totals and keeps nothing else (not the network
// address either: it is used only for the rate limit, in memory). The player turns it off in the game's Settings.
// The owner reads the totals on the private dashboard (trash-pull-dashboard.ts).

const ROAD = [1, 2, 3, 4, 5, 6, 7, 8] as const;

/** The only events the server counts. */
export const COUNTER_EVENTS = [
  "new", "open", "d1", "d7",
  "camp_start", "camp_win", "camp_loss", "camp_first_win",
  "coop_start", "coop_end", "crypt_end", "remind_on",
  // after 1.3.2: a normal fight won or lost in each zone of the road, to see where players get stuck
  ...ROAD.map((z) => `camp_win_z${z}` as const), ...ROAD.map((z) => `camp_loss_z${z}` as const)
] as const;
export type CounterEvent = (typeof COUNTER_EVENTS)[number];
/** At most this many of one event in one send (a phone that was offline for days sends its queue at once). */
export const MAX_PER_EVENT = 200;
export const COUNTS_PER_NETWORK_PER_HOUR = 30;
export const allowCount = windowLimiter(COUNTS_PER_NETWORK_PER_HOUR, 3_600_000);

const schema = z.object({ counts: z.record(z.string(), z.number().int().min(1).max(MAX_PER_EVENT)) });

/** The known events of a send and their sizes; null when the body is not a send at all. Unknown events are dropped. */
export function parseCounts(body: unknown): Partial<Record<CounterEvent, number>> | null {
  const parsed = schema.safeParse(body);
  if (!parsed.success) return null;
  const out: Partial<Record<CounterEvent, number>> = {};
  for (const event of COUNTER_EVENTS) { const n = parsed.data.counts[event]; if (n) out[event] = n; }
  return out;
}

export const utcDay = (now: Date): string => now.toISOString().slice(0, 10);

export async function addCounts(prisma: PrismaClient, counts: Partial<Record<CounterEvent, number>>, now = new Date()): Promise<void> {
  const day = utcDay(now);
  for (const [event, n] of Object.entries(counts)) {
    if (!n) continue;
    await prisma.trashPullPlayCount.upsert({ where: { day_event: { day, event } }, create: { day, event, count: n }, update: { count: { increment: n } } });
  }
}
