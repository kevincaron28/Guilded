// The home-screen widget's data (Android only, react-native-android-widget). The app saves a small copy of the next raids
// after each guild refresh; the widget redraws from that copy, also when the app is closed (every 30 minutes), so the
// countdown keeps moving without a sign-in or a network call from the widget itself.

export type WidgetAnswer = "SIGNED_UP" | "WAITLISTED" | "MAYBE" | null;
/** Page review 34/35 (23 Dec 2026): id (tap opens the raid) and the sign-up counts are optional, so older saved copies still read. */
export interface WidgetRaid { title: string; at: string; core: string | null; answer: WidgetAnswer; late: boolean; id?: string; signed?: number; tanks?: number; healers?: number }
export interface WidgetData { savedAt: string; lang: "en" | "fr"; raids: WidgetRaid[]; guild?: string }

/** A raid still shows for 3 hours after its start (raid night is on). */
export const SHOW_AFTER_START_MS = 3 * 3_600_000;
const KEEP = 4;

interface RaidIn { id: string; title: string; at: string; core: string | null; signups?: readonly { role: string; status: string }[] }
interface AnswerIn { status: string | null; late?: boolean }

/** The copy to save: the next raids I did not decline, soonest first. */
export function widgetData(raids: RaidIn[], answers: Record<string, AnswerIn | undefined>, lang: "en" | "fr", now = Date.now(), guild?: string): WidgetData {
  const list = raids
    .filter((raid) => {
      const start = Date.parse(raid.at);
      return Number.isFinite(start) && start + SHOW_AFTER_START_MS > now && answers[raid.id]?.status !== "CANCELLED";
    })
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .slice(0, KEEP)
    .map((raid): WidgetRaid => {
      const status = answers[raid.id]?.status;
      const answer: WidgetAnswer = status === "SIGNED_UP" || status === "WAITLISTED" || status === "MAYBE" ? status : null;
      const signed = raid.signups?.filter((row) => row.status === "S");
      return { title: raid.title, at: raid.at, core: raid.core, answer, late: answer !== null && answers[raid.id]?.late === true, id: raid.id,
        ...(signed ? { signed: signed.length, tanks: signed.filter((row) => row.role === "T").length, healers: signed.filter((row) => row.role === "H").length } : {}) };
    });
  return { savedAt: new Date(now).toISOString(), lang, raids: list, ...(guild ? { guild } : {}) };
}

export function parseWidgetData(text: string | null): WidgetData | null {
  if (!text) return null;
  try {
    const value = JSON.parse(text) as Partial<WidgetData>;
    if (!value || !Array.isArray(value.raids)) return null;
    const raids = value.raids.filter((raid): raid is WidgetRaid => !!raid && typeof raid.title === "string" && typeof raid.at === "string")
      .map((raid) => ({ title: raid.title, at: raid.at, core: typeof raid.core === "string" ? raid.core : null,
        answer: raid.answer === "SIGNED_UP" || raid.answer === "WAITLISTED" || raid.answer === "MAYBE" ? raid.answer : null, late: raid.late === true,
        ...(typeof raid.id === "string" && raid.id.length <= 200 ? { id: raid.id } : {}),
        ...(typeof raid.signed === "number" ? { signed: raid.signed, tanks: Number(raid.tanks) || 0, healers: Number(raid.healers) || 0 } : {}) }));
    const guild = typeof value.guild === "string" && /^\d{5,30}$/.test(value.guild) ? value.guild : undefined;
    return { savedAt: typeof value.savedAt === "string" ? value.savedAt : "", lang: value.lang === "fr" ? "fr" : "en", raids, ...(guild ? { guild } : {}) };
  } catch {
    return null;
  }
}

const WORDS = {
  title: { en: "NEXT RAID", fr: "PROCHAIN RAID" },
  none: { en: "No raid planned", fr: "Aucun raid prévu" },
  signIn: { en: "Open Guilded to see your guild's raids", fr: "Ouvre Guilded pour voir les raids de ta guilde" },
  now: { en: "Raid night is on", fr: "Le raid est commencé" },
  SIGNED_UP: { en: "You're in", fr: "Tu es inscrit" },
  WAITLISTED: { en: "Waiting list", fr: "Liste d'attente" },
  MAYBE: { en: "Maybe", fr: "Peut-être" },
  open: { en: "Not answered: tap to answer", fr: "Pas répondu : touche pour répondre" },
  late: { en: "running late", fr: "en retard" },
  then: { en: "Then", fr: "Ensuite" },
} as const;

export function widgetWord(key: keyof typeof WORDS, lang: "en" | "fr"): string {
  return WORDS[key][lang];
}

/** "in 45 min", "in 3 h 10", "tomorrow 20:00", "Wed 20:00"; local time of the phone. */
export function countdownText(at: string, now: number, lang: "en" | "fr"): string {
  const start = Date.parse(at);
  if (!Number.isFinite(start)) return "";
  const left = start - now;
  if (left <= 0) return widgetWord("now", lang);
  const minutes = Math.ceil(left / 60_000);
  if (minutes < 60) return lang === "fr" ? `dans ${minutes} min` : `in ${minutes} min`;
  if (minutes < 12 * 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return lang === "fr" ? `dans ${h} h${m ? ` ${String(m).padStart(2, "0")}` : ""}` : `in ${h} h${m ? ` ${String(m).padStart(2, "0")}` : ""}`;
  }
  return dayText(start, now, lang);
}

function dayText(start: number, now: number, lang: "en" | "fr"): string {
  const date = new Date(start);
  const time = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  const day = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((day(date) - day(new Date(now))) / 86_400_000);
  if (days === 0) return lang === "fr" ? `ce soir ${time}` : `today ${time}`;
  if (days === 1) return lang === "fr" ? `demain ${time}` : `tomorrow ${time}`;
  const names = lang === "fr" ? ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."] : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return `${names[date.getDay()]} ${time}`;
}

export interface WidgetRow { title: string; when: string; status: string; answered: boolean }
export interface WidgetView {
  heading: string; title: string; when: string; status: string; answered: boolean; next: string | null;
  /** Page review 35: where a tap goes (the raid's sign-up in the app), who's coming, a note when the copy is old, and the rows of the big widget. */
  link: string; who: string | null; old: string | null; rows: WidgetRow[];
}

/** The copy is old after 6 hours without a refresh (the app saves a new one each time it opens the guild). */
export const OLD_AFTER_MS = 6 * 3_600_000;

/** "8:30 PM" in English, "20 h 30" in French; the phone's local time. */
export function clockText(start: number, lang: "en" | "fr"): string {
  const date = new Date(start);
  const m = String(date.getMinutes()).padStart(2, "0");
  if (lang === "fr") return `${date.getHours()} h ${m}`;
  const h = date.getHours() % 12 || 12;
  return `${h}:${m} ${date.getHours() < 12 ? "AM" : "PM"}`;
}

/** The countdown, with the clock time when the countdown is relative ("in 3 h 10 · 8:00 PM"). */
function whenText(at: string, now: number, lang: "en" | "fr"): string {
  const text = countdownText(at, now, lang);
  const start = Date.parse(at);
  return start > now && start - now < 12 * 3_600_000 ? `${text} · ${clockText(start, lang)}` : text;
}

function raidLink(raid: WidgetRaid | undefined, guild: string | undefined): string {
  const params = [raid?.id ? `raidId=${encodeURIComponent(raid.id)}` : "", guild ? `guild=${guild}` : ""].filter(Boolean).join("&");
  return `guilded://raids${params ? `?${params}` : ""}`;
}

function whoText(raid: WidgetRaid, lang: "en" | "fr"): string | null {
  if (typeof raid.signed !== "number" || raid.signed === 0) return null;
  const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  const tanks = raid.tanks ?? 0;
  const healers = raid.healers ?? 0;
  return lang === "fr" ? `${n(raid.signed, "inscrit", "inscrits")} · ${n(tanks, "tank", "tanks")} · ${n(healers, "soigneur", "soigneurs")}`
    : `${raid.signed} signed up · ${n(tanks, "tank", "tanks")} · ${n(healers, "healer", "healers")}`;
}

function oldText(savedAt: string, now: number, lang: "en" | "fr"): string | null {
  const saved = Date.parse(savedAt);
  if (!Number.isFinite(saved) || now - saved < OLD_AFTER_MS) return null;
  const hours = Math.floor((now - saved) / 3_600_000);
  const ago = hours < 48 ? `${hours} h` : lang === "fr" ? `${Math.floor(hours / 24)} jours` : `${Math.floor(hours / 24)} days`;
  return lang === "fr" ? `Mis à jour il y a ${ago} · ouvre Guilded` : `Updated ${ago} ago · open Guilded`;
}

/** What the widget shows now (also recomputed at each 30-minute redraw, from the saved copy). */
export function widgetView(data: WidgetData | null, now = Date.now()): WidgetView {
  const lang = data?.lang ?? "en";
  const heading = widgetWord("title", lang);
  const empty = { link: "guilded://raids", who: null, old: null, rows: [] };
  if (!data) return { heading, title: "Guilded", when: "", status: widgetWord("signIn", lang), answered: false, next: null, ...empty };
  const live = data.raids.filter((raid) => Date.parse(raid.at) + SHOW_AFTER_START_MS > now);
  const [first, second] = live;
  const old = oldText(data.savedAt, now, lang);
  if (!first) return { heading, title: widgetWord("none", lang), when: "", status: "", answered: false, next: null, ...empty, old };
  const statusOf = (raid: WidgetRaid) => raid.answer ? `${widgetWord(raid.answer, lang)}${raid.late ? ` · ${widgetWord("late", lang)}` : ""}` : widgetWord("open", lang);
  const titleOf = (raid: WidgetRaid) => raid.core ? `${raid.title} · ${raid.core}` : raid.title;
  const next = second ? `${widgetWord("then", lang)}: ${second.title}, ${countdownText(second.at, now, lang)}` : null;
  const rows = live.slice(0, 3).map((raid) => ({ title: titleOf(raid), when: whenText(raid.at, now, lang), status: statusOf(raid), answered: raid.answer !== null }));
  return { heading, title: titleOf(first), when: whenText(first.at, now, lang), status: statusOf(first), answered: first.answer !== null, next,
    link: raidLink(first, data.guild), who: whoText(first, lang), old, rows };
}
