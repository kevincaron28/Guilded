// Phone app 1.0: parsing of GET /api/v1/me/raid-record (the member's own raid record). Pure, tolerant of missing fields.

export type RecordCell = "PRESENT" | "LATE" | "BENCHED" | "ABSENT" | "NOT_RECORDED";
export interface RecordRate { rate: number | null; raids: number }
export interface RecordRaid { id: string; title: string; at: string; status: RecordCell; answered: string | null; late: boolean; noShow: boolean }
export interface RaidRecord {
  attendance: { last4Weeks: RecordRate; last3Months: RecordRate; season: (RecordRate & { name: string }) | null; present: number; late: number; absent: number; benched: number; streak: number };
  habits: { signedUp: number; answeredLate: number; cantCome: number; noShows: number };
  raids: RecordRaid[];
  loot: { id: string; item: string; raid: string | null; boss: string | null; at: string }[];
  points: { method: string; pools: { name: string | null; ep: number; gp: number; pr: number }[] };
}

const CELLS = new Set(["PRESENT", "LATE", "BENCHED", "ABSENT", "NOT_RECORDED"]);
const obj = (value: unknown): Record<string, unknown> => (typeof value === "object" && value !== null ? value as Record<string, unknown> : {});
const num = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const textOrNull = (value: unknown): string | null => (typeof value === "string" && value ? value : null);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

function rate(value: unknown): RecordRate {
  const row = obj(value);
  return { rate: typeof row.rate === "number" && Number.isFinite(row.rate) ? Math.max(0, Math.min(1, row.rate)) : null, raids: num(row.raids) };
}

export function parseRaidRecord(data: unknown): RaidRecord | null {
  const root = obj(data);
  if (!("attendance" in root)) return null;
  const a = obj(root.attendance);
  const h = obj(root.habits);
  const p = obj(root.points);
  const season = a.season ? { name: text(obj(a.season).name), ...rate(a.season) } : null;
  return {
    attendance: { last4Weeks: rate(a.last4Weeks), last3Months: rate(a.last3Months), season, present: num(a.present), late: num(a.late), absent: num(a.absent), benched: num(a.benched), streak: num(a.streak) },
    habits: { signedUp: num(h.signedUp), answeredLate: num(h.answeredLate), cantCome: num(h.cantCome), noShows: num(h.noShows) },
    raids: list(root.raids).map(obj).filter((r) => text(r.id)).map((r) => ({ id: text(r.id), title: text(r.title), at: text(r.at), status: (CELLS.has(text(r.status)) ? r.status : "NOT_RECORDED") as RecordCell, answered: textOrNull(r.answered), late: r.late === true, noShow: r.noShow === true })),
    loot: list(root.loot).map(obj).filter((l) => text(l.id) && text(l.item)).map((l) => ({ id: text(l.id), item: text(l.item), raid: textOrNull(l.raid), boss: textOrNull(l.boss), at: text(l.at) })),
    points: { method: text(p.method) || "EPGP", pools: list(p.pools).map(obj).map((x) => ({ name: textOrNull(x.name), ep: num(x.ep), gp: num(x.gp), pr: num(x.pr) })) }
  };
}

/** 0.75 -> "75%"; null -> "-". */
export function percentText(rate: number | null): string { return rate === null ? "-" : `${Math.round(rate * 100)}%`; }

/** My place in each raid team's loot order (page review 3, 22 Dec 2026): "#4 of 22 in Core A", from the guild's EP/GP boards. */
export function myLootRanks(cores: readonly { name: string; rows: readonly { rank: number; me: boolean }[] }[]): { core: string; rank: number; of: number }[] {
  return cores.flatMap((core) => {
    const mine = core.rows.find((row) => row.me);
    return mine ? [{ core: core.name, rank: mine.rank, of: Math.max(core.rows.length, ...core.rows.map((row) => row.rank)) }] : [];
  });
}

/** Recent raids shown before "Show all". */
export const RECENT_SHOWN = 8;
