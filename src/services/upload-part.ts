// Client audit 2 Dec 2026, finding 1: a companion splits a big export into several requests (companion/upload-split.mjs), and every
// request is answered on its own. The optional `part` field of an addon-import answer says whether THIS request's rows were stored and
// will be applied, and how many rows of each split list the bot read from it. The companion marks only the rows of accepted parts as sent;
// a refused part is sent again. Older companions ignore the field (additive, docs/COMPAT_POLICY.md).

/** The lists a companion may send in a part of their own (companion/upload-split.mjs SECTIONS). */
export const PART_SECTIONS = ["characters", "recipes", "duelResults", "milestones", "dungeonRuns"] as const;

export type UploadPartResult = {
  accepted: boolean;
  received: Partial<Record<(typeof PART_SECTIONS)[number], number>>;
  reason?: string;
};

/** `{ part }` to spread into an addon-import answer. `accepted`: stored and applied (or being applied, or waiting for officer review). */
export function uploadPart(snapshot: unknown, accepted: boolean, reason?: string | null): { part: UploadPartResult } {
  const source = snapshot && typeof snapshot === "object" ? snapshot as Record<string, unknown> : {};
  const received: UploadPartResult["received"] = {};
  for (const key of PART_SECTIONS) {
    const rows = source[key];
    if (Array.isArray(rows) && rows.length) received[key] = rows.length;
  }
  return { part: { accepted, received, ...(reason && !accepted ? { reason: reason.slice(0, 300) } : {}) } };
}

/** True for part 2 and later of a split upload (`x-companion-part: 2/4`): its rows are in no other request, so its apply is never replaced. */
export function laterSplitPart(header: string | undefined | null): boolean {
  const match = typeof header === "string" ? /^(\d{1,3})\/(\d{1,3})$/.exec(header.trim()) : null;
  return !!match && Number(match[1]) > 1 && Number(match[1]) <= Number(match[2]);
}
