// Officer announcements (phone app 1.0): the answer of GET /api/v1/me/announcements, read defensively, and the composer's checks.

export const TITLE_MAX = 80;
export const BODY_MAX = 1000;

export interface Announcement { id: string; title: string; body: string; author: string | null; pushed: boolean; createdAt: string; mine: boolean; pinned: boolean; edited: boolean }
export interface AnnouncementList { announcements: Announcement[]; officer: boolean }

const obj = (v: unknown): Record<string, unknown> | null => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;

export function parseAnnouncements(data: unknown): AnnouncementList {
  const root = obj(data);
  const list = Array.isArray(root?.["announcements"]) ? root["announcements"] as unknown[] : [];
  const announcements: Announcement[] = [];
  for (const raw of list) {
    const row = obj(raw);
    if (!row || typeof row["id"] !== "string" || typeof row["title"] !== "string" || typeof row["body"] !== "string") continue;
    announcements.push({ id: row["id"], title: row["title"], body: row["body"], author: typeof row["author"] === "string" ? row["author"] : null,
      pushed: row["pushed"] === true, createdAt: typeof row["createdAt"] === "string" ? row["createdAt"] : "", mine: row["mine"] === true,
      // Page review 12 (optional, from newer servers): the pinned post and whether its text was changed after posting.
      pinned: row["pinned"] === true, edited: typeof row["editedAt"] === "string" });
  }
  return { announcements: announcements.slice(0, 30), officer: root?.["officer"] === true };
}

export const isAnnouncementList = (data: unknown): data is AnnouncementList => !!obj(data) && Array.isArray(obj(data)!["announcements"]) && typeof obj(data)!["officer"] === "boolean";

/** The composer is ready to send: a title and a text within the limits. */
export function composerProblem(title: string, body: string): "title" | "body" | "long" | null {
  if (!title.trim()) return "title";
  if (!body.trim()) return "body";
  if (title.trim().length > TITLE_MAX || body.trim().length > BODY_MAX) return "long";
  return null;
}

/** What a tapped news push carries (data.type === "news"): the guild to open the list for. */
export function newsPushTarget(data: unknown): { guildDiscordId: string; id: string | null } | null {
  const d = obj(data);
  if (!d || d["type"] !== "news" || typeof d["guildDiscordId"] !== "string") return null;
  return { guildDiscordId: d["guildDiscordId"], id: typeof d["id"] === "string" ? d["id"] : null };
}

// Page review 12 (22 Dec 2026, Kevin: "All 6"): new marks, folding long posts, tappable links and the officers' kept draft.

/** Ids of posts made since I last opened News, not by me. Nothing is new on the first visit (no date yet). */
export function newSince(posts: readonly Announcement[], seenAt: string | undefined): Set<string> {
  if (!seenAt) return new Set();
  const since = Date.parse(seenAt);
  if (!Number.isFinite(since)) return new Set();
  return new Set(posts.filter((post) => !post.mine && Date.parse(post.createdAt) > since).map((post) => post.id));
}

/** Whether a post is long enough to fold to four lines. */
export const isLongPost = (body: string): boolean => body.length > 260 || body.split("\n").length > 4;

/** Plain text split into text and web links (https only, plus http), with trailing punctuation left outside the link. */
export function linkPieces(text: string): { text: string; url?: string }[] {
  const pieces: { text: string; url?: string }[] = [];
  const pattern = /https?:\/\/[^\s<>"]+/g;
  let last = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    let url = match[0];
    const trail = /[.,;:!?)\]'»]+$/.exec(url)?.[0] ?? "";
    if (trail) url = url.slice(0, -trail.length);
    if (match.index > last) pieces.push({ text: text.slice(last, match.index) });
    pieces.push({ text: url, url });
    last = match.index + url.length;
  }
  if (last < text.length) pieces.push({ text: text.slice(last) });
  return pieces.length ? pieces : [{ text }];
}

export interface NewsDraft { title: string; body: string; push: boolean }
/** Per server, the officer's unfinished announcement. */
export function parseNewsDrafts(raw: string): Record<string, NewsDraft> {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return {}; }
  if (!obj(value)) return {};
  const out: Record<string, NewsDraft> = {};
  for (const [guild, draft] of Object.entries(value as Record<string, unknown>)) {
    const d = obj(draft);
    if (!/^\d{5,30}$/.test(guild) || !d) continue;
    const title = typeof d["title"] === "string" ? d["title"].slice(0, TITLE_MAX) : "";
    const body = typeof d["body"] === "string" ? d["body"].slice(0, BODY_MAX) : "";
    if (title || body) out[guild] = { title, body, push: d["push"] === true };
  }
  return out;
}
export function withNewsDraft(drafts: Record<string, NewsDraft>, guild: string, draft: NewsDraft | null): Record<string, NewsDraft> {
  const next = { ...drafts };
  if (!draft || (!draft.title.trim() && !draft.body.trim())) delete next[guild];
  else next[guild] = draft;
  return next;
}
