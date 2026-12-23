// Group finder (phone 1.0): parsing the server's answer and the small rules the screen needs. No React here.
// Live dungeon finder stage 1 (phone 1.3.0): the server says which of my characters fit each group (ruleset, faction, Hardcore, level,
// role: src/services/finder-fit.ts), the players' scores, and the leader's wishes; the screen long-polls while it is open (`etag`).

export type Role = "TANK" | "HEALER" | "DPS";
export const ROLES: readonly Role[] = ["TANK", "HEALER", "DPS"];
export type Activity = "DUNGEON" | "BATTLEGROUND" | "ARENA" | "WORLDPVP";
export type Filter = "all" | "dungeon" | "pvp";

export interface GroupRow {
  id: string; kind: "dungeon" | "pvp"; activity: Activity; title: string; size: number; filled: number; waiting: number; started: boolean;
  minLevel: number | null; maxLevel: number | null; createdAt: string;
  slots: Record<Role, { filled: number; wanted: number }> | null;
  members: Member[];
  joined: { role: Role; waitlisted: boolean } | null;
  mine: boolean;
  // Stage 1 (missing from an older server: null / false / [], and `fits` null means "show to every character").
  dungeon: string | null; minRating: number | null; minGrade: number | null; voiceOptional: boolean; hardcore: boolean;
  guild: { name: string; mine: boolean } | null;
  fits: string[] | null;
  openRoles: Role[] | null;
}
export interface Member { name: string; role: Role; waitlisted: boolean; rating: number | null; grade: number | null; leader: boolean;
  /** (23 Dec 2026) Level and item level as on the Discord post; null from an older server or when not known. */ level?: number | null; itemLevel?: number | null }
export interface PugRow { id: string; guildName: string; raidTitle: string; scheduledAt: string; note: string | null; open: Record<Role, number>; joined: { role: string; status: string } | null }
export interface MyCharacter { name: string; className: string; level: number | null; role: Role | null;
  needsRuleset: boolean; hardcore: boolean; rating: number | null; grades: Partial<Record<Role, number>> }
export interface GroupsData { groups: GroupRow[]; pugs: PugRow[]; pugBoard: boolean; characters: MyCharacter[]; etag?: string }
export type Ruleset = "normal" | "pvp" | "rp" | "rppvp";
export const RULESETS: readonly Ruleset[] = ["normal", "pvp", "rp", "rppvp"];

const rec = (v: unknown): Record<string, unknown> | null => typeof v === "object" && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : null;
const str = (v: unknown) => typeof v === "string" && v ? v : null;
const num = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? v : null;
const role = (v: unknown): Role | null => ROLES.includes(v as Role) ? v as Role : null;
const ACTIVITIES: readonly Activity[] = ["DUNGEON", "BATTLEGROUND", "ARENA", "WORLDPVP"];

export function parseGroups(value: unknown): GroupsData {
  const data = rec(value);
  const groups = (Array.isArray(data?.groups) ? data.groups : []).flatMap((raw): GroupRow[] => {
    const g = rec(raw);
    const id = str(g?.id), title = str(g?.title), createdAt = str(g?.createdAt);
    const activity = ACTIVITIES.find(a => a === g?.activity);
    if (!g || !id || !title || !createdAt || !activity || (g.kind !== "dungeon" && g.kind !== "pvp")) return [];
    const slots = rec(g.slots);
    const members = (Array.isArray(g.members) ? g.members : []).flatMap((m): Member[] => { const r = rec(m); const name = str(r?.name); const rl = role(r?.role);
      return r && name && rl ? [{ name, role: rl, waitlisted: r.waitlisted === true, rating: num(r.rating), grade: num(r.grade), leader: r.leader === true, level: num(r.level), itemLevel: num(r.itemLevel) }] : []; });
    const joined = rec(g.joined);
    const guild = rec(g.guild);
    return [{
      id, kind: g.kind, activity, title, size: num(g.size) ?? 5, filled: num(g.filled) ?? 0, waiting: num(g.waiting) ?? 0, started: g.started === true,
      minLevel: num(g.minLevel), maxLevel: num(g.maxLevel), createdAt,
      slots: slots ? Object.fromEntries(ROLES.map(r => [r, { filled: num(rec(slots[r])?.filled) ?? 0, wanted: num(rec(slots[r])?.wanted) ?? 0 }])) as GroupRow["slots"] : null,
      members, joined: joined && role(joined.role) ? { role: role(joined.role)!, waitlisted: joined.waitlisted === true } : null, mine: g.mine === true,
      dungeon: str(g.dungeon), minRating: num(g.minRating), minGrade: num(g.minGrade), voiceOptional: g.voiceOptional === true, hardcore: g.hardcore === true,
      guild: guild && str(guild.name) ? { name: str(guild.name)!, mine: guild.mine === true } : null,
      fits: Array.isArray(g.fits) ? g.fits.filter((n): n is string => typeof n === "string") : null,
      openRoles: Array.isArray(g.openRoles) ? g.openRoles.flatMap(r => role(r) ? [role(r)!] : []) : null
    }];
  });
  const pugs = (Array.isArray(data?.pugs) ? data.pugs : []).flatMap((raw): PugRow[] => {
    const p = rec(raw), open = rec(p?.open), joined = rec(p?.joined);
    const id = str(p?.id), guildName = str(p?.guildName), raidTitle = str(p?.raidTitle), scheduledAt = str(p?.scheduledAt);
    if (!p || !id || !guildName || !raidTitle || !scheduledAt) return [];
    return [{ id, guildName, raidTitle, scheduledAt, note: str(p.note), open: { TANK: num(open?.TANK) ?? 0, HEALER: num(open?.HEALER) ?? 0, DPS: num(open?.DPS) ?? 0 }, joined: joined && str(joined.role) && str(joined.status) ? { role: str(joined.role)!, status: str(joined.status)! } : null }];
  });
  const characters = (Array.isArray(data?.characters) ? data.characters : []).flatMap((raw): MyCharacter[] => {
    const c = rec(raw), name = str(c?.name);
    const grades = rec(c?.grades);
    return c && name ? [{ name, className: str(c.className) ?? "", level: num(c.level), role: role(c.role), needsRuleset: c.needsRuleset === true, hardcore: c.hardcore === true,
      rating: num(c.rating), grades: Object.fromEntries(ROLES.flatMap(r => num(grades?.[r]) !== null ? [[r, num(grades?.[r])!]] : [])) as Partial<Record<Role, number>> }] : [];
  });
  return { groups, pugs, pugBoard: data?.pugBoard === true, characters, ...(str(data?.etag) ? { etag: str(data?.etag)! } : {}) };
}

/** Is this a parsed answer (for the cache guard)? */
export const isGroupsData = (v: unknown): v is GroupsData => rec(v) !== null && Array.isArray(rec(v)?.groups) && Array.isArray(rec(v)?.pugs) && Array.isArray(rec(v)?.characters);

export const filterGroups = (groups: GroupRow[], filter: Filter) => filter === "all" ? groups : groups.filter(g => g.kind === filter);

/** The finder's filters (stage 1): kind, dungeon word, level, a role still needed, and the leader's minimums at most mine. */
export interface FinderFilter { kind: Filter; dungeon: string; role: Role | null; minRating: number | null; minGrade: number | null }
export const NO_FILTER: FinderFilter = { kind: "all", dungeon: "", role: null, minRating: null, minGrade: null };
const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Can this character see the group? The server's `fits` decides; my own groups and the ones I am in always show. */
export function visibleFor(group: GroupRow, character: string | null): boolean {
  if (group.mine || group.joined || group.fits === null) return true;
  return character !== null && group.fits.includes(character);
}

/** The groups the screen lists for this character and filter: guild groups first, then the newest. */
export function finderList(groups: GroupRow[], character: string | null, filter: FinderFilter): GroupRow[] {
  const word = fold(filter.dungeon.trim());
  return groups.filter(group => visibleFor(group, character)
    && (filter.kind === "all" || group.kind === filter.kind)
    && (!word || fold(`${group.title} ${group.dungeon ?? ""}`).includes(word))
    && (!filter.role || (group.openRoles ?? openRoles(group)).includes(filter.role))
    && (filter.minRating === null || group.members.some(m => !m.waitlisted && (m.rating ?? 0) >= filter.minRating!))
    && (filter.minGrade === null || group.members.some(m => !m.waitlisted && (m.grade ?? 0) >= filter.minGrade!)))
    .sort((a, b) => Number(b.guild?.mine !== false) - Number(a.guild?.mine !== false) || b.createdAt.localeCompare(a.createdAt));
}

/** "⏱412 ★73" beside a player, or "" when not scored yet. */
export function scoreText(member: Pick<Member, "rating" | "grade">): string {
  return [member.rating !== null ? `⏱${member.rating}` : null, member.grade !== null ? `★${member.grade}` : null].filter(Boolean).join(" ");
}

/** (23 Dec 2026) "lvl 60 · ilvl 57 · ⏱412 ★73" beside a player, as on the Discord post; "" when nothing is known. */
export function memberDetail(member: Pick<Member, "rating" | "grade" | "level" | "itemLevel">, lang: "en" | "fr"): string {
  const level = typeof member.level === "number" && member.level > 0 ? `${lang === "fr" ? "niv." : "lvl"} ${member.level}` : null;
  const itemLevel = typeof member.itemLevel === "number" && member.itemLevel > 0 ? `ilvl ${Math.round(member.itemLevel * 10) / 10}` : null;
  const score = scoreText(member);
  return [level, itemLevel, score || null].filter(Boolean).join(" · ");
}

/** The long poll's next wait (seconds): 10, under the phone's 15-second request limit and the server's 12. */
export const LIVE_WAIT_S = 10;
/** Is this a "nothing changed" answer of the long poll? */
export const isUnchanged = (value: unknown): boolean => rec(value)?.unchanged === true;

/** The roles still worth offering for a group: a dungeon's roles with a free slot; any role elsewhere. */
export function openRoles(group: GroupRow): Role[] {
  if (!group.slots) return [...ROLES];
  return ROLES.filter(r => group.slots![r].filled < group.slots![r].wanted);
}

export function levelText(group: { minLevel: number | null; maxLevel: number | null }): string | null {
  const { minLevel: min, maxLevel: max } = group;
  if (min === null && max === null) return null;
  const lo = min ?? 1, hi = max ?? 80;
  return lo === hi ? String(lo) : hi >= 80 ? `${lo}+` : `${lo}-${hi}`;
}

/** The character to preselect for a role: one whose last raid role matches, else the first. */
export function defaultCharacter(characters: MyCharacter[], wanted: Role | null): string | null {
  return (wanted ? characters.find(c => c.role === wanted) : null)?.name ?? characters[0]?.name ?? null;
}

export const SAMPLE_GROUPS: GroupsData = {
  characters: [{ name: "Mira", className: "Mage", level: 60, role: "DPS", needsRuleset: false, hardcore: false, rating: 412, grades: { DPS: 71 } }],
  pugBoard: false, pugs: [],
  groups: [
    { id: "sample-dungeon", kind: "dungeon", activity: "DUNGEON", title: "Scarlet Monastery tonight", size: 5, filled: 2, waiting: 0, started: false, minLevel: 34, maxLevel: 45, createdAt: new Date().toISOString(),
      slots: { TANK: { filled: 1, wanted: 1 }, HEALER: { filled: 0, wanted: 1 }, DPS: { filled: 1, wanted: 3 } },
      members: [{ name: "Borin", role: "TANK", waitlisted: false, rating: 530, grade: 64, leader: true }, { name: "Aelira", role: "DPS", waitlisted: false, rating: 388, grade: 80, leader: false }], joined: null, mine: false,
      dungeon: "Scarlet Monastery", minRating: 300, minGrade: null, voiceOptional: true, hardcore: false, guild: { name: "Sample guild", mine: true }, fits: ["Mira"], openRoles: ["HEALER", "DPS"] },
    { id: "sample-pvp", kind: "pvp", activity: "BATTLEGROUND", title: "Warsong Gulch at 9pm", size: 10, filled: 4, waiting: 0, started: false, minLevel: null, maxLevel: null, createdAt: new Date().toISOString(),
      slots: null, members: [{ name: "Cindra", role: "DPS", waitlisted: false, rating: null, grade: null, leader: true }], joined: null, mine: false,
      dungeon: null, minRating: null, minGrade: null, voiceOptional: false, hardcore: false, guild: { name: "Sample guild", mine: true }, fits: ["Mira"], openRoles: ["TANK", "HEALER", "DPS"] }
  ]
};
