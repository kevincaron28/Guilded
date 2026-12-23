// Trash Pull 1.3 "Season of Frost": the codex. Every monster met, boss beaten and weapon used in a finished run (crypt,
// campaign, co-op, Endless Horde, event) is written in the codex; each new entry pays a few embers once. Embers paid in a
// local day are capped (CODEX_DAILY): what is over the cap waits and is paid on the next days, so nothing is lost and a
// burst of discoveries cannot flood the account. Saved in the account; nothing leaves the phone.
import { BOSSES, MONSTERS, WEAPONS, type RunState } from "../play/engine";
import type { Account } from "../campaign/account";

export type CodexKind = "m" | "b" | "w";
export interface CodexState { m: string[]; b: string[]; w: string[]; day: string; paid: number; owed: number }
export const newCodex = (): CodexState => ({ m: [], b: [], w: [], day: "", paid: 0, owed: 0 });

/** Embers a first discovery pays: a monster, a boss, a weapon. */
export const CODEX_PAY: Record<CodexKind, number> = { m: 4, b: 12, w: 6 };
/** The most codex embers paid in one local day. */
export const CODEX_DAILY = 60;

/** What a finished run shows the codex (a RunState fits). */
export type CodexRun = Partial<Pick<RunState, "waves" | "tick" | "weapons" | "boss" | "bossDown" | "bossSpawned" | "monsters">>;

/** Monsters a boss's attacks bring (play/engine.ts: "imps", "spiderlings", "bats"; "summon" brings the boss's own adds). */
const SUMMONS: Record<string, string> = { imps: "cinder_imp", spiderlings: "spiderling", bats: "bat" };

/** The monsters that came (waves due by the run's last step, those still standing, a boss's summons), the boss if it fell,
 * and the weapons held. */
export function runFinds(run: CodexRun): Record<CodexKind, string[]> {
  const tick = run.tick ?? 0;
  const m = new Set<string>();
  for (const e of run.waves ?? []) { if (e.t > tick) continue; const def = MONSTERS[e.m]; if (def) m.add(def.id); }
  for (const x of run.monsters ?? []) { const def = x.boss ? undefined : MONSTERS[x.k]; if (def) m.add(def.id); }
  const boss = run.bossSpawned && run.boss ? BOSSES.find((x) => x.id === run.boss) : undefined;
  if (boss) for (const at of [...boss.attacks, ...(boss.phases?.flat() ?? [])]) {
    const id = at === "summon" ? boss.adds : SUMMONS[at];
    if (id && MONSTERS.some((d) => d.id === id)) m.add(id);
  }
  const b = run.bossDown && run.boss && BOSSES.some((x) => x.id === run.boss) ? [run.boss] : [];
  const w = [...new Set((run.weapons ?? []).map((x) => x.id).filter((id) => WEAPONS.some((d) => d.id === id)))];
  return { m: [...m], b, w };
}

export interface CodexGain { found: { k: CodexKind; id: string }[]; embers: number }
/** Writes a run's finds in the codex and pays what today's cap allows (new finds and anything still owed). */
export function discover(a: Account, run: CodexRun, today: string): CodexGain {
  const c: CodexState = a.codex ? { ...a.codex, m: [...a.codex.m], b: [...a.codex.b], w: [...a.codex.w] } : newCodex();
  if (c.day !== today) { c.day = today; c.paid = 0; }
  const finds = runFinds(run);
  const found: CodexGain["found"] = [];
  for (const k of ["m", "b", "w"] as const) for (const id of finds[k]) if (!c[k].includes(id)) { c[k].push(id); found.push({ k, id }); c.owed += CODEX_PAY[k]; }
  const embers = Math.max(0, Math.min(c.owed, CODEX_DAILY - c.paid));
  c.owed -= embers; c.paid += embers;
  a.embers += embers;
  if (found.length || embers || a.codex) a.codex = c;
  return { found, embers };
}

export const codexHas = (c: CodexState | undefined, k: CodexKind, id: string): boolean => !!c && c[k].includes(id);

export function parseCodex(raw: unknown): CodexState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && /^[a-z_0-9-]{1,32}$/.test(x)))] : []);
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  const day = typeof r["day"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r["day"]) ? r["day"] : "";
  return { m: ids(r["m"]), b: ids(r["b"]), w: ids(r["w"]), day, paid: day ? Math.min(CODEX_DAILY, num(r["paid"])) : 0, owed: Math.min(5000, num(r["owed"])) };
}
