// Trash Pull 1.2 "Full Party": the weekly crypt. One harder crypt a week, the same for every player: the daily crypt rush built
// from the week's seed, with tougher monsters and a tougher Crypt Lord. The first finished run of the week pays an ember
// chest; the week's best score is kept on the phone. It never reaches the daily board or the bot: the daily crypt is unchanged.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createDailyRun, dayKey, fnv1a32, type HeroId, type RunState } from "../play/engine";
import type { Account } from "../campaign/account";
import { SHINY_PAY, earnShinies } from "./shinies";

/** Embers for the week's first finished weekly crypt. */
export const WEEKLY_CHEST = 60;
/** How much tougher than a daily crypt: monsters' Health and damage, and the Crypt Lord's Health (percent points). */
export const WEEKLY_HARDER = { foeHp: 30, foeDmg: 20, bossHp: 6 };

/** The week of a moment: the Monday (YYYY-MM-DD) of its Dungeon day, so the week turns with the daily crypt. */
export function weekKey(now: Date): string {
  const day = dayKey(now);
  const d = new Date(`${day}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - back * 86_400_000).toISOString().slice(0, 10);
}
export const weeklySeed = (week: string): number => fnv1a32(`trashpull-weekly:${week}`) || 1;

/** The week's crypt for a hero: the daily rush from the week's seed, made tougher. */
export function createWeeklyRun(week: string, hero: HeroId): RunState {
  const run = createDailyRun(weeklySeed(week), hero);
  const mods = run.mods!;
  run.mods = { ...mods, foeHp: mods.foeHp + WEEKLY_HARDER.foeHp, foeDmg: mods.foeDmg + WEEKLY_HARDER.foeDmg, bossHp: mods.bossHp + WEEKLY_HARDER.bossHp };
  return run;
}

export interface WeeklyRecord { week: string; best: number; chest: boolean }
const KEY = "trashpull.weekly.v1";

export function parseWeekly(raw: unknown, week: string): WeeklyRecord {
  const r = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  if (r["week"] !== week) return { week, best: 0, chest: false };
  const best = typeof r["best"] === "number" && Number.isFinite(r["best"]) && r["best"] > 0 ? Math.round(r["best"]) : 0;
  return { week, best, chest: r["chest"] === true };
}
export async function readWeekly(week: string): Promise<WeeklyRecord> {
  try { return parseWeekly(JSON.parse((await AsyncStorage.getItem(KEY)) ?? "null"), week); } catch { return { week, best: 0, chest: false }; }
}
async function writeWeekly(r: WeeklyRecord): Promise<void> { try { await AsyncStorage.setItem(KEY, JSON.stringify(r)); } catch { /* not kept */ } }

/** A finished weekly run: the week's best, and the chest the first time this week (a run with a score). Returns the new record and what was paid. */
export function finishWeekly(record: WeeklyRecord, account: Account, score: number): { record: WeeklyRecord; account: Account; embers: number; shinies: number } {
  // a run quit before scoring a point never opens the chest
  if (score <= 0) return { record, account, embers: 0, shinies: 0 };
  const embers = record.chest ? 0 : WEEKLY_CHEST;
  const after = embers ? { ...account, embers: account.embers + embers } : account, shinies = embers ? earnShinies(after, SHINY_PAY.weekly) : 0;
  return { record: { ...record, best: Math.max(record.best, Math.round(score)), chest: true }, account: after, embers, shinies };
}

/** Saves a finished weekly run to the phone and the account. */
export async function saveWeekly(week: string, score: number, readAccount: () => Promise<Account>, writeAccount: (a: Account) => Promise<void>): Promise<{ best: number; embers: number; shinies: number }> {
  const [rec, acc] = await Promise.all([readWeekly(week), readAccount()]);
  const out = finishWeekly(rec, acc, score);
  await writeWeekly(out.record);
  if (out.embers) await writeAccount(out.account);
  return { best: out.record.best, embers: out.embers, shinies: out.shinies };
}
