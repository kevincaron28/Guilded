import type { PrismaClient, RaidRole } from "../generated/prisma/client.js";
import { currentEdition } from "./edition-context.js";
import { gameNamesOf, withGameRows, withoutNamedDoubles } from "./calendar-sync.js";
import type { GoldCandleData } from "./goldcandle-prices.js";
import { houseLabel } from "./goldcandle-prices.js";
import { samePeopleOf, sameNamesFor } from "./raid-same-person.js";
import { CONSUMABLE_MAX_AGE_MS } from "./readiness-board.js";
import { consumablesFor, guildCrafters, housePrices, type Consumable } from "./raid-shopping-list.js";
import { addonSignupRows } from "./signup-answers.js";

// The raid night check in game (AN1, owner, 23 December 2026: "add all 5 to roadmap"): what an officer's addon needs to show, on
// its Raid page, who of tonight's signed-up raiders has no flask or food, what fits them, what it costs and who can make it.
//   * The same picks, prices and crafters as the raid night shopping list on Discord (raid-shopping-list.ts, /readiness raid).
//   * Officers' feeds only, as /readiness raid is. Read only: nothing is bought, ordered or sent to anyone.
//   * Who is missing something comes from the /guilded consumes scans of the last three hours, never from an older gear check. The
//     addon lays its own newer scan over these rows (Modules/RaidCheck.lua), so every raider comes with their picks, missing or not.

/** Up to three hours after its start (still "tonight's raid", as raid-roster.ts) and a week ahead (as /readiness raid). */
const WINDOW_BEFORE_MS = 3 * 3_600_000;
const WINDOW_AFTER_MS = 7 * 86_400_000;
/** The prices come from the web: a slow answer leaves them out this time instead of holding the feed. */
const PRICE_WAIT_MS = 4_000;

export interface AddonCheckRow {
  name: string; role: "T" | "H" | "D"; class: string;
  /** The item ids that fit this raider; 0 where there is no pick (the WoW versions whose flasks the bot does not list). */
  flask: number; food: number;
  /** The newest scan of the last three hours (seconds), 0 when nobody scanned them. */
  scan: number;
  noFlask: boolean; noFood: boolean;
}
export interface AddonCheckItem {
  id: number; kind: "flask" | "food"; name: string;
  /** The lowest buyout in copper, 0 when none is listed or no fresh price was read; `last` is what it was last seen at. */
  price: number; last: number; crafters: string[];
}
export interface AddonRaidCheck {
  id: string; title: string; at: string;
  /** When GoldCandle read the auction house (seconds), 0 without fresh prices. */
  pricesAt: number; house: string;
  players: AddonCheckRow[]; items: AddonCheckItem[];
}

type Db = Pick<PrismaClient, "raid" | "consumableCheck" | "recipeKnown" | "guildSettings"> & Partial<Pick<PrismaClient, "raidSamePerson" | "character">>;
const ROLE: Record<AddonCheckRow["role"], RaidRole> = { T: "TANK", H: "HEALER", D: "DPS" };

/** The next raid's check for the addon, or null when no raid is planned (or it could not be read). Never throws. */
export async function raidCheckForAddon(db: Db, data: GoldCandleData, guildId: string, now = new Date(), edition: string = currentEdition(), priceWaitMs = PRICE_WAIT_MS,
  /** One raid by its id instead of the next one (raid-supplies.ts). */
  raidId?: string): Promise<AddonRaidCheck | null> {
  try {
    const raid = await db.raid.findFirst({
      where: { guildId, isTest: false, status: { in: ["PLANNED", "ACTIVE"] },
        ...(raidId ? { id: raidId } : { scheduledAt: { gte: new Date(now.getTime() - WINDOW_BEFORE_MS), lte: new Date(now.getTime() + WINDOW_AFTER_MS) } }) },
      orderBy: { scheduledAt: "asc" },
      select: {
        id: true, title: true, scheduledAt: true, calendarUnlinked: true,
        // The same rows as the addon's Raid sign-up page (calendar-sync.ts upcomingRaidsForAddon), so both pages count the same people.
        signups: { where: { status: { not: "CANCELLED" } }, orderBy: { signedUpAt: "asc" }, take: 80, select: {
          role: true, status: true, signedUpAt: true, characterName: true, memberId: true, spec: true,
          character: { select: { name: true, className: true } },
          member: { select: { displayName: true, characters: { where: { isMain: true }, take: 1, select: { name: true, className: true } } } }
        } }
      }
    });
    if (!raid) return null;
    const marks = await samePeopleOf(db, guildId, gameNamesOf(raid.calendarUnlinked));
    const rows = withGameRows(addonSignupRows(raid.signups), withoutNamedDoubles(raid.calendarUnlinked, raid.signups, sameNamesFor(marks, raid.signups))).filter(row => row.status === "S");
    const scans = await db.consumableCheck.findMany({ where: { guildId, scannedAt: { gte: new Date(now.getTime() - CONSUMABLE_MAX_AGE_MS) } }, orderBy: { scannedAt: "desc" } });
    // The picks are Classic items: WoW Forever and Classic Era. The other versions still get who is missing what.
    const picks = edition === "forever" || edition === "classic-era";
    const items = new Map<number, Consumable>();
    const players = rows.map((row): AddonCheckRow => {
      const fit = picks ? consumablesFor({ role: ROLE[row.role], className: row.class, dpsKind: row.kind === "M" ? "MELEE" : row.kind === "R" ? "RANGED" : null }) : null;
      for (const item of fit ? [fit.flask, fit.food] : []) items.set(item.id, item);
      const scan = scans.find(entry => entry.character.toLowerCase() === row.name.toLowerCase());
      return { name: row.name, role: row.role, class: row.class, flask: fit?.flask.id ?? 0, food: fit?.food.id ?? 0,
        scan: scan ? Math.floor(scan.scannedAt.getTime() / 1000) : 0, noFlask: !!scan && !scan.flask && !scan.elixirs.length, noFood: !!scan && !scan.food };
    });
    const ids = [...items.keys()];
    // GoldCandle reads WoW Forever's auction houses only.
    const [prices, crafters] = await Promise.all([
      ids.length && edition === "forever" ? within(housePrices(db, data, guildId, null, now), priceWaitMs) : null,
      ids.length ? guildCrafters(db, guildId, ids) : new Map<number, string[]>()
    ]);
    return {
      id: raid.id, title: raid.title.slice(0, 60), at: raid.scheduledAt.toISOString(),
      pricesAt: prices?.fresh?.t ?? 0, house: prices?.fresh ? houseLabel(prices.region, prices.house, "en") : "", players,
      items: [...items.values()].map((item): AddonCheckItem => {
        const quote = prices?.fresh?.items.get(item.id);
        return { id: item.id, kind: item.kind, name: item.name, price: quote && quote.listed > 0 ? quote.min : 0, last: quote?.market ?? 0, crafters: crafters.get(item.id) ?? [] };
      })
    };
  } catch (error) {
    console.warn("Raid night check for the addon unavailable:", error instanceof Error ? error.message : String(error));
    return null;
  }
}

function within<T>(work: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([work, new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), ms); })]).finally(() => clearTimeout(timer));
}
