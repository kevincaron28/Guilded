// Officer announcements (phone app 1.0): the answer of GET /api/v1/me/announcements, read defensively, and the composer's checks.

export const TITLE_MAX = 80;
export const BODY_MAX = 1000;

export interface Announcement { id: string; title: string; body: string; author: string | null; pushed: boolean; createdAt: string; mine: boolean }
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
      pushed: row["pushed"] === true, createdAt: typeof row["createdAt"] === "string" ? row["createdAt"] : "", mine: row["mine"] === true });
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
