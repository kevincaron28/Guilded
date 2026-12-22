// Member list, guild bank and raid-night loot (phone app, December 2026): the answers of GET /api/v1/me/guild-roster,
// /api/v1/me/guild-bank and /api/v1/me/raid-loot, read defensively (an older or broken answer never crashes a screen).

const obj = (v: unknown): Record<string, unknown> | null => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const arr = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const str = (v: unknown, max = 120): string | null => typeof v === "string" && v ? v.slice(0, max) : null;
const int = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) ? Math.floor(v) : null;
const iso = (v: unknown): string | null => typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : null;

export interface GuildMember {
  name: string; level: number | null; className: string | null; rank: string | null; rankIndex: number | null;
  lastOnlineAt: string | null; linked: "main" | "alt" | null; mainName: string | null; mine: boolean;
  /** Page review 6 (a newer bot only; an older one leaves them out): the linked character's spec and last raid role, and its scanned professions. */
  spec?: string | null; raidRole?: "TANK" | "HEALER" | "DPS" | null; professions?: string[];
}
export interface GuildRoster { readAt: string | null; members: GuildMember[] }

export function parseGuildRoster(body: unknown): GuildRoster {
  const data = obj(body);
  if (!data || !Array.isArray(data.members)) throw new Error("The member list answer was not understood.");
  return {
    readAt: iso(data.readAt),
    members: arr(data.members).flatMap((raw) => {
      const m = obj(raw);
      const name = str(m?.name, 60);
      if (!m || !name) return [];
      return [{ name, level: int(m.level), className: str(m.className, 30), rank: str(m.rank, 40), rankIndex: int(m.rankIndex), lastOnlineAt: iso(m.lastOnlineAt),
        linked: m.linked === "main" || m.linked === "alt" ? m.linked : null, mainName: str(m.mainName, 60), mine: m.mine === true,
        spec: str(m.spec, 30), raidRole: m.raidRole === "TANK" || m.raidRole === "HEALER" || m.raidRole === "DPS" ? m.raidRole : null,
        professions: arr(m.professions).flatMap((p) => { const name = str(p, 30); return name ? [name] : []; }).slice(0, 4) }];
    })
  };
}

export type MemberSort = "rank" | "name" | "level" | "seen";
export interface MemberFilters { search: string; className: string | null; linkedOnly: boolean; mainsOnly: boolean }
export const noMemberFilters: MemberFilters = { search: "", className: null, linkedOnly: false, mainsOnly: false };

const seenAt = (m: GuildMember, readAt: number) => m.lastOnlineAt ? Date.parse(m.lastOnlineAt) : readAt;
export function filterMembers(roster: GuildRoster, filters: MemberFilters, sort: MemberSort): GuildMember[] {
  const q = filters.search.trim().toLowerCase();
  const readAt = roster.readAt ? Date.parse(roster.readAt) : 0;
  const rows = roster.members.filter((m) => (!q || m.name.toLowerCase().includes(q) || (m.rank ?? "").toLowerCase().includes(q) || (m.mainName ?? "").toLowerCase().includes(q))
    && (!filters.className || m.className === filters.className) && (!filters.linkedOnly || m.linked !== null) && (!filters.mainsOnly || m.linked !== "alt"));
  const byName = (a: GuildMember, b: GuildMember) => a.name.localeCompare(b.name);
  const order: Record<MemberSort, (a: GuildMember, b: GuildMember) => number> = {
    rank: (a, b) => (a.rankIndex ?? 99) - (b.rankIndex ?? 99) || byName(a, b),
    name: byName,
    level: (a, b) => (b.level ?? 0) - (a.level ?? 0) || byName(a, b),
    seen: (a, b) => seenAt(b, readAt) - seenAt(a, readAt) || byName(a, b)
  };
  return [...rows].sort(order[sort]);
}

/** "online when read", "today", "3 days ago": how long since the game last saw them. */
export function lastSeenText(m: GuildMember, lang: "en" | "fr", now = Date.now()): string {
  if (!m.lastOnlineAt) return lang === "fr" ? "en ligne à la dernière lecture" : "online when last read";
  const days = Math.floor((now - Date.parse(m.lastOnlineAt)) / 86_400_000);
  if (days <= 0) return lang === "fr" ? "vu aujourd'hui" : "seen today";
  if (days === 1) return lang === "fr" ? "vu hier" : "seen yesterday";
  return lang === "fr" ? `vu il y a ${days} jours` : `seen ${days} days ago`;
}

export const classesIn = (roster: GuildRoster): string[] => [...new Set(roster.members.flatMap((m) => m.className ? [m.className] : []))].sort();

// ----- the guild bank -----

export interface BankItemRow { id: number; name: string; count: number; quality: number | null; tabs: string[] }
export interface BankRequestRow { id: string; item: string; quantity: number; status: string; reply: string | null; createdAt: string }
export type GuildBank = { off: true } | { off: false; observedAt: string | null; money: number | null; items: BankItemRow[]; requests: BankRequestRow[] };

export function parseGuildBank(body: unknown): GuildBank {
  const data = obj(body);
  if (!data) throw new Error("The guild bank answer was not understood.");
  if (data.off === true) return { off: true };
  const money = typeof data.money === "string" && /^\d{1,15}$/.test(data.money) ? Number(data.money) : null;
  return {
    off: false, observedAt: iso(data.observedAt), money,
    items: arr(data.items).flatMap((raw) => {
      const i = obj(raw);
      const name = str(i?.name, 100);
      if (!i || !name) return [];
      return [{ id: int(i.id) ?? 0, name, count: int(i.count) ?? 0, quality: int(i.quality), tabs: arr(i.tabs).flatMap((t) => { const tab = obj(t); const n = str(tab?.name, 40); return n ? [n] : []; }) }];
    }),
    requests: arr(data.requests).flatMap((raw) => {
      const r = obj(raw);
      const id = str(r?.id, 40), item = str(r?.item, 100), created = iso(r?.createdAt);
      return r && id && item && created ? [{ id, item, quantity: int(r.quantity) ?? 1, status: str(r.status, 20) ?? "PENDING", reply: str(r.reply, 300), createdAt: created }] : [];
    })
  };
}

export const searchBank = (items: BankItemRow[], query: string): BankItemRow[] => {
  const q = query.trim().toLowerCase();
  return q ? items.filter((item) => item.name.toLowerCase().includes(q)) : items;
};

/** 123456 copper -> "12g 34s 56c". */
export function goldText(copper: number): string {
  const g = Math.floor(copper / 10_000), s = Math.floor((copper % 10_000) / 100), c = copper % 100;
  return [g ? `${g.toLocaleString("en-US")}g` : null, s ? `${s}s` : null, c || (!g && !s) ? `${c}c` : null].filter(Boolean).join(" ");
}

/** Item quality colours, as in the game's tooltips. */
export const QUALITY_COLORS: Record<number, string> = { 0: "#9d9d9d", 1: "#ffffff", 2: "#1eff00", 3: "#0070dd", 4: "#a335ee", 5: "#ff8000" };

// ----- loot on raid night -----

export interface RaidLoot {
  raid: { id: string; title: string; status: string; at: string } | null;
  given: { item: string; to: string; boss: string | null; amount: number; mine: boolean; wishlisted: string[] }[];
  wishlist: { item: string; character: string; priority: number; droppedTo: string | null }[];
}

export function parseRaidLoot(body: unknown): RaidLoot {
  const data = obj(body);
  if (!data) throw new Error("The raid loot answer was not understood.");
  const raid = obj(data.raid);
  return {
    raid: raid && str(raid.id, 40) && str(raid.title) && iso(raid.at) ? { id: str(raid.id, 40)!, title: str(raid.title)!, status: str(raid.status, 20) ?? "PLANNED", at: iso(raid.at)! } : null,
    given: arr(data.given).flatMap((raw) => {
      const g = obj(raw);
      const item = str(g?.item), to = str(g?.to, 60);
      return g && item && to ? [{ item, to, boss: str(g.boss, 80), amount: int(g.amount) ?? 0, mine: g.mine === true, wishlisted: arr(g.wishlisted).flatMap((n) => { const s = str(n, 60); return s ? [s] : []; }) }] : [];
    }),
    wishlist: arr(data.wishlist).flatMap((raw) => {
      const w = obj(raw);
      const item = str(w?.item), character = str(w?.character, 60);
      return w && item && character ? [{ item, character, priority: int(w.priority) ?? 2, droppedTo: str(w.droppedTo, 60) }] : [];
    })
  };
}
