import type { PrismaClient } from "../generated/prisma/client.js";

// LATE counts as half credit, BENCHED (asked to sit out) as full credit, ABSENT as none.
// One percentage everywhere (officers' season sheet, "My raid record" on the phone, /character who, the EPGP leaderboard):
// over the raids where somebody recorded this member. A raid of another core, or one nobody recorded them in, is never a miss.
const CREDIT: Record<string, number> = { PRESENT: 1, LATE: 0.5, BENCHED: 1 };

export function attendanceRate(statuses: readonly string[], totalRaids: number): number {
  if (totalRaids <= 0) return 0;
  const credit = statuses.reduce((sum, status) => sum + (CREDIT[status] ?? 0), 0);
  return Math.min(1, credit / totalRaids);
}

// Displayed ranking only - never written to the EPGP ledger. Transparent on
// purpose: priority ratio scaled by recent attendance, nothing hidden.
export function meritScore(pr: number, rate: number): number {
  return pr * rate;
}

/** rate: 0 to 1 over `raids`, the number of raids that member was recorded in. */
export interface AttendanceRate { rate: number; raids: number }

export function createMeritService(database: PrismaClient) {
  return {
    async getAttendanceRates(guildId: string, days = 30, now = new Date()): Promise<Map<string, AttendanceRate>> {
      const since = new Date(now.getTime() - days * 86_400_000);
      const completed = await database.raid.findMany({
        where: { guildId, status: "COMPLETED", isTest: false, endedAt: { gte: since } },
        select: { id: true, open: true }
      });
      // Open raids are run by members: the ones somebody skipped must not lower their loot priority. A guild that runs nothing else keeps them.
      const own = completed.filter((raid) => !raid.open);
      const raids = own.length ? own : completed;
      const rates = new Map<string, AttendanceRate>();
      if (raids.length === 0) return rates;
      const rows = await database.raidAttendance.findMany({
        where: { raidId: { in: raids.map((raid) => raid.id) } },
        select: { memberId: true, status: true }
      });
      const byMember = new Map<string, string[]>();
      for (const row of rows) {
        byMember.set(row.memberId, [...(byMember.get(row.memberId) ?? []), row.status]);
      }
      for (const [memberId, statuses] of byMember) rates.set(memberId, { rate: attendanceRate(statuses, statuses.length), raids: statuses.length });
      return rates;
    }
  };
}
