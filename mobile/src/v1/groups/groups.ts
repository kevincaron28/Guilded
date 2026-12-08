// Group finder (phone 1.0): parsing the server's answer and the small rules the screen needs. No React here.

export type Role = "TANK" | "HEALER" | "DPS";
export const ROLES: readonly Role[] = ["TANK", "HEALER", "DPS"];
export type Activity = "DUNGEON" | "BATTLEGROUND" | "ARENA" | "WORLDPVP";
export type Filter = "all" | "dungeon" | "pvp";

export interface GroupRow {
  id: string; kind: "dungeon" | "pvp"; activity: Activity; title: string; size: number; filled: number; waiting: number; started: boolean;
  minLevel: number | null; maxLevel: number | null; createdAt: string;
  slots: Record<Role, { filled: number; wanted: number }> | null;
  members: { name: string; role: Role; waitlisted: boolean }[];
  joined: { role: Role; waitlisted: boolean } | null;
  mine: boolean;
}
export interface PugRow { id: string; guildName: string; raidTitle: string; scheduledAt: string; note: string | null; open: Record<Role, number>; joined: { role: string; status: string } | null }
export interface MyCharacter { name: string; className: string; level: number | null; role: Role | null }
export interface GroupsData { groups: GroupRow[]; pugs: PugRow[]; pugBoard: boolean; characters: MyCharacter[] }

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
    const members = (Array.isArray(g.members) ? g.members : []).flatMap((m) => { const r = rec(m); const name = str(r?.name); const rl = role(r?.role); return r && name && rl ? [{ name, role: rl, waitlisted: r.waitlisted === true }] : []; });
    const joined = rec(g.joined);
    return [{
      id, kind: g.kind, activity, title, size: num(g.size) ?? 5, filled: num(g.filled) ?? 0, waiting: num(g.waiting) ?? 0, started: g.started === true,
      minLevel: num(g.minLevel), maxLevel: num(g.maxLevel), createdAt,
      slots: slots ? Object.fromEntries(ROLES.map(r => [r, { filled: num(rec(slots[r])?.filled) ?? 0, wanted: num(rec(slots[r])?.wanted) ?? 0 }])) as GroupRow["slots"] : null,
      members, joined: joined && role(joined.role) ? { role: role(joined.role)!, waitlisted: joined.waitlisted === true } : null, mine: g.mine === true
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
    return c && name ? [{ name, className: str(c.className) ?? "", level: num(c.level), role: role(c.role) }] : [];
  });
  return { groups, pugs, pugBoard: data?.pugBoard === true, characters };
}

/** Is this a parsed answer (for the cache guard)? */
export const isGroupsData = (v: unknown): v is GroupsData => rec(v) !== null && Array.isArray(rec(v)?.groups) && Array.isArray(rec(v)?.pugs) && Array.isArray(rec(v)?.characters);

export const filterGroups = (groups: GroupRow[], filter: Filter) => filter === "all" ? groups : groups.filter(g => g.kind === filter);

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
  characters: [{ name: "Mira", className: "Mage", level: 60, role: "DPS" }],
  pugBoard: false, pugs: [],
  groups: [
    { id: "sample-dungeon", kind: "dungeon", activity: "DUNGEON", title: "Scarlet Monastery tonight", size: 5, filled: 2, waiting: 0, started: false, minLevel: 34, maxLevel: 45, createdAt: new Date().toISOString(),
      slots: { TANK: { filled: 1, wanted: 1 }, HEALER: { filled: 0, wanted: 1 }, DPS: { filled: 1, wanted: 3 } }, members: [{ name: "Borin", role: "TANK", waitlisted: false }, { name: "Aelira", role: "DPS", waitlisted: false }], joined: null, mine: false },
    { id: "sample-pvp", kind: "pvp", activity: "BATTLEGROUND", title: "Warsong Gulch at 9pm", size: 10, filled: 4, waiting: 0, started: false, minLevel: null, maxLevel: null, createdAt: new Date().toISOString(),
      slots: null, members: [{ name: "Cindra", role: "DPS", waitlisted: false }], joined: null, mine: false }
  ]
};
