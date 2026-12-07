// The home-screen widget's data (Android only, react-native-android-widget). The app saves a small copy of the next raids
// after each guild refresh; the widget redraws from that copy, also when the app is closed (every 30 minutes), so the
// countdown keeps moving without a sign-in or a network call from the widget itself.

export type WidgetAnswer = "SIGNED_UP" | "WAITLISTED" | "MAYBE" | null;
export interface WidgetRaid { title: string; at: string; core: string | null; answer: WidgetAnswer; late: boolean }
export interface WidgetData { savedAt: string; lang: "en" | "fr"; raids: WidgetRaid[] }

/** A raid still shows for 3 hours after its start (raid night is on). */
export const SHOW_AFTER_START_MS = 3 * 3_600_000;
const KEEP = 4;

interface RaidIn { id: string; title: string; at: string; core: string | null }
interface AnswerIn { status: string | null; late?: boolean }

/** The copy to save: the next raids I did not decline, soonest first. */
export function widgetData(raids: RaidIn[], answers: Record<string, AnswerIn | undefined>, lang: "en" | "fr", now = Date.now()): WidgetData {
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
      return { title: raid.title, at: raid.at, core: raid.core, answer, late: answer !== null && answers[raid.id]?.late === true };
    });
  return { savedAt: new Date(now).toISOString(), lang, raids: list };
}

export function parseWidgetData(text: string | null): WidgetData | null {
  if (!text) return null;
  try {
    const value = JSON.parse(text) as Partial<WidgetData>;
    if (!value || !Array.isArray(value.raids)) return null;
    const raids = value.raids.filter((raid): raid is WidgetRaid => !!raid && typeof raid.title === "string" && typeof raid.at === "string")
      .map((raid) => ({ title: raid.title, at: raid.at, core: typeof raid.core === "string" ? raid.core : null,
        answer: raid.answer === "SIGNED_UP" || raid.answer === "WAITLISTED" || raid.answer === "MAYBE" ? raid.answer : null, late: raid.late === true }));
    return { savedAt: typeof value.savedAt === "string" ? value.savedAt : "", lang: value.lang === "fr" ? "fr" : "en", raids };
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

export interface WidgetView { heading: string; title: string; when: string; status: string; answered: boolean; next: string | null }

/** What the widget shows now (also recomputed at each 30-minute redraw, from the saved copy). */
export function widgetView(data: WidgetData | null, now = Date.now()): WidgetView {
  const lang = data?.lang ?? "en";
  const heading = widgetWord("title", lang);
  if (!data) return { heading, title: "Guilded", when: "", status: widgetWord("signIn", lang), answered: false, next: null };
  const live = data.raids.filter((raid) => Date.parse(raid.at) + SHOW_AFTER_START_MS > now);
  const [first, second] = live;
  if (!first) return { heading, title: widgetWord("none", lang), when: "", status: "", answered: false, next: null };
  const status = first.answer ? `${widgetWord(first.answer, lang)}${first.late ? ` · ${widgetWord("late", lang)}` : ""}` : widgetWord("open", lang);
  const title = first.core ? `${first.title} · ${first.core}` : first.title;
  const next = second ? `${widgetWord("then", lang)}: ${second.title}, ${countdownText(second.at, now, lang)}` : null;
  return { heading, title, when: countdownText(first.at, now, lang), status, answered: first.answer !== null, next };
}
