// Guild > Tools (phone page review 7, 22 Dec 2026, Kevin: "All 6"): the pure rules behind the Tools grid's live counts, the Recent row
// and the tool chosen for the top bar. The grid is ToolsHub.tsx; the stored values are in storage.ts.

// Groups has a tab of its own in the bar since 28 December 2026 (Kevin: the group tool was "hidden in back of a couple clicks"), so it is
// not a choice here; a phone that had chosen it gets Crafting back beside it.
export type BarTool = "crafting" | "map" | "roster" | "bank" | "news" | "polls" | "activity";
export const BAR_TOOLS: BarTool[] = ["crafting", "map", "roster", "bank", "news", "polls", "activity"];
export const DEFAULT_BAR_TOOL: BarTool = "crafting";
export const parseBarTool = (raw: string): BarTool => (BAR_TOOLS as string[]).includes(raw) ? raw as BarTool : DEFAULT_BAR_TOOL;

export const RECENT_MAX = 3;
/** The stored Recent row: known ids only, no repeats, at most three. */
export function parseRecentTools(raw: string, known: readonly string[]): string[] {
  let list: unknown;
  try { list = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(list)) return [];
  return [...new Set(list.filter((id): id is string => typeof id === "string" && known.includes(id)))].slice(0, RECENT_MAX);
}
/** The tool just opened goes first; the rest keep their order. */
export function addRecentTool(list: readonly string[], id: string): string[] {
  return [id, ...list.filter((other) => other !== id)].slice(0, RECENT_MAX);
}

/** Per server, when News was last opened (ISO). */
export type ToolsSeen = Record<string, { news?: string }>;
export function parseToolsSeen(raw: string): ToolsSeen {
  try {
    const value = JSON.parse(raw) as unknown;
    return value && typeof value === "object" && !Array.isArray(value) ? value as ToolsSeen : {};
  } catch { return {}; }
}
export function markNewsSeen(seen: ToolsSeen, guildDiscordId: string, at: Date): ToolsSeen {
  return { ...seen, [guildDiscordId]: { ...seen[guildDiscordId], news: at.toISOString() } };
}

/** Polls still open that I have not voted in. */
export function openPollsToAnswer(polls: readonly { closed: boolean; mine: number[] }[]): number {
  return polls.filter((poll) => !poll.closed && poll.mine.length === 0).length;
}
/** Announcements posted since I last opened News; none counts on the first visit (no date yet), so the badge never starts at 30. */
export function newPosts(posts: readonly { createdAt: string; mine: boolean }[], seenAt: string | undefined): number {
  if (!seenAt) return 0;
  const since = Date.parse(seenAt);
  return posts.filter((post) => !post.mine && Date.parse(post.createdAt) > since).length;
}
