// The world board of the day (Trash Pull phase 2): today's best finished runs across every guild that shows its runs in
// public, served by the bot at /leaderboards/daily-run.json (src/services/daily-run.ts, publicDailyWorld). Public and
// read without a sign-in, so a player with no guild still sees who leads today's crypt.
import { ENGINE_VERSION } from "../play/engine";

export interface WorldRow { name: string; guild: string; score: number; won: boolean; hero: string; seconds: number; kills: number }
export interface WorldView { day: string; nextDayAt: string | null; engineVersion: number; rows: WorldRow[] }

/** The most rows read from the bot's answer. */
export const WORLD_MAX = 200;
const text = (value: unknown, max: number): string => (typeof value === "string" ? value.slice(0, max) : "");
const count = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0);

/** Reads the bot's answer; anything malformed is dropped rather than shown. Null when the board is off or unreadable. */
export function parseWorld(body: unknown): WorldView | null {
  if (typeof body !== "object" || body === null) return null;
  const b = body as Record<string, unknown>;
  if (b["enabled"] === false || typeof b["day"] !== "string" || !Array.isArray(b["world"])) return null;
  const rows: WorldRow[] = [];
  for (const raw of b["world"] as unknown[]) {
    if (typeof raw !== "object" || raw === null) continue;
    const r = raw as Record<string, unknown>;
    const name = text(r["name"], 40);
    if (!name) continue;
    rows.push({ name, guild: text(r["guild"], 60), score: count(r["score"]), won: r["won"] === true, hero: text(r["hero"], 20), seconds: count(r["seconds"]), kills: count(r["kills"]) });
    // 1.4: up to 200 rows, so a bot that one day sends a longer board shows rank bands (boards.ts); today's bot sends 20
    if (rows.length >= WORLD_MAX) break;
  }
  return { day: b["day"], nextDayAt: typeof b["nextDayAt"] === "string" ? b["nextDayAt"] : null, engineVersion: count(b["engineVersion"]), rows };
}

export async function fetchWorld(origin: string, fetcher: typeof fetch = fetch): Promise<WorldView | null> {
  try {
    // ?v=4: the one-minute crypt rush's board (a bot from before the rush ignores it and answers its own version)
    const response = await fetcher(`${origin.replace(/\/+$/, "")}/leaderboards/daily-run.json?v=${ENGINE_VERSION}`, { headers: { accept: "application/json" } });
    if (!response.ok) return null;
    return parseWorld(await response.json());
  } catch {
    return null;
  }
}
