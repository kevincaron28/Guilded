// Daily bounties (Kevin, 10 December 2026: "very repetitive", part D): three small goals a day, the same for every player on
// that local date, counted over every campaign and co-op run and paying embers when done (a bonus when all three are).
// Account-side only: the daily crypt and the bot never see them.
import type { Lang } from "../i18n";

export type BountyKind = "kills" | "elites" | "wins" | "twist" | "shrines" | "feats" | "big" | "heat";
export interface Bounty { kind: BountyKind; need: number; embers: number }
/** A day's bounties, fixed when the day's first look makes them (a renown level gained mid-day doesn't reshuffle them). */
export interface BountyDay { day: string; list: Bounty[]; got: number[]; paid: boolean[] }
/** What one finished run counts toward. */
export interface BountyFacts { kills: number; elites: number; won: boolean; twist: boolean; shrines: number; feats: number; big: boolean; heat: number }

/** Embers for finishing all three in a day. */
export const BOUNTY_BONUS = 30;
const HEAT_LEVEL = 6;

/** Per kind: the sizes it comes in and what each pays. */
const KINDS: { kind: BountyKind; sizes: [number, number][]; minRenown?: number }[] = [
  { kind: "kills", sizes: [[1000, 20], [1800, 30], [3000, 40]] },
  { kind: "elites", sizes: [[4, 20], [8, 30]] },
  { kind: "wins", sizes: [[2, 20], [4, 35]] },
  { kind: "twist", sizes: [[1, 20], [2, 30]] },
  { kind: "shrines", sizes: [[2, 20], [4, 30]] },
  { kind: "feats", sizes: [[3, 20], [6, 30]] },
  { kind: "big", sizes: [[1, 35]] },
  { kind: "heat", sizes: [[1, 35]], minRenown: HEAT_LEVEL }
];

/** The player's local date, YYYY-MM-DD. */
export function dayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rng(seed: number): () => number {
  let x = seed || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}

/** Today's three bounties (no Heat bounty before Heat opens). */
export function bountiesFor(day: string, renownLevel: number): Bounty[] {
  const r = rng(hash(`trashpull-bounty:${day}`));
  const pool = KINDS.filter((k) => !k.minRenown || renownLevel >= k.minRenown);
  const out: Bounty[] = [];
  while (out.length < 3 && pool.length) {
    const k = pool.splice(Math.floor(r() * pool.length), 1)[0]!;
    const [need, embers] = k.sizes[Math.floor(r() * k.sizes.length)]!;
    out.push({ kind: k.kind, need, embers });
  }
  return out;
}

const amount = (kind: BountyKind, f: BountyFacts): number => {
  switch (kind) {
    case "kills": return f.kills;
    case "elites": return f.elites;
    case "wins": return f.won ? 1 : 0;
    case "twist": return f.won && f.twist ? 1 : 0;
    case "shrines": return f.shrines;
    case "feats": return f.feats;
    case "big": return f.won && f.big ? 1 : 0;
    case "heat": return f.won && f.heat > 0 ? 1 : 0;
  }
};

/** Today's progress, starting fresh on a new day. */
export function bountyDay(saved: BountyDay | undefined, day: string, renownLevel: number): BountyDay {
  return saved && saved.day === day ? saved : { day, list: bountiesFor(day, renownLevel), got: [0, 0, 0], paid: [false, false, false] };
}

export interface BountyPaid { kind: BountyKind; need: number; embers: number }
/** Count a run toward today's bounties; returns the ones it finished (and the all-three bonus as embers). */
export function trackBounties(saved: BountyDay | undefined, day: string, renownLevel: number, f: BountyFacts): { state: BountyDay; paid: BountyPaid[]; bonus: number } {
  const state = bountyDay(saved, day, renownLevel);
  const paid: BountyPaid[] = [];
  state.list.forEach((b, i) => {
    if (state.paid[i]) return;
    state.got[i] = Math.min(b.need, (state.got[i] ?? 0) + amount(b.kind, f));
    if (state.got[i]! >= b.need) { state.paid[i] = true; paid.push({ ...b }); }
  });
  const bonus = paid.length && state.paid.every(Boolean) ? BOUNTY_BONUS : 0;
  return { state, paid, bonus };
}

/** A saved day read back safely. */
export function parseBountyDay(v: unknown): BountyDay | undefined {
  if (!v || typeof v !== "object") return undefined;
  const r = v as Record<string, unknown>;
  if (typeof r["day"] !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r["day"]) || !Array.isArray(r["got"]) || !Array.isArray(r["paid"])) return undefined;
  const got = [0, 1, 2].map((i) => { const n = (r["got"] as unknown[])[i]; return typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0; });
  const paid = [0, 1, 2].map((i) => (r["paid"] as unknown[])[i] === true);
  const list = Array.isArray(r["list"]) ? (r["list"] as unknown[]).flatMap((x): Bounty[] => {
    const b = x as Record<string, unknown> | null;
    const kind = b?.["kind"], need = b?.["need"], embers = b?.["embers"];
    return typeof kind === "string" && kind in WORDS && typeof need === "number" && need >= 1 && need <= 100_000 && typeof embers === "number" && embers >= 0 && embers <= 100
      ? [{ kind: kind as BountyKind, need: Math.floor(need), embers: Math.floor(embers) }] : [];
  }).slice(0, 3) : [];
  if (list.length !== 3) return undefined;
  return { day: r["day"], list, got, paid };
}

const WORDS: Record<BountyKind, { en: string; fr: string }> = {
  kills: { en: "Slay {n} monsters", fr: "Tue {n} monstres" },
  elites: { en: "Slay {n} elites", fr: "Tue {n} élites" },
  wins: { en: "Win {n} stages", fr: "Gagne {n} étapes" },
  twist: { en: "Win {n} stages with a twist", fr: "Gagne {n} étapes avec une variante" },
  shrines: { en: "Take {n} shrine deals", fr: "Accepte {n} marchés d'autel" },
  feats: { en: "Pick {n} class feats", fr: "Choisis {n} dons de classe" },
  big: { en: "Win a zone boss or dungeon stage", fr: "Gagne une étape de boss de zone ou de donjon" },
  heat: { en: "Win a stage with Heat on", fr: "Gagne une étape avec de la chaleur" }
};
export const bountyText = (lang: Lang, b: { kind: BountyKind; need: number }): string => (b.kind === "twist" && b.need === 1 ? { en: "Win a stage with a twist", fr: "Gagne une étape avec une variante" }[lang] : WORDS[b.kind][lang].replace("{n}", String(b.need)));
