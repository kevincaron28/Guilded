// Phone app 1.0, guild polls: parsing the server's answer and the pure rules of picking. No React here.

export interface Poll {
  id: string;
  question: string;
  options: string[];
  maxChoices: number;
  closed: boolean;
  closesAt: string | null;
  createdAt: string;
  counts: number[];
  total: number;
  mine: number[];
}

const record = (value: unknown): Record<string, unknown> | null => typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
const ints = (value: unknown): number[] => Array.isArray(value) ? value.filter((n): n is number => Number.isInteger(n) && n >= 0) : [];

export function parsePoll(value: unknown): Poll | null {
  const row = record(value);
  if (!row || typeof row["id"] !== "string" || typeof row["question"] !== "string" || !Array.isArray(row["options"])) return null;
  const options = row["options"].filter((o): o is string => typeof o === "string");
  if (options.length < 2) return null;
  const counts = options.map((_, index) => { const n = ints(row["counts"] as unknown)[index]; return typeof n === "number" ? n : 0; });
  return {
    id: row["id"], question: row["question"], options,
    maxChoices: Math.min(Math.max(Number.isInteger(row["maxChoices"]) ? row["maxChoices"] as number : 1, 1), options.length),
    closed: row["closed"] === true, closesAt: typeof row["closesAt"] === "string" ? row["closesAt"] : null,
    createdAt: typeof row["createdAt"] === "string" ? row["createdAt"] : "",
    counts, total: Number.isInteger(row["total"]) ? row["total"] as number : 0, mine: ints(row["mine"]).filter((n) => n < options.length)
  };
}

export function parsePolls(body: unknown): Poll[] | null {
  const rows = record(body)?.["polls"];
  if (!Array.isArray(rows)) return null;
  return rows.map(parsePoll).filter((poll): poll is Poll => poll !== null);
}

/** The polls shown: open first, then closed. */
export const isOpen = (poll: Poll, now = Date.now()): boolean => !poll.closed && !(poll.closesAt && Date.parse(poll.closesAt) <= now);

/** The picks after tapping `option`: single choice replaces, multiple choice toggles and stops at the limit (null = at the limit). */
export function nextPicks(poll: Pick<Poll, "maxChoices">, picks: number[], option: number): number[] | null {
  if (poll.maxChoices <= 1) return [option];
  if (picks.includes(option)) return picks.filter((n) => n !== option);
  return picks.length >= poll.maxChoices ? null : [...picks, option].sort((a, b) => a - b);
}

/** Share of the voters who picked an option, 0 to 100. */
export function share(count: number, total: number): number {
  return total > 0 ? Math.round((Math.min(count, total) / total) * 100) : 0;
}

export interface NewPoll { question: string; options: string[]; closesInHours: number; multi: boolean }

/** The form's body for POST /api/v1/me/polls/create, or null while the form is not valid (3+ letters, 2 to 10 different options). */
export function newPollBody(guildDiscordId: string, form: { question: string; options: string[]; hours: string; multi: boolean }): (NewPoll & { guildDiscordId: string }) | null {
  const question = form.question.trim();
  const options = form.options.map((o) => o.trim().slice(0, 80)).filter(Boolean);
  if (question.length < 3 || options.length < 2 || options.length > 10 || new Set(options.map((o) => o.toLowerCase())).size !== options.length) return null;
  const hours = form.hours.trim() === "" ? 0 : Number(form.hours);
  if (!Number.isFinite(hours) || hours < 0 || hours > 720) return null;
  return { guildDiscordId, question: question.slice(0, 250), options, closesInHours: hours, multi: form.multi && options.length > 2 };
}
