// The sign-in gifts (Kevin, 23 December 2026: "a launch sign in bonus? maybe bonuses for sign in streaks?"). Opening the game
// and pressing one button gives, for that local day:
// - the 7-day return calendar's embers (returnCalendar.ts, unchanged: days need not be in a row, a missed day costs nothing);
// - a step of the sign-in streak, with a prize at each milestone below. One missed day a week is forgiven (a rest day), so a
//   busy evening does not end a long streak;
// - while a dated event with gifts runs (game/events.ts FestivalDef.gifts: The Great Pull), that event's next gift. It follows
//   the event's first day, so it moves with the launch.
// Account-side only: nothing here touches a fight, the daily crypt or a board. Amounts and prizes are the tables below and in
// events.ts, and nothing else reads them.
import type { Account } from "../campaign/account";
import { grantCosmetic } from "./cosmetics";
import { EVENTS, festivalPhase, festivalState, type FestivalDef, type Gift } from "./events";
import { CALENDAR_EMBERS, calendarToday, claimCalendar } from "./returnCalendar";
import { SHINY_PAY, earnShinies } from "./shinies";

export const SIGN_IN_STREAK: readonly { days: number; gift: Gift }[] = [
  { days: 3, gift: { k: "embers", n: 30 } },
  { days: 7, gift: { k: "title", id: "early_bird" } },
  { days: 14, gift: { k: "frame", id: "hearth" } },
  { days: 21, gift: { k: "embers", n: 100 } },
  { days: 30, gift: { k: "look", id: "moonlit" } },
  { days: 60, gift: { k: "title", id: "old_faithful" } },
  { days: 100, gift: { k: "frame", id: "centennial" } }
];
/** A second missed day within this many days of the last forgiven one ends the streak. */
export const REST_EVERY = 7;

export interface SignInState {
  /** The last day signed in, and the days in the streak that day ended. */
  last: string; streak: number; best: number;
  /** The last day a missed day was forgiven. */
  rest?: string;
  /** The milestones paid in this streak. */
  paid: number[];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const between = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Signs in on `today`: the streak goes on, uses its rest day, or starts over. */
export function nextSignIn(s: SignInState | undefined, today: string): SignInState {
  if (!s) return { last: today, streak: 1, best: 1, paid: [] };
  const gap = between(s.last, today);
  if (gap === 0) return s;
  const rested = gap === 2 && (!s.rest || between(s.rest, today) >= REST_EVERY);
  if (gap !== 1 && !rested) return { last: today, streak: 1, best: s.best, paid: [], ...(s.rest ? { rest: s.rest } : {}) };
  const streak = s.streak + 1;
  return { ...s, last: today, streak, best: Math.max(s.best, streak), ...(rested ? { rest: today } : {}) };
}

/** The streak as it stands on `today`, before or after signing in (0: the next sign-in starts a new one). */
export function streakNow(s: SignInState | undefined, today: string): number {
  if (!s) return 0;
  return s.last === today ? s.streak : nextSignIn(s, today).streak - 1;
}
export const nextMilestone = (streak: number) => SIGN_IN_STREAK.find((m) => m.days > streak) ?? null;

/** The live event that gives something for signing in, and which of its gifts comes next (null: none, or all of them taken). */
export function eventGift(a: Account, today: string): { def: FestivalDef; index: number; open: boolean } | null {
  const def = EVENTS.find((d) => d.gifts?.length && festivalPhase(d, today) === "live");
  if (!def) return null;
  const got = festivalState(a, def).gifts;
  return { def, index: got?.n ?? 0, open: (got?.n ?? 0) < def.gifts!.length && got?.last !== today };
}

export const giftsOpen = (a: Account, today: string): boolean => calendarToday(a.calendar, today).open || (eventGift(a, today)?.open ?? false);

/** What one press gave, for the page to show. */
export interface Given { calendar: number; /** Shinies for the calendar's seventh day. */ shinies: number; streak: number; rested: boolean; milestones: { days: number; gift: Gift }[]; event?: { def: FestivalDef; index: number; gift: Gift } }

/** Claims everything today has to give; the same account and null when it was all claimed already. */
export function claimDaily(account: Account, today: string): { account: Account; given: Given | null } {
  if (!giftsOpen(account, today)) return { account, given: null };
  const seventh = calendarToday(account.calendar, today).day === CALENDAR_EMBERS.length;
  const { account: after, embers } = claimCalendar(account, today);
  const a: Account = { ...after, ...(after.cosmetics ? { cosmetics: { ...after.cosmetics, titles: [...after.cosmetics.titles], frames: [...after.cosmetics.frames], looks: [...after.cosmetics.looks] } } : {}) };
  const give = (g: Gift) => { if (g.k === "embers") a.embers += g.n; else grantCosmetic(a, g.k, g.id); };
  const before = a.signIn;
  const s = nextSignIn(before, today);
  const milestones = SIGN_IN_STREAK.filter((m) => m.days <= s.streak && !s.paid.includes(m.days));
  milestones.forEach((m) => give(m.gift));
  a.signIn = { ...s, paid: [...s.paid, ...milestones.map((m) => m.days)] };
  const given: Given = { calendar: embers, shinies: embers && seventh ? earnShinies(a, SHINY_PAY.calendarWeek) : 0, streak: s.streak, rested: s.rest === today && before?.rest !== today, milestones: [...milestones] };
  const ev = eventGift(a, today);
  if (ev?.open) {
    const gift = ev.def.gifts![ev.index]!;
    give(gift);
    a.festivals = { ...(a.festivals ?? {}), [ev.def.id]: { ...festivalState(a, ev.def), gifts: { n: ev.index + 1, last: today } } };
    given.event = { def: ev.def, index: ev.index, gift };
  }
  return { account: a, given };
}

export function parseSignIn(raw: unknown): SignInState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 1 ? Math.floor(v) : null);
  const streak = n(r["streak"]);
  if (streak === null || typeof r["last"] !== "string" || !DAY.test(r["last"])) return null;
  const paid = Array.isArray(r["paid"]) ? r["paid"].filter((x): x is number => SIGN_IN_STREAK.some((m) => m.days === x)) : [];
  return { last: r["last"], streak, best: Math.max(streak, n(r["best"]) ?? 1), paid: [...new Set(paid)], ...(typeof r["rest"] === "string" && DAY.test(r["rest"]) ? { rest: r["rest"] } : {}) };
}
