// Trash Pull's account progression (Kevin, 7 December 2026: "Unlocks + Hall + Heat"), shared by every hero:
// - Renown: an account level fed by every campaign and co-op run, win or lose. Levels unlock cards for the level-up pool,
//   Hall upgrades and the Heat pacts.
// - Embers: earned by every run (more for wins and Heat). They buy small permanent upgrades in the Hall, refundable for free
//   at any time, like a mirror you can rearrange.
// - Heat: pacts that make runs harder for more renown, embers, experience and gold, for players who outgrow a zone.
// None of it ever touches the daily crypt: that board stays equal for everyone (only runs with mods read it).
import { paidKills } from "./blitz";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { RunMods, SpawnEvent } from "../play/engine";
import { parseBountyDay, trackBounties, type BountyDay, type BountyPaid } from "./bounties";
import { parseStreakPaid, type StreakPaid } from "../game/streakRewards";
import { parseCalendar, type CalendarState } from "../game/returnCalendar";
import { parseSignIn, type SignInState } from "../game/dailyGifts";
import { parseSeason, type SeasonState } from "../game/season";
import { parseCosmetics, type Cosmetics } from "../game/cosmetics";
import { parseCodex, type CodexState } from "../game/codex";
import { parseEvents, type EventRecord } from "../game/winterEvent";
import { parseFestivals, type FestivalState } from "../game/events";
import { gameDay } from "../game/unlocks";
import { parseWallet, runShinies, type Wallet } from "../game/shinies";
import type { Wear } from "../play/looks";

export interface Account {
  v: 1;
  renown: number;
  embers: number;
  /** Hall upgrade ranks bought. */
  hall: Record<string, number>;
  /** Heat pact ranks chosen for the next runs. */
  heat: Record<string, number>;
  /** The highest Heat each stage was won at. */
  bestHeat: Record<string, number>;
  /** Today's bounties and how far along they are (campaign/bounties.ts). */
  bounty?: BountyDay;
  /** Lifetime totals over every campaign and co-op run, for the Play Games achievements (game/playGamesProgress.ts). */
  life?: Life;
  /** The crypt streak milestones already paid for the streak alive now (game/streakRewards.ts). */
  streakPaid?: StreakPaid;
  /** The 7-day return calendar (game/returnCalendar.ts). */
  calendar?: CalendarState;
  /** The sign-in streak (game/dailyGifts.ts). */
  signIn?: SignInState;
  /** 1.3: the season track's points and claimed tiers (game/season.ts). */
  season?: SeasonState;
  /** 1.3: owned and chosen titles, nameplate frames and hero looks (game/cosmetics.ts). */
  cosmetics?: Cosmetics;
  /** 1.3: the codex of monsters, bosses and weapons met (game/codex.ts). */
  codex?: CodexState;
  /** 1.3: runs and wins of each limited event (game/winterEvent.ts). */
  events?: Record<string, EventRecord>;
  /** 1.2: each dated event's headliners beaten, counts and claimed prizes (game/events.ts). */
  festivals?: Record<string, FestivalState>;
  /** The shop's coins (game/shinies.ts); none until the shop first opens. */
  shiny?: Wallet;
  /** 1.2: this account had beaten a raid boss before the calendar, so it keeps the raids testers could play (game/unlocks.ts).
   * Decided once, when 1.2 first reads an older save; a win after that does not open a raid early. */
  oldRaids?: boolean;
}
export interface Life { runs: number; wins: number; kills: number; elites: number; shrines: number; coopWins: number; raidWins: number; bountyDays: number }
export const LIFE_KEYS = ["runs", "wins", "kills", "elites", "shrines", "coopWins", "raidWins", "bountyDays"] as const satisfies readonly (keyof Life)[];
export const newLife = (): Life => ({ runs: 0, wins: 0, kills: 0, elites: 0, shrines: 0, coopWins: 0, raidWins: 0, bountyDays: 0 });

export const newAccount = (): Account => ({ v: 1, renown: 0, embers: 0, hall: {}, heat: {}, bestHeat: {}, oldRaids: false });

// ---- renown ----

export const MAX_RENOWN = 40;
/** Renown needed to go from level `level` to the next. */
export const renownToLevel = (level: number): number => 400 + 160 * level;
export function renownLevel(total: number): { level: number; into: number; need: number } {
  let level = 1, left = Math.max(0, Math.floor(total));
  while (level < MAX_RENOWN && left >= renownToLevel(level)) { left -= renownToLevel(level); level++; }
  return { level, into: left, need: level >= MAX_RENOWN ? 0 : renownToLevel(level) };
}

// ---- unlocks ----

export type UnlockKind = "card" | "hall" | "heat" | "title";
export interface Unlock { level: number; kind: UnlockKind; id: string }

/** Cards that start locked, by the renown level that opens them (the rest are open from the start). */
const CARD_UNLOCKS: [number, string][] = [
  [2, "lodestone"], [3, "chain_spark"], [5, "grave_dust"], [7, "bone_spear"], [9, "lucky_coin"], [11, "caltrops"], [13, "iron_skin"]
];
/** Hall upgrades: the renown level that opens each, its ranks, the stat per rank and the price of rank 1 (rank n costs n times it). */
export interface HallDef { id: string; level: number; ranks: number; per: number; cost: number; stat: "hp" | "dmg" | "haste" | "crit" | "speed" | "pickup" | "area" | "regen" | "xp" | "gold" | "reroll" }
export const HALL: HallDef[] = [
  { id: "vigor", level: 1, ranks: 5, per: 4, cost: 20, stat: "hp" },
  { id: "might", level: 1, ranks: 5, per: 3, cost: 25, stat: "dmg" },
  { id: "insight", level: 2, ranks: 5, per: 5, cost: 20, stat: "xp" },
  { id: "greed", level: 4, ranks: 5, per: 6, cost: 15, stat: "gold" },
  { id: "celerity", level: 4, ranks: 5, per: 2, cost: 30, stat: "haste" },
  { id: "keen_eye", level: 6, ranks: 5, per: 2, cost: 30, stat: "crit" },
  { id: "fleet", level: 8, ranks: 3, per: 3, cost: 30, stat: "speed" },
  { id: "reach", level: 10, ranks: 3, per: 10, cost: 25, stat: "pickup" },
  { id: "mending", level: 12, ranks: 3, per: 4, cost: 35, stat: "regen" },
  { id: "breadth", level: 15, ranks: 3, per: 5, cost: 40, stat: "area" },
  { id: "second_look", level: 18, ranks: 2, per: 1, cost: 120, stat: "reroll" }
];
/** Heat pacts: ranks, what one rank does, and the renown level that opens Heat. */
export interface PactDef { id: string; ranks: number }
export const PACTS: PactDef[] = [
  { id: "hordes", ranks: 3 }, { id: "hardened", ranks: 3 }, { id: "fury", ranks: 3 }, { id: "hasted", ranks: 2 }, { id: "tyrant", ranks: 2 }, { id: "frail", ranks: 2 }
];
export const HEAT_LEVEL = 6;
export const MAX_HEAT = PACTS.reduce((n, p) => n + p.ranks, 0);
/** Titles shown beside your name in a party, by renown level. */
export const TITLES: [number, string][] = [[5, "trash_panda"], [10, "puller"], [15, "tank_and_spank"], [20, "wipe_survivor"], [25, "raid_ready"], [30, "pack_leader"], [35, "legend"], [40, "trash_king"]];

export const UNLOCKS: Unlock[] = [
  ...CARD_UNLOCKS.map(([level, id]): Unlock => ({ level, kind: "card", id })),
  ...HALL.filter((h) => h.level > 1).map((h): Unlock => ({ level: h.level, kind: "hall", id: h.id })),
  { level: HEAT_LEVEL, kind: "heat" as const, id: "heat" },
  ...TITLES.map(([level, id]): Unlock => ({ level, kind: "title", id }))
].sort((a, b) => a.level - b.level);

export const lockedCards = (level: number): string[] => CARD_UNLOCKS.filter(([at]) => at > level).map(([, id]) => id);
export const unlocksBetween = (from: number, to: number): Unlock[] => UNLOCKS.filter((u) => u.level > from && u.level <= to);
export const titleOf = (level: number): string | null => [...TITLES].reverse().find(([at]) => at <= level)?.[1] ?? null;

// ---- the Hall ----

export const hallRank = (a: Account, id: string): number => a.hall[id] ?? 0;
export const hallPrice = (def: HallDef, rank: number): number => def.cost * rank;
/** Embers spent in the Hall (what a refund gives back). */
export const hallSpent = (a: Account): number => HALL.reduce((n, d) => { let s = 0; for (let r = 1; r <= hallRank(a, d.id); r++) s += hallPrice(d, r); return n + s; }, 0);

export function buyHall(a: Account, id: string): boolean {
  const def = HALL.find((d) => d.id === id);
  if (!def || renownLevel(a.renown).level < def.level) return false;
  const rank = hallRank(a, id);
  if (rank >= def.ranks) return false;
  const price = hallPrice(def, rank + 1);
  if (a.embers < price) return false;
  a.embers -= price;
  a.hall[id] = rank + 1;
  return true;
}
/** Every ember back, every rank cleared (free, any time). */
export function refundHall(a: Account): number { const back = hallSpent(a); a.embers += back; a.hall = {}; return back; }

export interface HallBonus { hp: number; dmg: number; haste: number; crit: number; speed: number; pickup: number; area: number; regen: number; xp: number; gold: number; reroll: number }
export function hallBonus(hall: Record<string, number>): HallBonus {
  const b: HallBonus = { hp: 0, dmg: 0, haste: 0, crit: 0, speed: 0, pickup: 0, area: 0, regen: 0, xp: 0, gold: 0, reroll: 0 };
  for (const d of HALL) b[d.stat] += d.per * Math.max(0, Math.min(d.ranks, Math.floor(hall[d.id] ?? 0)));
  return b;
}

// ---- Heat ----

export const heatOf = (heat: Record<string, number>): number => PACTS.reduce((n, p) => n + Math.max(0, Math.min(p.ranks, Math.floor(heat[p.id] ?? 0))), 0);
export const pactRank = (heat: Record<string, number>, id: string): number => { const p = PACTS.find((x) => x.id === id); return p ? Math.max(0, Math.min(p.ranks, Math.floor(heat[id] ?? 0))) : 0; };
export function setPact(a: Account, id: string, rank: number): void {
  const p = PACTS.find((x) => x.id === id);
  if (!p || renownLevel(a.renown).level < HEAT_LEVEL) return;
  a.heat[id] = Math.max(0, Math.min(p.ranks, Math.floor(rank)));
}

/**
 * A stage's mods with the account on top: the Hall's bonuses for the hero (health as a share of the class's), the cards still
 * locked, and the Heat pacts on the monsters.
 */
export function withAccount(mods: RunMods, classHp: number, hall: Record<string, number>, renown: number, heat: Record<string, number>): RunMods {
  const b = hallBonus(hall);
  const r = (id: string) => pactRank(heat, id);
  const locked = lockedCards(renownLevel(renown).level);
  return {
    ...mods,
    hp: mods.hp + Math.round((classHp * b.hp) / 100) - Math.round(((classHp + mods.hp) * 15 * r("frail")) / 100),
    dmg: mods.dmg + b.dmg, haste: mods.haste + b.haste, crit: mods.crit + b.crit, speed: mods.speed + b.speed,
    pickup: mods.pickup + b.pickup, area: mods.area + b.area, regen: mods.regen + b.regen,
    foeHp: Math.round(mods.foeHp * (1 + 0.12 * r("hardened"))), foeDmg: Math.round(mods.foeDmg * (1 + 0.1 * r("fury"))),
    foeSpeed: Math.round(mods.foeSpeed * (1 + 0.05 * r("hasted"))),
    bossHp: Math.round(mods.bossHp * (1 + 0.12 * r("hardened") + 0.25 * r("tyrant"))), bossDmg: Math.round(mods.bossDmg * (1 + 0.1 * r("fury"))),
    ...(locked.length ? { locked } : {})
  };
}
/** More monsters for the Hordes pact (15% a rank). */
export function heatWaves(waves: SpawnEvent[], heat: Record<string, number>): SpawnEvent[] {
  const k = 1 + 0.15 * pactRank(heat, "hordes");
  return k === 1 ? waves : waves.map((e) => (e.n > 1 || e.p === "ring" ? { ...e, n: Math.max(1, Math.round(e.n * k)) } : e));
}

// ---- after a run ----

export interface AccountGain { renown: number; embers: number; levelBefore: number; levelAfter: number; unlocked: Unlock[]; heat: number; bestHeat: boolean; bounties: BountyPaid[]; bountyBonus: number; /** Shinies, once the shop is open. */ shinies: number }
/** What a finished run brings to the account (a RunState fits). */
export interface RunTally { kills: number; /** Set by a one-minute fight (blitz.ts paidKills). */ blitz?: unknown; elites: number; mods?: { twist?: string } | null; shrines?: { got: boolean }[]; feats?: { level: number }[] }

/** Renown and embers a one-minute fight pays, in percent of a stage's. Three wins now fit where two did, so at 100 the Hall's long
 * climb would go 2.3 times as fast an hour as with the longer fights; 67 keeps it at one and a half times. One number (Kevin's call). */
export const BLITZ_LONG_PAY = 67;

/** Renown and embers for a finished campaign or co-op run (wins count most; a loss still moves you on). */
export function grantRun(a: Account, run: RunTally, stage: { id: string; level: number; kind: string }, won: boolean, heat: number, day: string = gameDay(), coop = false): AccountGain {
  const kind = stage.kind === "dungeon" ? 1.6 : stage.kind === "zone" ? 1.3 : stage.kind === "elite" ? 1.15 : 1;
  const heatK = 1 + 0.1 * heat;
  const pay = run.blitz ? BLITZ_LONG_PAY / 100 : 1;
  const renown = Math.round((paidKills(run) * 0.6 + run.elites * 25 + (won ? 120 + stage.level * 4 : 40) * kind) * heatK * pay);
  const embers = Math.round((4 + paidKills(run) / 30 + run.elites * 2 + (won ? 10 + stage.level / 3 : 0) * kind) * heatK * pay);
  const levelBefore = renownLevel(a.renown).level;
  // today's bounties: what this run counts toward, paid in embers once done
  const b = trackBounties(a.bounty, day, levelBefore, {
    kills: run.kills, elites: run.elites, won, twist: !!run.mods?.twist, shrines: run.shrines?.filter((s) => s.got).length ?? 0,
    feats: run.feats?.reduce((n, f) => n + f.level, 0) ?? 0, big: stage.kind === "zone" || stage.kind === "dungeon", heat
  });
  a.bounty = b.state;
  const bountyEmbers = b.paid.reduce((n, p) => n + p.embers, 0) + b.bonus;
  a.renown += renown; a.embers += embers + bountyEmbers;
  const life = a.life ?? newLife();
  life.runs++; life.kills += run.kills; life.elites += run.elites; life.shrines += run.shrines?.filter((s) => s.got).length ?? 0;
  if (won) { life.wins++; if (coop) life.coopWins++; if (stage.kind === "raid") life.raidWins++; }
  if (b.bonus > 0) life.bountyDays++;
  a.life = life;
  const levelAfter = renownLevel(a.renown).level;
  const bestHeat = won && heat > (a.bestHeat[stage.id] ?? 0);
  if (bestHeat) a.bestHeat[stage.id] = heat;
  const shinies = runShinies(a, { bounties: b.paid.length, all: b.bonus > 0, zoneBoss: won && stage.kind === "zone" ? stage.id : null });
  return { shinies, renown, embers, levelBefore, levelAfter, unlocked: unlocksBetween(levelBefore, levelAfter), heat, bestHeat, bounties: b.paid, bountyBonus: b.bonus };
}
/** Heat's share of experience and gold: +5% a point. */
export const heatRewardPct = (heat: number): number => 5 * heat;

// ---- saving ----

const KEY = "trashpull.account.v1";
const counts = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  if (v && typeof v === "object") for (const [k, n] of Object.entries(v as Record<string, unknown>)) if (typeof n === "number" && Number.isFinite(n) && /^[a-z_0-9-]{1,24}$/.test(k)) out[k] = Math.max(0, Math.floor(n));
  return out;
};
export function parseAccount(text: string | null): Account {
  try {
    const raw = JSON.parse(text ?? "null") as Partial<Account> | null;
    if (!raw || raw.v !== 1) return newAccount();
    const num = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);
    const bounty = parseBountyDay(raw.bounty);
    const life = raw.life && typeof raw.life === "object" ? Object.fromEntries(LIFE_KEYS.map((k) => [k, num((raw.life as unknown as Record<string, unknown>)[k])])) as unknown as Life : null;
    const streakPaid = parseStreakPaid(raw.streakPaid);
    const calendar = parseCalendar(raw.calendar);
    const signIn = parseSignIn(raw.signIn), season = parseSeason(raw.season), cosmetics = parseCosmetics(raw.cosmetics), codex = parseCodex(raw.codex), events = parseEvents(raw.events), festivals = parseFestivals(raw.festivals);
    const shiny = parseWallet(raw.shiny);
    return { v: 1, renown: num(raw.renown), embers: num(raw.embers), hall: counts(raw.hall), heat: counts(raw.heat), bestHeat: counts(raw.bestHeat), oldRaids: typeof raw.oldRaids === "boolean" ? raw.oldRaids : (life?.raidWins ?? 0) > 0, ...(bounty ? { bounty } : {}), ...(life ? { life } : {}), ...(streakPaid ? { streakPaid } : {}), ...(calendar ? { calendar } : {}),
      ...(shiny ? { shiny } : {}), ...(signIn ? { signIn } : {}), ...(season ? { season } : {}), ...(cosmetics ? { cosmetics } : {}), ...(codex ? { codex } : {}), ...(events ? { events } : {}), ...(festivals ? { festivals } : {}) };
  } catch { return newAccount(); }
}
export async function readAccount(): Promise<Account> { try { return parseAccount(await AsyncStorage.getItem(KEY)); } catch { return newAccount(); } }
export async function writeAccount(a: Account): Promise<void> { try { await AsyncStorage.setItem(KEY, JSON.stringify(a)); } catch { /* a full disk loses only this */ } }

/** What a co-op partner's phone needs to build my hero the same way: my Hall ranks and renown (the relay passes it on).
 * 1.3: also the title and nameplate frame I show in the party list (looks only: an older phone ignores them). */
export interface SeatAccount { hall: Record<string, number>; renown: number; title?: string; frame?: string;
  /** What my hero wears from the shop, for my partners' phones to draw (game/shop.ts seatWear checks it; looks only). */
  wear?: Wear;
  /** 1.2: the new weapons are open on this phone (game/unlocks.ts): a party run has them only when every seat says so. */
  arsenal?: boolean;
  /** This game deals a party's level-up cards at full speed behind a shield (engine CARD_SHIELD): a party does only when every seat says so. */
  shield?: boolean;
  /** This game's cards know the class cards a hero already holds (engine PartyRun.held): again only when every seat says so. */
  held?: boolean;
  /** The class powers are open on this phone (game/unlocks.ts), like `arsenal`. */
  powers?: boolean }
const shortId = (v: unknown): string | undefined => (typeof v === "string" && /^[a-z_0-9-]{1,24}$/.test(v) ? v : undefined);
export const seatAccountOf = (raw: unknown): SeatAccount => {
  const r = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const title = shortId(r["title"]), frame = shortId(r["frame"]), w = r["wear"] && typeof r["wear"] === "object" ? r["wear"] as Record<string, unknown> : {}, wear: Wear = {};
  for (const kind of ["set", "back", "pet", "finish", "trail", "pull", "crown"] as const) { const id = shortId(w[kind]); if (id) wear[kind] = id; }
  return { hall: counts(r["hall"]), renown: typeof r["renown"] === "number" && Number.isFinite(r["renown"]) ? Math.max(0, Math.floor(r["renown"])) : 0, ...(title ? { title } : {}), ...(frame ? { frame } : {}), ...(Object.keys(wear).length ? { wear } : {}), ...(r["shield"] === true ? { shield: true } : {}), ...(r["held"] === true ? { held: true } : {}), ...(r["arsenal"] === true ? { arsenal: true } : {}), ...(r["powers"] === true ? { powers: true } : {}) };
};
