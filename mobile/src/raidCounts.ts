import { t, type Lang } from "./i18n";

// The roster and role counts shown under every listed raid (mobile audit, 3 December 2026): before, only the next raid
// showed who was signed up. The bot already sends each nearby raid's sign-ups to the companion (raids[].signups, the
// nearest 8 bot raids, at most 40 rows each); the phone counts them. No line when the bot sent none (a Discord event,
// a raid further out, or an older bot).

/** One sign-up row as the bot sends it for the addon's Signups page: role T/H/D, status S (signed up), M (maybe), W (waitlist). */
/** `kind`: M (melee) or R (ranged) for a DPS row whose class or spec the bot knows (7 Dec 2026; older bots leave it out). */
/** `className` the class file name ("MAGE") when the bot sent one; `game` (12 Dec 2026) an in-game answer of a character linked to nobody,
 *  which the bot sends with `at: 0` (calendar-sync.ts withGameRows). */
export interface RaidSignupRow { name: string; role: "T" | "H" | "D"; status: "S" | "M" | "W"; kind?: "M" | "R"; className?: string; game?: true }

export interface RaidCounts { signed: number; tanks: number; healers: number; dps: number; melee: number; ranged: number; maybe: number; waitlist: number; capped: boolean }

/** The bot's cap on rows per raid (calendar-sync.ts): a full list may hold more answers than were sent. */
export const SIGNUP_ROW_CAP = 40;

/** Rows the bot sent for one raid, or null when there are none to show. */
export function parseSignupRows(value: unknown): RaidSignupRow[] | null {
  if (!Array.isArray(value)) return null;
  const rows = value.flatMap((entry): RaidSignupRow[] => {
    if (entry === null || typeof entry !== "object") return [];
    const row = entry as Record<string, unknown>;
    const name = typeof row.name === "string" ? row.name.trim().slice(0, 40) : "";
    const role = row.role === "T" || row.role === "H" || row.role === "D" ? row.role : null;
    const status = row.status === "S" || row.status === "M" || row.status === "W" ? row.status : null;
    const kind = role === "D" && (row.kind === "M" || row.kind === "R") ? row.kind : null;
    const className = typeof row.class === "string" ? row.class.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 20) : "";
    const game = row.at === 0 || row.game === true;
    return name && role && status ? [{ name, role, status, ...(kind ? { kind } : {}), ...(className ? { className } : {}), ...(game ? { game: true as const } : {}) }] : [];
  });
  return rows.length ? rows.slice(0, SIGNUP_ROW_CAP) : null;
}

export function countSignups(rows: readonly RaidSignupRow[]): RaidCounts {
  const counts: RaidCounts = { signed: 0, tanks: 0, healers: 0, dps: 0, melee: 0, ranged: 0, maybe: 0, waitlist: 0, capped: rows.length >= SIGNUP_ROW_CAP };
  for (const row of rows) {
    if (row.status === "M") counts.maybe += 1;
    else if (row.status === "W") counts.waitlist += 1;
    else {
      counts.signed += 1;
      if (row.role === "T") counts.tanks += 1;
      else if (row.role === "H") counts.healers += 1;
      else {
        counts.dps += 1;
        if (row.kind === "M") counts.melee += 1;
        else if (row.kind === "R") counts.ranged += 1;
      }
    }
  }
  return counts;
}

/** The next raid's players (role TANK/HEALER/DPS, all signed up) and maybes, counted the same way. */
export function countPlayers(players: readonly { role: string }[], maybe: readonly string[]): RaidCounts {
  const letter = (role: string): "T" | "H" | "D" => role === "TANK" ? "T" : role === "HEALER" ? "H" : "D";
  const counts = countSignups(players.map((player) => ({ name: "-", role: letter(player.role), status: "S" as const })));
  return { ...counts, maybe: maybe.length, capped: false };
}

/** "Signed up 12 · Tanks 2 · Healers 3 · DPS 7 (4 melee, 3 ranged) · Maybe 2", with "40+" when the bot's row cap was reached. */
export function countsLine(counts: RaidCounts, lang: Lang): string {
  const plus = counts.capped ? "+" : "";
  const parts = [
    t(lang, "countSigned", { count: `${counts.signed}${plus}` }),
    t(lang, "countTanks", { count: counts.tanks }),
    t(lang, "countHealers", { count: counts.healers }),
    // DPS split into melee and ranged once any DPS player's class or spec tells, as on the Discord post.
    counts.melee + counts.ranged > 0 ? t(lang, "countDpsSplit", { count: counts.dps, melee: counts.melee, ranged: counts.ranged }) : t(lang, "countDps", { count: counts.dps })
  ];
  if (counts.maybe) parts.push(t(lang, "countMaybe", { count: counts.maybe }));
  if (counts.waitlist) parts.push(t(lang, "countWaitlist", { count: counts.waitlist }));
  return parts.join(" · ");
}
