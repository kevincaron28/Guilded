// Trash Pull's events (owner, 23 December 2026: "a major update for release, huge event"; 24 December: dated, no extra work).
// Every event is a definition in EVENTS: its first day and length, an optional parade of headliner bosses (one more opens each
// day, met at the hero's own level, and every one already opened stays open to the end), and goals counted over everything
// the player does while it runs. Goals pay looks only (titles, nameplate frames, hero looks), never power. One page shows any
// of them (game/EventPage.tsx) and the hub carries a banner for the one that is live. Works alone: nothing needs other players,
// a board or a server. Saved in the account (Account.festivals); game/calendarSync.ts can move a first day from the website.
import type { Text } from "../play/engine";
import type { TwistId } from "../campaign/twists";
import type { Account } from "../campaign/account";
import { grantCosmetic } from "./cosmetics";

const t = (en: string, fr: string): Text => ({ en, fr });

export type Metric =
  /** Different headliners beaten in this event. */
  | "stamps"
  /** Monsters cleared, in every mode. */
  | "kills"
  /** Whole minutes survived in the Endless Horde, added up. */
  | "endless"
  /** Weeks with a finished weekly crypt. */
  | "weekly"
  /** Co-op dungeons and raid bosses won (AI allies count). */
  | "coop"
  /** Raid bosses won. */
  | "raid"
  /** The highest key won. */
  | "key";
export type Prize = { k: "title" | "frame" | "look"; id: string };
/** A sign-in gift (game/dailyGifts.ts): a look, or embers. */
export type Gift = Prize | { k: "embers"; n: number };
export interface Goal { metric: Metric; need: number; prize: Prize }
export interface FestivalDef {
  id: string; name: Text; tag: Text; about: Text;
  /** First local day, and how many days it runs. */
  start: string; days: number;
  /** The page's and the banner's picture (game/EventPage.tsx EVENT_ART) and colour. */
  art: "victory" | "defeat" | "frost" | "fen" | "armory"; color: string;
  /** The headliners, in the order they open: campaign stage ids. */
  parade?: string[];
  /** The twist every headliner fight carries. */
  twist?: TwistId;
  /** One gift for each day the player opens the game while it runs, in order; the days need not be in a row (game/dailyGifts.ts). */
  gifts?: Gift[];
  goals: Goal[];
}

/** Every zone's great foe, then every dungeon's last boss, easiest zone first: sixteen headliners. */
const HEADLINERS = [
  "brightvale-8", "brightvale-9", "harrowfields-8", "harrowfields-9", "gloamwood-8", "gloamwood-9", "mirefen-8", "mirefen-9",
  "sunscar-8", "sunscar-9", "frosthollow-8", "frosthollow-9", "cinderdeep-8", "cinderdeep-9", "blightmarch-8", "blightmarch-9"
];

export const EVENTS: FestivalDef[] = [
  {
    // The launch event. Its first day is the day Trash Pull goes public: move it with the launch (here, or on the website).
    id: "great-pull-2027", name: t("The Great Pull", "Le Grand Ménage"), tag: t("Launch event", "Lancement"),
    about: t("Trash Pull is open to the world, and every monster in it heard the news. They are coming all at once: twice the horde, softer targets, and a new headliner boss at the end of the line every day. Whatever your level, they meet you there.",
      "Trash Pull ouvre ses portes au monde entier, et tous les monstres ont eu la nouvelle. Ils arrivent tous en même temps : deux fois plus de monstres, plus fragiles, et une nouvelle tête d'affiche au bout de la file chaque jour. Peu importe ton niveau, ils t'attendent au tien."),
    start: "2027-01-07", days: 18, art: "victory", color: "#ffc94a", parade: HEADLINERS, twist: "great_pull",
    // the launch sign-in bonus: seven gifts in the event's eighteen days (175 embers, then looks)
    gifts: [
      { k: "embers", n: 50 }, { k: "title", id: "opening_act" }, { k: "embers", n: 50 }, { k: "frame", id: "ticket" },
      { k: "embers", n: 75 }, { k: "title", id: "front_row" }, { k: "look", id: "spotlight" }
    ],
    goals: [
      { metric: "stamps", need: 1, prize: { k: "title", id: "day_one" } },
      { metric: "stamps", need: 4, prize: { k: "frame", id: "confetti" } },
      { metric: "stamps", need: 8, prize: { k: "title", id: "headliner" } },
      { metric: "stamps", need: 12, prize: { k: "frame", id: "grand_opening" } },
      { metric: "stamps", need: 16, prize: { k: "title", id: "great_puller" } },
      { metric: "kills", need: 3000, prize: { k: "title", id: "sweeper" } },
      { metric: "kills", need: 20000, prize: { k: "look", id: "golden" } }
    ]
  },
  {
    id: "horde-weeks-2027", name: t("Horde Weeks", "Les semaines de la Horde"), tag: t("Event", "Événement"),
    about: t("The horde did not go home. Hold out in the Endless Horde, finish the weekly crypt, and clear as many as you can: everything you play counts.",
      "La horde n'est pas rentrée chez elle. Tiens bon dans la Horde sans fin, finis la crypte de la semaine et élimine tout ce que tu peux : tout ce que tu joues compte."),
    start: "2027-01-25", days: 15, art: "defeat", color: "#ff7a4a",
    goals: [
      { metric: "endless", need: 10, prize: { k: "title", id: "last_standing" } },
      { metric: "endless", need: 40, prize: { k: "frame", id: "horde_iron" } },
      { metric: "endless", need: 90, prize: { k: "look", id: "embercoat" } },
      { metric: "weekly", need: 2, prize: { k: "title", id: "crypt_regular" } },
      { metric: "kills", need: 10000, prize: { k: "title", id: "horde_breaker" } }
    ]
  },
  {
    // Season 2's event (game/season.ts SEASON_OF_EMBERS, 6 April to 3 May 2027): its last two weeks. Fire's headliners, one
    // more each day, under the Blood Moon (half again as many monsters, more experience and gold). Kevin picked the Season of
    // Embers on 23 December 2026.
    id: "ember-night-2027", name: t("Ember Night", "Nuit des Braises"), tag: t("Season event", "Événement de saison"),
    about: t("The Cinderdeep never really went out. Tonight its fires climb back to the surface, and the moon burns red over the crowd they bring. Beat the night's headliners as they come and clear the ashes.",
      "Le Gouffre-Braise ne s'est jamais vraiment éteint. Cette nuit, ses feux remontent à la surface, et la lune brûle rouge au-dessus de la foule qu'ils amènent. Bats les têtes d'affiche de la nuit à mesure qu'elles arrivent et nettoie les cendres."),
    start: "2027-04-20", days: 14, art: "defeat", color: "#ff7a2a", parade: ["cinderdeep-8", "cinderdeep-9", "sunscar-8", "sunscar-9"], twist: "blood_moon",
    goals: [
      { metric: "stamps", need: 1, prize: { k: "title", id: "kindled" } },
      { metric: "stamps", need: 4, prize: { k: "frame", id: "cinderstorm" } },
      { metric: "kills", need: 5000, prize: { k: "title", id: "night_burner" } }
    ]
  }
];

// ---- dates ----

const utc = (day: string): number => Date.parse(`${day}T00:00:00Z`);
const addDays = (day: string, n: number): string => new Date(utc(day) + n * 86_400_000).toISOString().slice(0, 10);
/** Days after the end that a reached goal can still be claimed. */
export const CLAIM_DAYS = 7;
export const lastDay = (def: FestivalDef): string => addDays(def.start, def.days - 1);
export type FestivalPhase = "soon" | "live" | "claim" | "over";
export function festivalPhase(def: FestivalDef, today: string): FestivalPhase {
  if (today < def.start) return "soon";
  if (today <= lastDay(def)) return "live";
  return today <= addDays(lastDay(def), CLAIM_DAYS) ? "claim" : "over";
}
/** Which day of the event today is (1 on the first). */
export const eventDay = (def: FestivalDef, today: string): number => Math.round((utc(today) - utc(def.start)) / 86_400_000) + 1;
export const daysLeft = (def: FestivalDef, today: string): number => def.days - eventDay(def, today) + 1;
/** The events for the hub: the live ones, then every one that is over with prizes still to claim (the next event often starts the
 * day after), else the next one a week or less away. */
export function hubFestivals(today: string, a: Account | null): { def: FestivalDef; phase: FestivalPhase }[] {
  const at = (phase: FestivalPhase) => EVENTS.filter((d) => festivalPhase(d, today) === phase).map((def) => ({ def, phase }));
  const now = [...at("live"), ...at("claim").filter(({ def }) => a && claimableGoals(a, def, today).length > 0)];
  if (now.length) return now;
  const soon = at("soon").sort((x, y) => (x.def.start < y.def.start ? -1 : 1))[0];
  return soon && eventDay(soon.def, today) > -7 ? [soon] : [];
}

// ---- the parade ----

/** The headliners open today, in order (none before the event; all of them once the parade has passed). */
export const openHeadliners = (def: FestivalDef, today: string): string[] =>
  (festivalPhase(def, today) === "live" ? (def.parade ?? []).slice(0, eventDay(def, today)) : []);
/** Today's headliner: the newest one, or null once every one has come. */
export function todaysHeadliner(def: FestivalDef, today: string): string | null {
  return festivalPhase(def, today) === "live" ? def.parade?.[eventDay(def, today) - 1] ?? null : null;
}

// ---- progress ----

export interface FestivalState { stamps: string[]; n: Partial<Record<Exclude<Metric, "stamps">, number>>; claimed: number[]; /** Sign-in gifts taken, and the day of the last one. */ gifts?: { n: number; last: string } }
export const newFestival = (): FestivalState => ({ stamps: [], n: {}, claimed: [] });
export const festivalState = (a: Account, def: FestivalDef): FestivalState => a.festivals?.[def.id] ?? newFestival();
export const metricValue = (s: FestivalState, m: Metric): number => (m === "stamps" ? s.stamps.length : s.n[m] ?? 0);

/** What one finished run brings to an event. */
export interface FestivalFacts { kills: number; endlessMinutes?: number; newWeek?: boolean; coopWin?: boolean; raidWin?: boolean; keyWon?: number; headliner?: string }

/** Counts a finished run toward every event live today. Returns whether anything was counted. */
export function countFestivals(a: Account, f: FestivalFacts, today: string): boolean {
  let any = false;
  for (const def of EVENTS) {
    if (festivalPhase(def, today) !== "live") continue;
    const old = festivalState(a, def);
    const s: FestivalState = { stamps: [...old.stamps], n: { ...old.n }, claimed: old.claimed, ...(old.gifts ? { gifts: old.gifts } : {}) };
    const add = (m: Exclude<Metric, "stamps">, v: number) => { if (v > 0) { s.n[m] = (s.n[m] ?? 0) + Math.floor(v); any = true; } };
    add("kills", f.kills);
    add("endless", f.endlessMinutes ?? 0);
    if (f.newWeek) add("weekly", 1);
    if (f.coopWin) add("coop", 1);
    if (f.raidWin) add("raid", 1);
    if (f.keyWon && f.keyWon > (s.n.key ?? 0)) { s.n.key = f.keyWon; any = true; }
    if (f.headliner && openHeadliners(def, today).includes(f.headliner) && !s.stamps.includes(f.headliner)) { s.stamps.push(f.headliner); any = true; }
    a.festivals = { ...(a.festivals ?? {}), [def.id]: s };
  }
  return any;
}

export type GoalState = "open" | "ready" | "claimed";
export function goalState(s: FestivalState, def: FestivalDef, i: number): GoalState {
  if (s.claimed.includes(i)) return "claimed";
  const g = def.goals[i]!;
  return metricValue(s, g.metric) >= g.need ? "ready" : "open";
}
/** Goals reached and not claimed yet, while the event runs and for a week after. */
export function claimableGoals(a: Account, def: FestivalDef, today: string): number[] {
  const phase = festivalPhase(def, today);
  if (phase !== "live" && phase !== "claim") return [];
  const s = festivalState(a, def);
  return def.goals.map((_, i) => i).filter((i) => goalState(s, def, i) === "ready");
}
export function claimGoal(a: Account, def: FestivalDef, i: number, today: string): Prize | null {
  if (!claimableGoals(a, def, today).includes(i)) return null;
  const s = festivalState(a, def), prize = def.goals[i]!.prize;
  a.festivals = { ...(a.festivals ?? {}), [def.id]: { ...s, claimed: [...s.claimed, i].sort((x, y) => x - y) } };
  grantCosmetic(a, prize.k, prize.id);
  return prize;
}

export function parseFestivals(raw: unknown): Record<string, FestivalState> | null {
  if (!raw || typeof raw !== "object") return null;
  const out: Record<string, FestivalState> = {};
  for (const def of EVENTS) {
    const r = (raw as Record<string, unknown>)[def.id];
    if (!r || typeof r !== "object") continue;
    const { stamps, n, claimed, gifts } = r as Record<string, unknown>;
    const s = newFestival();
    if (Array.isArray(stamps)) s.stamps = [...new Set(stamps.filter((x): x is string => typeof x === "string" && !!def.parade?.includes(x)))];
    if (n && typeof n === "object") for (const m of ["kills", "endless", "weekly", "coop", "raid", "key"] as const) {
      const v = (n as Record<string, unknown>)[m];
      if (typeof v === "number" && Number.isFinite(v) && v > 0) s.n[m] = Math.floor(v);
    }
    if (Array.isArray(claimed)) s.claimed = [...new Set(claimed.filter((x): x is number => Number.isInteger(x) && x >= 0 && x < def.goals.length))].sort((x, y) => x - y);
    if (def.gifts && gifts && typeof gifts === "object") {
      const { n: taken, last } = gifts as Record<string, unknown>;
      if (typeof taken === "number" && Number.isInteger(taken) && taken > 0 && typeof last === "string" && /^\d{4}-\d{2}-\d{2}$/.test(last)) s.gifts = { n: Math.min(taken, def.gifts.length), last };
    }
    out[def.id] = s;
  }
  return Object.keys(out).length ? out : null;
}
