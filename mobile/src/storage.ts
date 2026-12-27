import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { getRandomBytesAsync } from "expo-crypto";
import { ApiError, apiOrigin, parseGrant, type Grant } from "./api";
import { phoneLang } from "./phoneLang";
import { parseSupporterMark, type SupporterMark } from "./ads/policy";

export interface Session extends Grant {
  apiOrigin: string;
  pendingCredential?: string;
  renewedAt?: number;
}

const SESSION = "guilded.mobile.session";
const ORIGIN = "guilded.mobile.origin";
const LANG = "guilded.mobile.lang";
const REMINDERS = "guilded.mobile.reminders";
const REMINDER_OFFER = "guilded.mobile.reminderoffer";
const APK_CACHE = "guilded.mobile.apkupdate";
const SUPPORTER = "guilded.mobile.supporter";
// The Google Play "Remove ads" purchase (ads/removeAds.ts): per Google account, so signing out of Guilded keeps it.
const NO_ADS = "guilded.mobile.noads";
// Trash Pull's supporter pack (ads/supporterPack.ts), kept the same way.
const SUPPORTER_OWNED = "trashpull.supporter";
// Trash Pull's sign-up gift (ads/signupReward.ts): owned, and whether the hub has said so.
const DRAGONFIRE_OWNED = "trashpull.dragonfire", DRAGONFIRE_TOLD = "trashpull.dragonfire.told";
// The other guild servers signed in on this phone (guilds.ts); the current one stays under SESSION.
const OTHER_SESSIONS = "guilded.mobile.othersessions";
let sessionEpoch = 0;
let sessionWrites: Promise<unknown> = Promise.resolve();

function persistSession(session: Session, expectedEpoch: number): Promise<void> {
  const operation = sessionWrites.catch(() => {}).then(async () => {
    if (expectedEpoch !== sessionEpoch) throw new Error("Session changed. Please sign in again.");
    await writeKey(SESSION, JSON.stringify(session));
  });
  sessionWrites = operation;
  return operation;
}

interface Bag {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function webBag(): Bag | null {
  if (Platform.OS !== "web") return null;
  const storage = (globalThis as { localStorage?: Bag }).localStorage;
  return storage ?? null;
}

async function readKey(key: string): Promise<string | null> {
  const bag = webBag();
  if (bag) return bag.getItem(key);
  return SecureStore.getItemAsync(key);
}

async function writeKey(key: string, value: string): Promise<void> {
  const bag = webBag();
  if (bag) { bag.setItem(key, value); return; }
  await SecureStore.setItemAsync(key, value);
}

async function deleteKey(key: string): Promise<void> {
  const bag = webBag();
  if (bag) { bag.removeItem(key); return; }
  await SecureStore.deleteItemAsync(key);
}

function parseStoredSession(parsed: unknown): Session | null {
  try {
    if (!parsed || typeof parsed !== "object") return null;
    const row = parsed as { apiOrigin?: unknown; pendingCredential?: unknown; renewedAt?: unknown };
    const grant = parseGrant(parsed);
    if (!grant || typeof row.apiOrigin !== "string") return null;
    return { ...grant, apiOrigin: apiOrigin(row.apiOrigin),
      ...(typeof row.pendingCredential === "string" && /^[A-Za-z0-9_-]{43}$/.test(row.pendingCredential) ? { pendingCredential: row.pendingCredential } : {}),
      ...(typeof row.renewedAt === "number" ? { renewedAt: row.renewedAt } : {}) };
  } catch {
    return null;
  }
}

export async function readSession(): Promise<Session | null> {
  try {
    const raw = await readKey(SESSION);
    return raw ? parseStoredSession(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

/** The other guild servers signed in on this phone, newest first (empty when there are none or the copy is unreadable). */
export async function readOtherSessions(): Promise<Session[]> {
  try {
    const raw = await readKey(OTHER_SESSIONS);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.flatMap((row) => { const parsed = parseStoredSession(row); return parsed ? [parsed] : []; }) : [];
  } catch {
    return [];
  }
}

export async function saveOtherSessions(sessions: Session[]): Promise<void> {
  if (sessions.length === 0) { try { await deleteKey(OTHER_SESSIONS); } catch { await writeKey(OTHER_SESSIONS, "[]"); } return; }
  await writeKey(OTHER_SESSIONS, JSON.stringify(sessions));
}

export async function saveSession(session: Session): Promise<void> {
  await persistSession(session, ++sessionEpoch);
}

const clearedListeners = new Set<() => void>();
/**
 * Called after the stored sign-in is erased, wherever that happens (a screen that met a 401 erases it too), so the app state can
 * follow and show the signed-out screens at once. Returns the way to stop listening.
 */
export function onSessionCleared(listener: () => void): () => void {
  clearedListeners.add(listener);
  return () => { clearedListeners.delete(listener); };
}

export async function clearSession(): Promise<void> {
  sessionEpoch++;
  const operation = sessionWrites.catch(() => {}).then(async () => {
    try { await deleteKey(SESSION); }
    catch { await writeKey(SESSION, "null"); }
    // The supporter mark belongs to the account that signed out.
    try { await deleteKey(SUPPORTER); } catch { /* it is checked again at the next sign-in */ }
  });
  sessionWrites = operation;
  await operation;
  for (const listener of [...clearedListeners]) { try { listener(); } catch { /* a listener must not break sign-out */ } }
}

/** Write-ahead renewal makes a lost response recoverable after the old secret rotates. */
export async function renewSession(session: Session): Promise<Session> {
  const epoch = sessionEpoch;
  const persisted = await readSession();
  if (persisted?.companionCredential === session.companionCredential && persisted.pendingCredential) session = persisted;
  if (!session.pendingCredential && session.renewedAt && Date.now() - session.renewedAt < 7 * 86_400_000) return session;
  const { GuildedClient } = await import("./api");
  let pendingCredential = session.pendingCredential;
  if (!pendingCredential) {
    const bytes = await getRandomBytesAsync(32);
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    pendingCredential = "";
    let bits = 0, value = 0;
    for (const byte of bytes) {
      value = (value << 8) | byte; bits += 8;
      while (bits >= 6) { bits -= 6; pendingCredential += alphabet[(value >>> bits) & 63]; }
    }
    if (bits) pendingCredential += alphabet[(value << (6 - bits)) & 63];
    session = { ...session, pendingCredential };
    if (epoch !== sessionEpoch) throw new Error("Session changed. Please sign in again.");
    await persistSession(session, epoch);
  }
  try { await new GuildedClient(session.apiOrigin, session.companionCredential).renew(pendingCredential); }
  catch (error) {
    // A server without the renewal route (older bot) keeps the working credential; check again later.
    if (error instanceof ApiError && (error.status === 404 || error.status === 405)) {
      if (epoch !== sessionEpoch) throw new Error("Session changed. Please sign in again.", { cause: error });
      const unchanged: Session = { ...session, renewedAt: Date.now() };
      delete unchanged.pendingCredential;
      await persistSession(unchanged, epoch);
      return unchanged;
    }
    throw error;
  }
  if (epoch !== sessionEpoch) {
    void new GuildedClient(session.apiOrigin, pendingCredential).logout(session.guildDiscordId);
    throw new Error("Session changed. Please sign in again.");
  }
  const next: Session = { ...session, companionCredential: pendingCredential, renewedAt: Date.now() };
  delete next.pendingCredential;
  await persistSession(next, epoch);
  return next;
}

export async function readOrigin(): Promise<string | null> {
  try {
    const value = await readKey(ORIGIN);
    return value ? apiOrigin(value) : null;
  } catch {
    return null;
  }
}

export async function saveOrigin(origin: string): Promise<void> {
  await writeKey(ORIGIN, apiOrigin(origin));
}

/** The language chosen in the app; the phone's own language until the member picks one. */
export async function readLang(): Promise<"en" | "fr"> {
  try {
    const saved = await readKey(LANG);
    return saved === "fr" || saved === "en" ? saved : phoneLang();
  } catch { return phoneLang(); }
}

export async function saveLang(lang: "en" | "fr"): Promise<void> {
  try { await writeKey(LANG, lang); } catch { /* the toggle still applies for this visit */ }
}

export async function readReminders(): Promise<boolean> {
  try { return (await readKey(REMINDERS)) === "1"; } catch { return false; }
}

export async function saveReminders(on: boolean): Promise<void> {
  try { await writeKey(REMINDERS, on ? "1" : "0"); } catch { /* the switch still applies for this visit */ }
}

// Page review 29 (22 Dec 2026): which phone reminders to keep (minutes before the raid), on this phone only.
const REMINDER_LEADS = "guilded.mobile.reminderleads";
export async function readReminderLeads(): Promise<string | null> {
  try { return await readKey(REMINDER_LEADS); } catch { return null; }
}
export async function saveReminderLeads(raw: string): Promise<void> {
  try { await writeKey(REMINDER_LEADS, raw); } catch { /* kept for this visit */ }
}

/** True once the reminder offer after "I'm in" was answered: it is made once. */
export async function readReminderOffered(): Promise<boolean> {
  try { return (await readKey(REMINDER_OFFER)) === "1"; } catch { return true; } // a broken store must not ask forever
}

export async function saveReminderOffered(): Promise<void> {
  try { await writeKey(REMINDER_OFFER, "1"); } catch { /* it may be offered once more */ }
}

export async function readApkCache(): Promise<string | null> {
  try { return await readKey(APK_CACHE); } catch { return null; }
}

export async function writeApkCache(value: string): Promise<void> {
  try { await writeKey(APK_CACHE, value); } catch { /* the next launch checks again */ }
}

/** The last supporter answer, kept so a supporter sees no ad while offline. */
export async function readSupporter(): Promise<SupporterMark | null> {
  try { const raw = await readKey(SUPPORTER); return raw ? parseSupporterMark(JSON.parse(raw)) : null; } catch { return null; }
}

export async function saveSupporter(mark: SupporterMark): Promise<void> {
  try { await writeKey(SUPPORTER, JSON.stringify(mark)); } catch { /* checked again at the next launch */ }
}

const ownedMemory = (key: string) => ({
  async read(): Promise<boolean> { try { return (await readKey(key)) === "1"; } catch { return false; } },
  async save(owned: boolean): Promise<void> {
    try { if (owned) await writeKey(key, "1"); else await deleteKey(key); } catch { /* Play is asked again at the next launch */ }
  }
});
/** The last Google Play answer for "Remove ads", kept so an offline start shows no ad. */
export const noAdsMemory = ownedMemory(NO_ADS);
/** The last Google Play answer for the supporter pack, kept so an offline start still wears it. */
export const supporterMemory = ownedMemory(SUPPORTER_OWNED);
/** The same for each piece of Trash Pull's shop (ads/shopStore.ts). */
export const shopMemory = (product: string) => ownedMemory(`trashpull.shop.${product}`);
/** The same for the sign-up gift, and whether its news was closed. */
export const dragonfireMemory = ownedMemory(DRAGONFIRE_OWNED);
export const dragonfireTold = ownedMemory(DRAGONFIRE_TOLD);

// Favourite players (Stats > Find a player, December 2026) and "My week" ticks: on this phone only, never sent anywhere.
const FAVOURITES = "guilded.mobile.favourites";
// Page review 22: the last five player searches, on this phone only.
const PLAYER_SEARCHES = "guilded.mobile.playersearches";
export async function readPlayerSearches(): Promise<string> {
  try { return (await readKey(PLAYER_SEARCHES)) ?? ""; } catch { return ""; }
}
export async function savePlayerSearches(raw: string): Promise<void> {
  try { await writeKey(PLAYER_SEARCHES, raw); } catch { /* kept for this visit */ }
}
const WEEK_TICKS = "guilded.mobile.weekticks";

export async function readFavourites(): Promise<string> {
  try { return (await readKey(FAVOURITES)) ?? ""; } catch { return ""; }
}
export async function saveFavourites(raw: string): Promise<void> {
  try { await writeKey(FAVOURITES, raw); } catch { /* kept for this visit */ }
}
export async function readWeekTicks(): Promise<string> {
  try { return (await readKey(WEEK_TICKS)) ?? ""; } catch { return ""; }
}
export async function saveWeekTicks(raw: string): Promise<void> {
  try { await writeKey(WEEK_TICKS, raw); } catch { /* kept for this visit */ }
}

// Guild > Tools (page review 7, 22 Dec 2026): the tools opened last, the tool in the top bar, and when News was last opened per server.
// On this phone only, never sent anywhere.
const RECENT_TOOLS = "guilded.mobile.recenttools";
const BAR_TOOL = "guilded.mobile.bartool";
const TOOLS_SEEN = "guilded.mobile.toolsseen";
// Page review 16: the part last open on each signed-in server.
const SERVER_PARTS = "guilded.mobile.serverparts";
export async function readServerParts(): Promise<string> {
  try { return (await readKey(SERVER_PARTS)) ?? ""; } catch { return ""; }
}
export async function saveServerParts(raw: string): Promise<void> {
  try { await writeKey(SERVER_PARTS, raw); } catch { /* kept for this visit */ }
}
export async function readRecentTools(): Promise<string> {
  try { return (await readKey(RECENT_TOOLS)) ?? ""; } catch { return ""; }
}
export async function saveRecentTools(raw: string): Promise<void> {
  try { await writeKey(RECENT_TOOLS, raw); } catch { /* kept for this visit */ }
}
export async function readBarTool(): Promise<string> {
  try { return (await readKey(BAR_TOOL)) ?? ""; } catch { return ""; }
}
export async function saveBarTool(raw: string): Promise<void> {
  try { await writeKey(BAR_TOOL, raw); } catch { /* kept for this visit */ }
}
export async function readToolsSeen(): Promise<string> {
  try { return (await readKey(TOOLS_SEEN)) ?? ""; } catch { return ""; }
}
export async function saveToolsSeen(raw: string): Promise<void> {
  try { await writeKey(TOOLS_SEEN, raw); } catch { /* kept for this visit */ }
}

// Page review 5 (22 Dec 2026): my last crafting searches, newest first, on this phone only.
const CRAFT_RECENT = "guilded.mobile.craftrecent";
export async function readCraftRecent(): Promise<string> {
  try { return (await readKey(CRAFT_RECENT)) ?? ""; } catch { return ""; }
}
export async function saveCraftRecent(raw: string): Promise<void> {
  try { await writeKey(CRAFT_RECENT, raw); } catch { /* kept for this visit */ }
}

// Page review 25 (22 Dec 2026): the News tab's last visit, read and saved headlines, on this phone only.
const NEWS_STATE = "guilded.mobile.newsstate";
export async function readNewsState(): Promise<string> {
  try { return (await readKey(NEWS_STATE)) ?? ""; } catch { return ""; }
}
export async function saveNewsState(raw: string): Promise<void> {
  try { await writeKey(NEWS_STATE, raw); } catch { /* kept for this visit */ }
}

// Groups (page review 8, 22 Dec 2026): my last three group posts (Post again) and, per server, what Notify me watches. On this phone only.
// Page review 12 (22 Dec 2026): an officer's unfinished announcement, per server, on this phone only.
const NEWS_DRAFTS = "guilded.mobile.newsdrafts";
export async function readNewsDrafts(): Promise<string> {
  try { return (await readKey(NEWS_DRAFTS)) ?? ""; } catch { return ""; }
}
export async function saveNewsDrafts(raw: string): Promise<void> {
  try { await writeKey(NEWS_DRAFTS, raw); } catch { /* kept for this visit */ }
}

const GROUP_DRAFTS = "guilded.mobile.groupdrafts";
const GROUP_FILTERS = "guilded.mobile.groupfilters";
export async function readGroupDrafts(): Promise<string> {
  try { return (await readKey(GROUP_DRAFTS)) ?? ""; } catch { return ""; }
}
export async function saveGroupDrafts(raw: string): Promise<void> {
  try { await writeKey(GROUP_DRAFTS, raw); } catch { /* kept for this visit */ }
}
export async function readGroupFilters(): Promise<string> {
  try { return (await readKey(GROUP_FILTERS)) ?? ""; } catch { return ""; }
}
export async function saveGroupFilters(raw: string): Promise<void> {
  try { await writeKey(GROUP_FILTERS, raw); } catch { /* kept for this visit */ }
}

// The home-screen widget's copy of the next raids (src/widget/nextRaid.ts). Small: four raids at most.
const WIDGET_KEY = "guilded.widget.nextRaid.v1";
export async function readWidgetText(): Promise<string | null> {
  return readKey(WIDGET_KEY).catch(() => null);
}
export async function saveWidgetText(text: string | null): Promise<void> {
  await (text === null ? deleteKey(WIDGET_KEY) : writeKey(WIDGET_KEY, text)).catch(() => {});
}

// Page review 30 (22 Dec 2026): the tab the app opens on and the clock style, on this phone only.
const START_TAB = "guilded.mobile.starttab";
const CLOCK_STYLE = "guilded.mobile.clock";
export async function readStartTab(): Promise<string | null> {
  try { return await readKey(START_TAB); } catch { return null; }
}
export async function saveStartTab(tab: string): Promise<void> {
  try { await writeKey(START_TAB, tab); } catch { /* kept for this visit */ }
}
export async function readClockStyle(): Promise<string | null> {
  try { return await readKey(CLOCK_STYLE); } catch { return null; }
}
export async function saveClockStyle(style: string): Promise<void> {
  try { await writeKey(CLOCK_STYLE, style); } catch { /* kept for this visit */ }
}
/** "Clear saved data on this phone": the lists kept for offline use and for convenience, never the sign-in or settings. */
export async function clearSavedLists(): Promise<void> {
  for (const key of ["guilded.mobile.newsstate", "guilded.mobile.playersearches", "guilded.mobile.craftrecent"]) await deleteKey(key).catch(() => {});
}
