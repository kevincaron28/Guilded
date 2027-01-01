import type { PrismaClient } from "../generated/prisma/client.js";
import { benchRotation } from "./bench-rotation.js";
import { addonSignupRows, type AddonRaidSignup } from "./signup-answers.js";

// The fair bench in game (ROADMAP NV4, 31 December 2026): who of a core raid's sign-ups sat out lately, for an officer's addon while
// they fill the raid (Modules/FairBench.lua). The same count as the raid plan on the website (raid-planning.ts, bench-rotation.ts): the
// last eight finished raids of the same core, and only what the attendance says: a raider marked BENCHED sat out. Absence, missing
// attendance, points and performance never count.
//   * Officers' feeds only. Advice only: nothing is changed, posted or sent, and nobody is put on or off a raid by it.

const WINDOW_BEFORE_MS = 3 * 3_600_000;
const WINDOW_AFTER_MS = 14 * 86_400_000;
const RAIDS = 4, HISTORY = 8, PLAYERS = 20;

export interface AddonBenchRow {
  name: string; role: AddonRaidSignup["role"]; class: string;
  /** Raids sat out, of the raids with attendance recorded for this raider. */
  benches: number; recorded: number;
  /** On this raid's waitlist now: about to sit out again. */
  waiting: boolean;
}
export interface AddonBenchRaid {
  id: string; title: string; at: string;
  /** Finished raids of this core that were looked at. */
  nights: number;
  /** Sign-ups and waitlist together, and the places (0: no limit), by role. */
  signed: Record<"T" | "H" | "D", number>; places: Record<"T" | "H" | "D", number>;
  /** Only raiders who sat out at least once, the most often first, then in sign-up order. */
  players: AddonBenchRow[];
}

type Db = Pick<PrismaClient, "raid">;

/** The next core raids that have a history, nearest first; null when there is none (or it could not be read). Never throws. */
export async function fairBenchForAddon(db: Db, guildId: string, now = new Date()): Promise<AddonBenchRaid[] | null> {
  try {
    const raids = await db.raid.findMany({
      where: { guildId, isTest: false, coreId: { not: null }, status: { in: ["PLANNED", "ACTIVE"] },
        scheduledAt: { gte: new Date(now.getTime() - WINDOW_BEFORE_MS), lte: new Date(now.getTime() + WINDOW_AFTER_MS) } },
      orderBy: { scheduledAt: "asc" }, take: RAIDS,
      select: { id: true, title: true, scheduledAt: true, coreId: true, tankLimit: true, healerLimit: true, dpsLimit: true,
        signups: { where: { member: { guildId, status: "ACTIVE", isTest: false }, status: { in: ["SIGNED_UP", "WAITLISTED"] } }, orderBy: { signedUpAt: "asc" }, take: 80, select: {
          memberId: true, role: true, status: true, signedUpAt: true, characterName: true, spec: true,
          character: { select: { name: true, className: true } },
          member: { select: { displayName: true, characters: { where: { isMain: true }, take: 1, select: { name: true, className: true } } } }
        } } }
    });
    const found = await Promise.all(raids.filter((raid) => raid.signups.length).map(async (raid): Promise<AddonBenchRaid | null> => {
      const history = await db.raid.findMany({
        where: { guildId, coreId: raid.coreId, isTest: false, status: "COMPLETED", scheduledAt: { lt: raid.scheduledAt } },
        orderBy: { scheduledAt: "desc" }, take: HISTORY,
        select: { attendance: { where: { memberId: { in: raid.signups.map((signup) => signup.memberId) } }, select: { memberId: true, status: true } } }
      });
      if (!history.length) return null;
      const places = { TANK: raid.tankLimit, HEALER: raid.healerLimit, DPS: raid.dpsLimit };
      const roles = benchRotation(raid.signups.map((signup) => ({ ...signup, name: signup.member.displayName })), history, places);
      const count = (role: string) => roles.find((entry) => entry.role === role)?.rows.length ?? 0;
      // The name the officer sees in game, as on the addon's Raid sign-up page.
      const shown = new Map(raid.signups.map((signup) => [signup.memberId, addonSignupRows([signup])[0]]));
      const players = roles.flatMap((entry) => entry.rows).filter((row) => row.benches > 0)
        .sort((a, b) => b.benches - a.benches || a.signedUpAt.getTime() - b.signedUpAt.getTime())
        .flatMap((row): AddonBenchRow[] => {
          const seen = shown.get(row.memberId);
          return seen ? [{ name: seen.name, role: seen.role, class: seen.class, benches: row.benches, recorded: row.recorded, waiting: row.status === "WAITLISTED" }] : [];
        }).slice(0, PLAYERS);
      return { id: raid.id, title: raid.title.slice(0, 60), at: raid.scheduledAt.toISOString(), nights: history.length,
        signed: { T: count("TANK"), H: count("HEALER"), D: count("DPS") },
        places: { T: places.TANK ?? 0, H: places.HEALER ?? 0, D: places.DPS ?? 0 }, players };
    }));
    const rows = found.filter((raid) => raid !== null);
    return rows.length ? rows : null;
  } catch (error) {
    console.warn("Fair bench for the addon unavailable:", error instanceof Error ? error.message : String(error));
    return null;
  }
}
