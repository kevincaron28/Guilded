import {
  ENGINE_VERSION, blessingDef, cardDef, dailySeed, enemyDef, fxText, heroDef, replay, type FightEvent, type Lang, type Offer, type RunState
} from "./engine";

// Daily Dungeon Run in the phone (docs/plans/DAILY_DUNGEON_RUN.md section 7): the bot's answer, the run saved on the phone after
// every pick, and the words for the fight lines. No React here, so vitest checks it.

export interface DailyRunMine { day: string; picks: number[]; finished: boolean; won: boolean; rooms: number; hero: string | null; score: number }
export interface DailyRunView {
  enabled: boolean;
  member: boolean;
  day: string;
  seed: number;
  engineVersion: number;
  nextDayAt: string;
  me: DailyRunMine | null;
  streak: { current: number; best: number };
  board: { name: string; score: number; won: boolean; rooms: number; hero: string | null; me: boolean }[];
  week: { name: string; total: number; runs: number; me: boolean }[];
}

const record = (value: unknown): Record<string, unknown> | null => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
const int = (value: unknown): number | null => typeof value === "number" && Number.isInteger(value) ? value : null;
const text = (value: unknown, max = 60): string => typeof value === "string" ? value.slice(0, max) : "";
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const picksOf = (value: unknown): number[] | null => Array.isArray(value) && value.length <= 5 && value.every((pick) => pick === 0 || pick === 1 || pick === 2) ? value as number[] : null;

/** The bot's GET/POST answer; null when it is not one (an older bot answers 404 and the app offers practice). */
export function parseDailyRun(body: unknown): DailyRunView | null {
  const row = record(body);
  if (!row || typeof row.day !== "string" || !DAY.test(row.day) || int(row.seed) === null || int(row.engineVersion) === null) return null;
  const me = record(row.me);
  const mePicks = me ? picksOf(me.picks) : null;
  const streak = record(row.streak);
  const list = (value: unknown) => Array.isArray(value) ? value.slice(0, 50).map(record).filter((entry): entry is Record<string, unknown> => !!entry) : [];
  return {
    enabled: row.enabled !== false,
    member: row.member === true,
    day: row.day,
    seed: int(row.seed)! >>> 0,
    engineVersion: int(row.engineVersion)!,
    nextDayAt: text(row.nextDayAt, 40),
    me: me && typeof me.day === "string" && DAY.test(me.day) && mePicks ? {
      day: me.day, picks: mePicks, finished: me.finished === true, won: me.won === true, rooms: int(me.rooms) ?? 0,
      hero: typeof me.hero === "string" ? me.hero : null, score: int(me.score) ?? 0
    } : null,
    streak: { current: int(streak?.current) ?? 0, best: int(streak?.best) ?? 0 },
    board: list(row.board).map((entry) => ({ name: text(entry.name), score: int(entry.score) ?? 0, won: entry.won === true, rooms: int(entry.rooms) ?? 0, hero: typeof entry.hero === "string" ? entry.hero : null, me: entry.me === true })),
    week: list(row.week).map((entry) => ({ name: text(entry.name), total: int(entry.total) ?? 0, runs: int(entry.runs) ?? 0, me: entry.me === true }))
  };
}

/** A run kept on the phone after every pick, so closing the app mid-run (a raid pull) loses nothing. */
export interface SavedRun {
  /** "practice" runs are never sent. */
  mode: "daily" | "practice";
  day: string;
  seed: number;
  picks: number[];
  /** The guild server the daily run counts for. */
  guild: string | null;
  /** How many picks the bot already has. */
  sent: number;
}

export function parseSavedRun(raw: string | null): SavedRun | null {
  if (!raw) return null;
  try {
    const row = record(JSON.parse(raw));
    const picks = picksOf(row?.picks);
    if (!row || !picks || (row.mode !== "daily" && row.mode !== "practice") || typeof row.day !== "string" || int(row.seed) === null) return null;
    return { mode: row.mode, day: row.day, seed: int(row.seed)! >>> 0, picks, guild: typeof row.guild === "string" ? row.guild : null, sent: Math.min(picks.length, int(row.sent) ?? 0) };
  } catch { return null; }
}

/** The run a saved game describes, replayed with the engine (null if it no longer replays, for example after an engine change). */
export const runOf = (saved: Pick<SavedRun, "seed" | "picks">): RunState | null => replay(saved.seed, saved.picks);

export type DailyDoor =
  /** Signed out, a sample guild, an older bot or the game is off: practice only. */
  | { kind: "practice" }
  /** The app's engine differs from the bot's: update the app; practice still works. */
  | { kind: "update" }
  | { kind: "start"; day: string; seed: number }
  | { kind: "resume"; day: string; seed: number; picks: number[] }
  | { kind: "done"; day: string; score: number; won: boolean; rooms: number };

/** What today's door offers, from the bot's answer and the run saved on this phone. The bot's picks win over the phone's when longer. */
export function dailyDoor(view: DailyRunView | null, saved: SavedRun | null): DailyDoor {
  if (!view || !view.enabled || !view.member) return { kind: "practice" };
  if (view.engineVersion !== ENGINE_VERSION) return { kind: "update" };
  const me = view.me;
  if (me?.finished) return { kind: "done", day: me.day, score: me.score, won: me.won, rooms: me.rooms };
  const day = me?.day ?? view.day;
  const seed = dailySeed(day);
  const local = saved && saved.mode === "daily" && saved.day === day ? saved.picks : [];
  const server = me?.picks ?? [];
  // The longer list wins when one extends the other (the phone may be ahead after a lost connection).
  const extendsServer = server.every((pick, index) => local[index] === pick);
  const picks = extendsServer && local.length > server.length ? local : server;
  return picks.length ? { kind: "resume", day, seed, picks } : { kind: "start", day, seed };
}

// ---- words ----

export const FIGHT_LINE_MS = 1600;
export const FAST_LINE_MS = 550;

const W = {
  damage: { en: "{n} damage", fr: "{n} dégâts" },
  block: { en: "+{n} Block", fr: "+{n} Armure" },
  heal: { en: "+{n} Health", fr: "+{n} Vie" },
  poison: { en: "Poison: {n} damage", fr: "Poison : {n} dégâts" },
  stunned: { en: "Stunned, loses the turn", fr: "Étourdi, perd son tour" },
  laststand: { en: "Last Stand! You hold on at 1 Health", fr: "Dernier rempart ! Tu tiens à 1 Vie" },
  thorns: { en: "Thorns: {n} damage back", fr: "Épines : {n} dégâts renvoyés" },
  you: { en: "You", fr: "Toi" }
} as const;
const fill = (template: string, n: number) => template.replace("{n}", String(n));

export function cardName(id: string, lang: Lang): string { return cardDef(id)?.name[lang] ?? id; }
export function enemyName(id: string, lang: Lang): string { return enemyDef(id)?.name[lang] ?? id; }
export function heroName(id: string | null, lang: Lang): string { return id ? heroDef(id)?.name[lang] ?? id : ""; }

/** One fight line: who acted, what, and what it did. */
export function eventLine(event: FightEvent, enemyId: string, lang: Lang): { who: string; what: string; detail: string } {
  const enemy = enemyDef(enemyId);
  const who = event.side === "hero" ? W.you[lang] : enemy?.name[lang] ?? enemyId;
  if (event.kind === "poison") return { who, what: "", detail: fill(W.poison[lang], event.dealt) };
  if (event.kind === "stunned") return { who, what: "", detail: W.stunned[lang] };
  if (event.kind === "laststand") return { who, what: "", detail: W.laststand[lang] };
  if (event.kind === "thorns") return { who, what: "", detail: fill(W.thorns[lang], event.dealt) };
  const what = event.kind === "card" ? cardName(event.ref, lang) : enemy?.moves.find((move) => move.name.en === event.ref)?.name[lang] ?? event.ref;
  const parts = [event.dealt ? fill(W.damage[lang], event.dealt) : "", event.block ? fill(W.block[lang], event.block) : "", event.healed ? fill(W.heal[lang], event.healed) : ""].filter(Boolean);
  return { who, what, detail: parts.join(" · ") };
}

export function offerTitle(offer: Offer, lang: Lang): string {
  if (offer.kind === "hero") return heroName(offer.id, lang);
  if (offer.kind === "card") return cardName(offer.id, lang);
  return blessingDef(offer.id)?.name[lang] ?? offer.id;
}

export function offerText(offer: Offer, lang: Lang): string {
  if (offer.kind === "hero") {
    const hero = heroDef(offer.id)!;
    return `${hero.hp} ${lang === "fr" ? "Vie" : "Health"} · ${hero.deck.map((id) => cardName(id, lang)).join(", ")}`;
  }
  if (offer.kind === "card") { const card = cardDef(offer.id); return card ? fxText(card.fx, lang) : ""; }
  return blessingDef(offer.id)?.text[lang] ?? "";
}

/** 7420 -> "7,420" (en) or "7 420" (fr). */
export function points(n: number, lang: Lang): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, lang === "fr" ? " " : ",");
}

/** The practice seed: a fresh one each time, never today's (so practice cannot be used to scout today's rooms first). */
export function practiceSeed(random: () => number = Math.random): number {
  return Math.floor(random() * 0xffffffff) >>> 0;
}
