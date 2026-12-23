// The News tab's own memory and sorting (page review 25, 22 December 2026): new since my last visit, read ones,
// day headings, topic chips and saved headlines. Kept on this phone only, never sent anywhere.
import type { Headline } from "./news";

export interface NewsState { lastVisit: number; read: string[]; saved: Headline[] }
export const EMPTY_NEWS_STATE: NewsState = { lastVisit: 0, read: [], saved: [] };
const MAX_READ = 100, MAX_SAVED = 30;

const isHeadline = (v: unknown): v is Headline => {
  const h = v as Headline | null;
  return !!h && typeof h === "object" && typeof h.title === "string" && typeof h.url === "string" && (h.publishedAt === null || typeof h.publishedAt === "string");
};

export function parseNewsState(raw: string): NewsState {
  try {
    const data = JSON.parse(raw) as Partial<NewsState>;
    return {
      lastVisit: typeof data.lastVisit === "number" && Number.isFinite(data.lastVisit) ? data.lastVisit : 0,
      read: Array.isArray(data.read) ? data.read.filter((u): u is string => typeof u === "string").slice(0, MAX_READ) : [],
      saved: Array.isArray(data.saved) ? data.saved.filter(isHeadline).slice(0, MAX_SAVED) : []
    };
  } catch { return EMPTY_NEWS_STATE; }
}

/** A headline published after my last visit (nothing is new on the first visit). */
export function isNew(item: Headline, lastVisit: number): boolean {
  if (!lastVisit || !item.publishedAt) return false;
  const at = Date.parse(item.publishedAt);
  return Number.isFinite(at) && at > lastVisit;
}

export function markRead(state: NewsState, url: string): NewsState {
  return state.read.includes(url) ? state : { ...state, read: [url, ...state.read].slice(0, MAX_READ) };
}

export function isSaved(state: NewsState, url: string): boolean {
  return state.saved.some((s) => s.url === url);
}

export function toggleSaved(state: NewsState, item: Headline): NewsState {
  return isSaved(state, item.url)
    ? { ...state, saved: state.saved.filter((s) => s.url !== item.url) }
    : { ...state, saved: [item, ...state.saved].slice(0, MAX_SAVED) };
}

export type Topic = "hotfix" | "patch" | "raid" | "pvp";
export const TOPICS: Topic[] = ["hotfix", "patch", "raid", "pvp"];
const TOPIC_WORDS: Record<Topic, RegExp> = {
  hotfix: /\bhotfix(es)?\b/i,
  patch: /\b(patch|ptr|notes?)\b/i,
  raid: /\b(raid|raids|boss|bosses|mythic)\b/i,
  pvp: /\b(pvp|arena|arenas|battleground|battlegrounds|honor)\b/i
};
export function hasTopic(title: string, topic: Topic): boolean {
  return TOPIC_WORDS[topic].test(title);
}

const dayStart = (ms: number) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
export type DayKey = "today" | "yesterday" | "earlier";
/** Headlines under Today, Yesterday and Earlier, in the order they came (by the phone's own clock). */
export function byDay(items: Headline[], now: number): { day: DayKey; items: Headline[] }[] {
  const today = dayStart(now), yesterday = today - 24 * 3600 * 1000;
  const groups: Record<DayKey, Headline[]> = { today: [], yesterday: [], earlier: [] };
  for (const item of items) {
    const at = item.publishedAt ? Date.parse(item.publishedAt) : NaN;
    groups[!Number.isFinite(at) ? "earlier" : at >= today ? "today" : at >= yesterday ? "yesterday" : "earlier"].push(item);
  }
  return (["today", "yesterday", "earlier"] as DayKey[]).filter((d) => groups[d].length).map((day) => ({ day, items: groups[day] }));
}

export const newsShareText = (item: Headline): string => `${item.title}\n${item.url}`;
