// Posting an open raid from the phone (roadmap FR1, January 2027): GET and POST /api/v1/me/open-raid. The bot has the rules (two planned
// at a time, Raid Leaders only when the server says so); the phone only shows the lists the bot sends and the bot's own answer.

export interface OpenRaidChoice { id: string; name: string; size: number; tanks: number; healers: number; dps: number }
export interface OpenRaidForm {
  refusal: string | null;
  raids: OpenRaidChoice[];
  loot: { id: string; name: string }[];
  defaultLoot: string;
  days: { value: string; label: string }[];
  timeZone: string;
}
export type Half = "pm" | "am";
export type OpenRaidAnswer =
  | { kind: "posted"; raid: { id: string; title: string; at: string; end: string | null } }
  | { kind: "ask"; choices: { half: Half; label: string }[] };

const rec = (v: unknown): Record<string, unknown> | null => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const text = (v: unknown, max = 80): string | null => typeof v === "string" && v ? v.slice(0, max) : null;
const count = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
const list = (v: unknown): Record<string, unknown>[] => Array.isArray(v) ? v.flatMap((row) => { const one = rec(row); return one ? [one] : []; }) : [];

/** The bot's form; null from a bot that does not offer it yet, or when no raid can be picked. */
export function parseOpenRaidForm(body: unknown): OpenRaidForm | null {
  const data = rec(body);
  if (!data) return null;
  const raids = list(data.raids).flatMap((row) => { const id = text(row.id, 20), name = text(row.name); return id && name ? [{ id, name, size: count(row.size), tanks: count(row.tanks), healers: count(row.healers), dps: count(row.dps) }] : []; });
  const loot = list(data.loot).flatMap((row) => { const id = text(row.id, 20), name = text(row.name, 120); return id && name ? [{ id, name }] : []; });
  const days = list(data.days).flatMap((row) => { const value = text(row.value, 10), label = text(row.label); return value && label ? [{ value, label }] : []; });
  if (!raids.length || !days.length) return null;
  return { refusal: text(data.refusal, 300), raids, loot, days, defaultLoot: text(data.defaultLoot, 20) ?? loot[0]?.id ?? "", timeZone: text(data.timeZone, 60) ?? "" };
}

export function parseOpenRaidAnswer(body: unknown): OpenRaidAnswer | null {
  const data = rec(body), raid = rec(data?.raid);
  const choices = list(data?.ask).flatMap((row) => { const label = text(row.label); return (row.half === "pm" || row.half === "am") && label ? [{ half: row.half as Half, label }] : []; });
  if (choices.length) return { kind: "ask", choices };
  const id = text(raid?.id, 40), title = text(raid?.title), at = text(raid?.at, 40);
  return id && title && at ? { kind: "posted", raid: { id, title, at, end: text(raid?.end, 40) } } : null;
}

/** "20:00" and "23:00" as the bot reads them in one line; no end typed leaves it out. */
export const hoursText = (start: string, end: string): string => [start.trim(), end.trim()].filter(Boolean).join(" to ");

/** What the phone sends; the day is the server's own, so a phone in another time zone posts the right one. */
export const openRaidBody = (input: { raid: string; day: string; start: string; end: string; loot: string; note: string; half?: Half }): Record<string, unknown> => ({
  raid: input.raid, day: input.day, time: hoursText(input.start, input.end), loot: input.loot, ...(input.note.trim() ? { note: input.note.trim() } : {}), ...(input.half ? { half: input.half } : {})
});
