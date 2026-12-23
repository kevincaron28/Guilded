import type { GroupRow, Role } from "./groups";

// Groups page review 8 (22 Dec 2026, Kevin: "build all 6"): the pure rules behind My groups first, Post again, the dungeon picker,
// the open spots line and what Notify me watches. GroupsScreen.tsx draws them; the stored values live in storage.ts.

/** WoW Forever's 5-player dungeons by level, the same list as the bot's form (src/services/group-form.ts FINDER_DUNGEONS). */
export const DUNGEONS: readonly { name: string; min: number; max: number }[] = [
  { name: "Ragefire Chasm", min: 13, max: 18 }, { name: "Wailing Caverns", min: 17, max: 24 }, { name: "Deadmines", min: 17, max: 26 },
  { name: "Shadowfang Keep", min: 22, max: 30 }, { name: "Blackfathom Deeps", min: 24, max: 32 }, { name: "Stormwind Stockade", min: 24, max: 32 },
  { name: "Gnomeregan", min: 29, max: 38 }, { name: "Razorfen Kraul", min: 29, max: 38 }, { name: "Scarlet Monastery", min: 30, max: 45 },
  { name: "Razorfen Downs", min: 37, max: 46 }, { name: "Uldaman", min: 41, max: 51 }, { name: "Zul'Farrak", min: 44, max: 54 },
  { name: "Maraudon", min: 46, max: 55 }, { name: "Sunken Temple", min: 50, max: 56 }, { name: "Blackrock Depths", min: 52, max: 60 },
  { name: "Lower Blackrock Spire", min: 55, max: 60 }, { name: "Dire Maul", min: 56, max: 60 }, { name: "Upper Blackrock Spire", min: 58, max: 60 },
  { name: "Scholomance", min: 58, max: 60 }, { name: "Stratholme", min: 58, max: 60 }
];
const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** The dungeons to offer: matching what was typed, the ones my level fits first, then by level. At most `max`. */
export function dungeonChoices(typed: string, level: number | null, max = 8): { name: string; min: number; max: number; fits: boolean }[] {
  const word = fold(typed.trim());
  const rows = DUNGEONS.filter((d) => !word || fold(d.name).includes(word)).map((d) => ({ ...d, fits: level !== null && level >= d.min - 2 && level <= d.max }));
  return rows.sort((a, b) => Number(b.fits) - Number(a.fits) || a.min - b.min).slice(0, max);
}

/** Groups I posted or am in, shown first with their buttons. */
export const myGroups = (groups: readonly GroupRow[]) => groups.filter((g) => g.mine || g.joined !== null);

/** "Needs" on a card: the roles still open, in order. Null when the group takes anyone (no role slots). */
export function neededRoles(group: Pick<GroupRow, "slots" | "openRoles">): Role[] | null {
  if (!group.slots) return null;
  const order: Role[] = ["TANK", "HEALER", "DPS"];
  return group.openRoles ? order.filter((r) => group.openRoles!.includes(r)) : order.filter((r) => group.slots![r].filled < group.slots![r].wanted);
}
export const ROLE_MARK: Record<Role, string> = { TANK: "🛡️", HEALER: "✚", DPS: "⚔️" };
export const ROLE_COLOR: Record<Role, string> = { TANK: "#7fa7d9", HEALER: "#9fbd83", DPS: "#e0907a" };

/** A post I made, kept on the phone so Post again can fill the form with it. */
export interface PostDraft { kind: "dungeon" | "pvp"; activity?: string; dungeon: string; note: string; size?: number; role?: Role; character?: string;
  minRating?: number; minGrade?: number; voiceOptional?: boolean }
export const DRAFTS_MAX = 3;
const ROLES_OK = new Set(["TANK", "HEALER", "DPS"]);
const n = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v) : undefined;
export function parseDrafts(raw: string): PostDraft[] {
  let list: unknown;
  try { list = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(list)) return [];
  return list.flatMap((row): PostDraft[] => {
    if (!row || typeof row !== "object") return [];
    const r = row as Record<string, unknown>;
    if (r.kind !== "dungeon" && r.kind !== "pvp") return [];
    const draft: PostDraft = { kind: r.kind, dungeon: typeof r.dungeon === "string" ? r.dungeon.slice(0, 40) : "", note: typeof r.note === "string" ? r.note.slice(0, 60) : "" };
    if (typeof r.activity === "string") draft.activity = r.activity;
    const size = n(r.size, 2, 40); if (size) draft.size = size;
    if (typeof r.role === "string" && ROLES_OK.has(r.role)) draft.role = r.role as Role;
    if (typeof r.character === "string" && r.character) draft.character = r.character.slice(0, 40);
    const rating = n(r.minRating, 1, 9999); if (rating) draft.minRating = rating;
    const grade = n(r.minGrade, 1, 100); if (grade) draft.minGrade = grade;
    if (r.voiceOptional === true) draft.voiceOptional = true;
    return [draft];
  }).slice(0, DRAFTS_MAX);
}
const sameDraft = (a: PostDraft, b: PostDraft) => a.kind === b.kind && a.activity === b.activity && fold(a.dungeon) === fold(b.dungeon) && a.role === b.role && a.note === b.note;
/** The post just sent goes first; an identical older one is dropped. */
export function addDraft(list: readonly PostDraft[], draft: PostDraft): PostDraft[] {
  return [draft, ...list.filter((old) => !sameDraft(old, draft))].slice(0, DRAFTS_MAX);
}
/** A draft from the body the post form sends (POST /api/v1/me/groups/create). */
export function draftOf(body: Record<string, unknown>): PostDraft | null {
  return parseDrafts(JSON.stringify([body]))[0] ?? null;
}

/** What "Notify me" saved, kept per server on the phone (the bot does not send it back). */
export interface SavedFilter { kinds?: ("dungeon" | "pvp")[]; roles?: Role[]; dungeon?: string }
export function parseSavedFilters(raw: string): Record<string, SavedFilter> {
  try {
    const value = JSON.parse(raw) as unknown;
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, SavedFilter> : {};
  } catch { return {}; }
}
