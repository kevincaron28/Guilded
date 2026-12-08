// Raid prep (December 2026): parsing of GET /api/v1/me/raid-prep and the countdown text. Pure, no React.
export interface PrepCharacter { name: string; className: string; isMain: boolean; done: string[]; missing: string[] }
export interface MissingRow { name: string; role: string; missing: string[] }
export interface PrepBuff { id: string; label: { en: string; fr: string } }
export interface PrepDrop { id: string; buff: string; label: { en: string; fr: string }; at: string; location: string | null; note: string | null; mine: boolean }
export interface RaidPrep { attunements: string[]; characters: PrepCharacter[]; buffs: PrepBuff[]; drops: PrepDrop[]; officerMissing: MissingRow[] | null }

const record = (value: unknown): Record<string, unknown> | null => typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
const text = (value: unknown, max = 80) => typeof value === "string" ? value.slice(0, max) : "";
const strings = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").map((item) => item.slice(0, 80)) : [];
const label = (value: unknown, fallback: string) => { const row = record(value); return { en: text(row?.en) || fallback, fr: text(row?.fr) || text(row?.en) || fallback }; };

/** The raid prep answer; anything malformed is dropped. Null when the body is not an answer at all. */
export function parseRaidPrep(body: unknown): RaidPrep | null {
  const row = record(body);
  if (!row || !Array.isArray(row.attunements) || !Array.isArray(row.characters)) return null;
  const characters = row.characters.flatMap((item): PrepCharacter[] => {
    const c = record(item);
    const name = text(c?.name, 60);
    return c && name ? [{ name, className: text(c.className, 30), isMain: c.isMain === true, done: strings(c.done), missing: strings(c.missing) }] : [];
  });
  const drops = (Array.isArray(row.drops) ? row.drops : []).flatMap((item): PrepDrop[] => {
    const d = record(item);
    const at = text(d?.at, 40);
    if (!d || typeof d.id !== "string" || !Number.isFinite(Date.parse(at))) return [];
    const buff = text(d.buff, 30);
    return [{ id: d.id, buff, label: label(d.label, buff), at, location: text(d.location, 60) || null, note: text(d.note, 120) || null, mine: d.mine === true }];
  });
  const buffs = (Array.isArray(row.buffs) ? row.buffs : []).flatMap((item): PrepBuff[] => {
    const b = record(item);
    const id = text(b?.id, 30);
    return b && id ? [{ id, label: label(b.label, id) }] : [];
  });
  const officerMissing = Array.isArray(row.officerMissing) ? row.officerMissing.flatMap((item): MissingRow[] => {
    const m = record(item);
    const name = text(m?.name, 60);
    return m && name ? [{ name, role: text(m.role, 10), missing: strings(m.missing) }] : [];
  }) : null;
  return { attunements: strings(row.attunements), characters, buffs, drops, officerMissing };
}

/** "in 2 h 05 min", "in 4 min 09 s", "now" for a drop in the past; ticks once a second under an hour. */
export function countdown(atIso: string, nowMs: number, lang: "en" | "fr"): string {
  const left = Math.floor((Date.parse(atIso) - nowMs) / 1000);
  if (!Number.isFinite(left)) return "";
  if (left <= 0) return lang === "fr" ? "maintenant" : "now";
  const h = Math.floor(left / 3600), m = Math.floor((left % 3600) / 60), s = left % 60;
  const body = h > 0 ? `${h} h ${String(m).padStart(2, "0")} min` : m > 0 ? `${m} min ${String(s).padStart(2, "0")} s` : `${s} s`;
  return lang === "fr" ? `dans ${body}` : `in ${body}`;
}

/** Turns "20:15" (today, or tomorrow when already past) in the phone's own time zone into an ISO time; null when it is not a time. */
export function timeToIso(input: string, nowMs: number): string | null {
  const match = /^\s*(\d{1,2})\s*[:h]\s*(\d{2})\s*$/.exec(input);
  if (!match) return null;
  const hours = Number(match[1]), minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  const date = new Date(nowMs);
  date.setHours(hours, minutes, 0, 0);
  if (date.getTime() <= nowMs) date.setDate(date.getDate() + 1);
  return date.toISOString();
}

export const SAMPLE_PREP = (nowMs: number): RaidPrep => ({
  attunements: ["Onyxia Key", "Molten Core", "Blackwing Lair", "Naxxramas"],
  characters: [{ name: "Aelira", className: "Mage", isMain: true, done: ["Onyxia Key", "Molten Core"], missing: ["Blackwing Lair", "Naxxramas"] }],
  buffs: [{ id: "ONYXIA", label: { en: "Rallying Cry of the Dragonslayer (Onyxia)", fr: "Cri de ralliement du tueur de dragons (Onyxia)" } }],
  drops: [{ id: "sample", buff: "ONYXIA", label: { en: "Rallying Cry of the Dragonslayer (Onyxia)", fr: "Cri de ralliement du tueur de dragons (Onyxia)" }, at: new Date(nowMs + 95 * 60_000).toISOString(), location: "Stormwind", note: null, mine: false }],
  officerMissing: null
});
