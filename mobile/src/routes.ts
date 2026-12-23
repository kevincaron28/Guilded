import { APP_LINK_ORIGINS } from "./links";
import { characterFromLink } from "./v1/quick/names";

export type GuildSection = "characters" | "reserves" | "wishlist" | "raids" | "alerts" | "map" | "character" | "news" | "groups" | "crafting" | "bank" | "polls" | "applications";
export interface MobileRoute { section: GuildSection; guildDiscordId?: string; raidId?: string; character?: string; groupId?: string }

/** Page review 36: a group finder group, by its opaque id (letters, digits, - _ : only). */
export const safeGroupId = (value: unknown): string | null => typeof value === "string" && /^[\w:-]{1,120}$/.test(value) ? value : null;
const sections: GuildSection[] = ["characters", "reserves", "wishlist", "raids", "alerts", "map", "character", "news", "groups", "crafting", "bank", "polls", "applications"];

/** App links carry destinations, never credentials or untrusted external URLs. */
export function mobileRoute(url: string): MobileRoute | null {
  try {
    const parsed = new URL(url);
    let section: string;
    if (parsed.protocol === "guilded:") section = parsed.hostname || parsed.pathname.replace(/^\//, "");
    else if (APP_LINK_ORIGINS.includes(parsed.origin) && parsed.pathname.startsWith("/app/")) section = parsed.pathname.slice(5).split("/")[0] ?? "";
    else return null;
    if (!sections.includes(section as GuildSection)) return null;
    const guild = parsed.searchParams.get("guild");
    const raid = parsed.searchParams.get("raidId");
    const group = section === "groups" ? safeGroupId(parsed.searchParams.get("groupId")) : null;
    // /app/character?name=... (share link): a public character page, opened from the Stats tab.
    const name = section === "character" ? characterFromLink(parsed.searchParams.get("name")) : null;
    if (section === "character" && !name) return null;
    return { section: section as GuildSection, ...(name ? { character: name } : {}), ...(guild && /^\d{5,30}$/.test(guild) ? { guildDiscordId: guild } : {}), ...(raid && raid.length <= 200 ? { raidId: raid } : {}), ...(group ? { groupId: group } : {}) };
  } catch { return null; }
}

/**
 * The proof the sign-in page sends back after a Discord sign-in started with appReturn (guilded://sign-in?proof=...).
 * Useless on its own: the server also needs the request id that only the phone that started the sign-in holds.
 */
export function signInProof(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "guilded:" || (parsed.hostname || parsed.pathname.replace(/^\/+/, "")) !== "sign-in") return null;
    const proof = parsed.searchParams.get("proof");
    return proof && /^[A-Za-z0-9_-]{16,100}$/.test(proof) ? proof : null;
  } catch { return null; }
}

export function notificationRoute(data: unknown): MobileRoute | null {
  if (!data || typeof data !== "object") return null;
  const row = data as Record<string, unknown>;
  if (typeof row.guildDiscordId !== "string" || !/^\d{5,30}$/.test(row.guildDiscordId)) return null;
  // A guildmate's call for help (0.6.0) opens the guild map, where the call is listed.
  if (row.type === "help") return { section: "map", guildDiscordId: row.guildDiscordId };
  // Phone 1.0: an officer's announcement opens Guild > News.
  if (row.type === "news") return { section: "news", guildDiscordId: row.guildDiscordId };
  // Finder stage 1: a group finder push (someone joined my group, a spot opened, my group is full, a group fits my filter) opens Groups.
  if (row.type === "group") { const group = safeGroupId(row.groupId); return { section: "groups", guildDiscordId: row.guildDiscordId, ...(group ? { groupId: group } : {}) }; }
  // Crafting (review 5): someone took or finished my crafting request opens Guild > Crafting.
  if (row.type === "craft") return { section: "crafting", guildDiscordId: row.guildDiscordId };
  // Loot (review 9): an item on my wishlist dropped opens Guild > Loot, where tonight's loot is listed.
  if (row.type === "drop") return { section: "reserves", guildDiscordId: row.guildDiscordId };
  // Bank (review 11): an officer handled my bank request opens Guild > Bank, where My requests shows it.
  if (row.type === "bank") return { section: "bank", guildDiscordId: row.guildDiscordId };
  // Polls (review 13): a new guild poll opens Guild > Polls.
  if (row.type === "poll") return { section: "polls", guildDiscordId: row.guildDiscordId };
  // Applications (review 15): a new application opens Guild > Applications.
  if (row.type === "application") return { section: "applications", guildDiscordId: row.guildDiscordId };
  if (row.type !== "raid") return null;
  return { section: "raids", guildDiscordId: row.guildDiscordId, ...(typeof row.raidId === "string" && row.raidId.length <= 200 ? { raidId: row.raidId } : {}) };
}

export type TabName = "guild" | "stats" | "play" | "news" | "me";
export type GuildPart = "roster" | "map" | "raids" | "news" | "groups" | "crafting" | "bank" | "polls" | "applications";
/**
 * Where a destination lands: the tab, and for the Guild tab which part. Wishlist and Notifications live in Me; raids open on the Raids part, and a raid
 * push (new raid, reminder, "not answered") opens that exact raid at the top of it.
 */
export function routeTarget(route: MobileRoute): { tab: TabName; part?: GuildPart; raidId?: string; notifications?: true; character?: string; groupId?: string } {
  switch (route.section) {
    // Alerts moved into Me as Notifications (owner, 6 December 2026); old /app/alerts links still land there.
    case "alerts": return { tab: "me", notifications: true };
    case "wishlist": return { tab: "me" };
    case "character": return { tab: "stats", ...(route.character ? { character: route.character } : {}) };
    case "raids": return { tab: "guild", part: "raids", ...(route.raidId ? { raidId: route.raidId } : {}) };
    case "map": return { tab: "guild", part: "map" };
    case "news": return { tab: "guild", part: "news" };
    case "groups": return { tab: "guild", part: "groups", ...(route.groupId ? { groupId: route.groupId } : {}) };
    case "crafting": return { tab: "guild", part: "crafting" };
    case "bank": return { tab: "guild", part: "bank" };
    case "polls": return { tab: "guild", part: "polls" };
    case "applications": return { tab: "guild", part: "applications" };
    default: return { tab: "guild", part: "roster" };
  }
}

/** What Android Back does: from a tab other than the home tab it goes home; on the home tab it leaves the app (null = let the system handle it). */
export function backTarget(current: TabName, home: TabName): TabName | null {
  return current === home ? null : home;
}
