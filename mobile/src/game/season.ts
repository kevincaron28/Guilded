// Trash Pull 1.3 "Season of Frost": a free 30-tier season track, earned by playing. Every finished campaign stage, crypt
// (daily, practice, weekly), Endless Horde run, co-op or raid fight and winter event run pays season points; every 100 points
// opens the next tier, claimed on the season page for embers or a cosmetic (a title, a nameplate frame, a hero look). Nothing
// on the track adds power. Before the season starts the page shows it coming; after it ends, tiers already reached stay
// claimable for GRACE_DAYS, then the track closes. Days are the phone's local days (campaign/bounties.ts dayKey).
// All on the phone: saved in the account (campaign/account.ts), nothing sent anywhere.
import type { Text } from "../play/engine";
import type { Account } from "../campaign/account";
import { grantCosmetic } from "./cosmetics";

const t = (en: string, fr: string): Text => ({ en, fr });

export type Reward = { k: "embers"; n: number } | { k: "title"; id: string } | { k: "frame"; id: string } | { k: "look"; id: string };
/** `zone`: the zone whose banner heads the season page; `mark` and `color`: the sign and colour of its points lines. */
export interface SeasonDef { id: string; name: Text; start: string; end: string; tiers: Reward[]; zone: string; mark: string; color: string }

export const TIER_POINTS = 100;
export const TIERS = 30;
/** Days after the season's end that reached tiers can still be claimed. */
export const GRACE_DAYS = 7;
/** The most season points one local day can earn (play every day rather than all at once). */
export const DAILY_CAP = 300;

const e = (n: number): Reward => ({ k: "embers", n });
export const SEASON_OF_FROST: SeasonDef = {
  id: "frost-2027", name: t("Season of Frost", "Saison du Givre"), start: "2027-02-09", end: "2027-03-08",
  zone: "frosthollow", mark: "❄", color: "#9fd8ff",
  tiers: [
    e(20), e(20), { k: "frame", id: "rime" }, e(25), { k: "title", id: "frostbitten" },
    e(25), { k: "look", id: "frostbite" }, e(30), e(30), { k: "title", id: "snow_puller" },
    e(30), { k: "frame", id: "aurora" }, e(35), e(35), { k: "look", id: "aurora" },
    e(35), e(40), { k: "title", id: "icebreaker" }, e(40), { k: "frame", id: "glacier" },
    e(40), e(45), { k: "look", id: "snowblind" }, e(45), { k: "title", id: "blizzard_tank" },
    e(50), e(50), { k: "frame", id: "frostfire" }, e(60), { k: "title", id: "frost_monarch" }
  ]
};
/**
 * Season 2, "Season of Embers" (6 April to 3 May 2027, four weeks like the Season of Frost): the Searing Depths and Cinderdeep
 * come back. The same 30 tiers and points; ash, flame and phoenix cosmetics. Its event, Ember Night, is defined with the other
 * events. Kevin picked this theme on 23 December 2026.
 */
export const SEASON_OF_EMBERS: SeasonDef = {
  id: "embers-2027", name: t("Season of Embers", "Saison des Braises"), start: "2027-04-06", end: "2027-05-03",
  zone: "cinderdeep", mark: "🔥", color: "#ffad6a",
  tiers: [
    e(20), e(20), { k: "frame", id: "ash" }, e(25), { k: "title", id: "emberborn" },
    e(25), { k: "look", id: "cinder" }, e(30), e(30), { k: "title", id: "ash_walker" },
    e(30), { k: "frame", id: "ember" }, e(35), e(35), { k: "look", id: "magma" },
    e(35), e(40), { k: "title", id: "flamecaller" }, e(40), { k: "frame", id: "magma" },
    e(40), e(45), { k: "look", id: "phoenix" }, e(45), { k: "title", id: "cinder_tank" },
    e(50), e(50), { k: "frame", id: "phoenix" }, e(60), { k: "title", id: "ember_monarch" }
  ]
};
/** Every season, oldest first (the next one is added here with its own id and dates). */
export const SEASONS: SeasonDef[] = [SEASON_OF_FROST, SEASON_OF_EMBERS];

// ---- dates ----

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const utc = (day: string): number => { const [y, m, d] = day.split("-").map(Number); return Date.UTC(y!, m! - 1, d!); };
/** Days from `a` to `b` (b - a), whole local days. */
export const daysBetween = (a: string, b: string): number => Math.round((utc(b) - utc(a)) / 86_400_000);
export const addDays = (day: string, n: number): string => new Date(utc(day) + n * 86_400_000).toISOString().slice(0, 10);

export type Phase = "soon" | "live" | "grace" | "closed";
/** Where a season stands on a local day. `preview` (dev builds only, game/seasonRun.ts) opens it whatever the date. */
export function seasonPhase(def: SeasonDef, today: string, preview = false): Phase {
  if (preview) return "live";
  if (today < def.start) return "soon";
  if (today <= def.end) return "live";
  return daysBetween(def.end, today) <= GRACE_DAYS ? "grace" : "closed";
}
/** The season to show: the first one not closed yet (null when there is none). */
export function currentSeason(today: string, preview = false): { def: SeasonDef; phase: Phase } | null {
  for (const def of SEASONS) { const phase = seasonPhase(def, today, preview); if (phase !== "closed") return { def, phase }; }
  return null;
}

// ---- points ----

export interface SeasonState { id: string; points: number; claimed: number[]; day: string; today: number }
export const newSeasonState = (id: string): SeasonState => ({ id, points: 0, claimed: [], day: "", today: 0 });
/** The account's track for this season (a fresh one when the saved track is another season's). */
export const seasonState = (a: Account, def: SeasonDef): SeasonState => (a.season && a.season.id === def.id ? a.season : newSeasonState(def.id));

export type Source = "stage" | "crypt" | "practice" | "weekly" | "endless" | "coop" | "raid" | "event";
/**
 * Season points for one finished run. `won`: the fight was won (for the weekly crypt: the week's first finished run);
 * `minutes`: minutes survived in the Endless Horde. A daily or practice crypt pays the same win or lose.
 */
export function pointsFor(source: Source, won: boolean, minutes = 0): number {
  switch (source) {
    case "stage": return won ? 30 : 10;
    case "crypt": return 40;
    case "practice": return 15;
    case "weekly": return won ? 60 : 20;
    case "endless": return Math.min(40, 10 + 3 * Math.max(0, Math.floor(minutes)));
    case "coop": return won ? 40 : 15;
    case "raid": return won ? 60 : 20;
    case "event": return won ? 60 : 20;
  }
}

/** Adds points to the live season's track (today's cap applies). Returns the points added (0 outside a live season). */
export function earnSeason(a: Account, points: number, today: string, preview = false): number {
  const cur = currentSeason(today, preview);
  if (!cur || cur.phase !== "live" || points <= 0) return 0;
  const s = { ...seasonState(a, cur.def) };
  if (s.day !== today) { s.day = today; s.today = 0; }
  const add = Math.max(0, Math.min(Math.floor(points), DAILY_CAP - s.today));
  if (!add) return 0;
  s.points += add; s.today += add;
  a.season = s;
  return add;
}

// ---- tiers ----

/** Tiers reached (0 to TIERS) and the points toward the next. */
export function tierProgress(points: number): { tier: number; into: number } {
  const tier = Math.min(TIERS, Math.floor(Math.max(0, points) / TIER_POINTS));
  return { tier, into: tier >= TIERS ? TIER_POINTS : Math.max(0, points) - tier * TIER_POINTS };
}
export type TierState = "locked" | "open" | "claimed";
export function tierState(s: SeasonState, tier: number): TierState {
  if (s.claimed.includes(tier)) return "claimed";
  return tierProgress(s.points).tier >= tier ? "open" : "locked";
}
const canClaim = (phase: Phase): boolean => phase === "live" || phase === "grace";
/** Tiers reached and not yet claimed (none before the season or once the track has closed). */
export function claimable(a: Account, def: SeasonDef, today: string, preview = false): number[] {
  if (!canClaim(seasonPhase(def, today, preview))) return [];
  const s = seasonState(a, def);
  const out: number[] = [];
  for (let tier = 1; tier <= TIERS; tier++) if (tierState(s, tier) === "open") out.push(tier);
  return out;
}

function pay(a: Account, reward: Reward): void {
  if (reward.k === "embers") a.embers += reward.n;
  else grantCosmetic(a, reward.k, reward.id);
}
/** Claims one tier: its reward lands on the account. Returns the reward, or null when it cannot be claimed. */
export function claimTier(a: Account, def: SeasonDef, tier: number, today: string, preview = false): Reward | null {
  if (!claimable(a, def, today, preview).includes(tier)) return null;
  const reward = def.tiers[tier - 1];
  if (!reward) return null;
  const s = seasonState(a, def);
  a.season = { ...s, claimed: [...s.claimed, tier].sort((x, y) => x - y) };
  pay(a, reward);
  return reward;
}
/** Claims every open tier. */
export function claimAll(a: Account, def: SeasonDef, today: string, preview = false): Reward[] {
  return claimable(a, def, today, preview).map((tier) => claimTier(a, def, tier, today, preview)).filter((r): r is Reward => r !== null);
}

export function parseSeason(raw: unknown): SeasonState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r["id"] !== "string" || !/^[a-z0-9-]{1,24}$/.test(r["id"])) return null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  const claimed = Array.isArray(r["claimed"]) ? [...new Set(r["claimed"].filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= TIERS))].sort((x, y) => x - y) : [];
  const day = typeof r["day"] === "string" && DAY_RE.test(r["day"]) ? r["day"] : "";
  return { id: r["id"], points: num(r["points"]), claimed, day, today: day ? Math.min(DAILY_CAP, num(r["today"])) : 0 };
}
