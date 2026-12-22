// Apply to a guild and officer review (phone 1.0): parsing the server's answers and building the apply body. No React here.

export type Role = "TANK" | "HEALER" | "DPS";
export interface ApplyForm {
  guildDiscordId: string; guildName: string; open: boolean; note: string | null; classes: string[]; roles: Role[];
  cores: { id: string; name: string }[]; general: boolean; pending: boolean;
}
export interface ApplicationRow {
  id: string; character: string; className: string; spec: string; role: Role | null; core: { id: string; name: string } | null;
  experience: string; availability: string; notes: string | null; status: string; createdAt: string; reviewedAt: string | null; mine: boolean;
  /** Page review 15: the officer's note with the decision (newer servers). */
  reviewNote: string | null;
}
export interface ApplicationsAnswer { officer: boolean; mine: ApplicationRow[]; pending: ApplicationRow[]; recent: ApplicationRow[] }

const obj = (value: unknown): Record<string, unknown> | null => typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
const str = (value: unknown): string | null => typeof value === "string" && value ? value : null;
const ROLES: Role[] = ["TANK", "HEALER", "DPS"];
const asRole = (value: unknown): Role | null => ROLES.find((r) => r === value) ?? null;

export function parseApplyForm(body: unknown): ApplyForm | null {
  const data = obj(body);
  if (!data || !str(data.guildDiscordId) || !str(data.guildName)) return null;
  return {
    guildDiscordId: str(data.guildDiscordId)!, guildName: str(data.guildName)!, open: data.open === true, note: str(data.note), general: data.general === true, pending: data.pending === true,
    classes: Array.isArray(data.classes) ? data.classes.filter((c): c is string => typeof c === "string") : [],
    roles: Array.isArray(data.roles) ? data.roles.flatMap((r) => { const role = asRole(r); return role ? [role] : []; }) : [],
    cores: Array.isArray(data.cores) ? data.cores.flatMap((c) => { const core = obj(c); return core && str(core.id) && str(core.name) ? [{ id: str(core.id)!, name: str(core.name)! }] : []; }) : []
  };
}

function parseRow(raw: unknown): ApplicationRow[] {
  const row = obj(raw);
  if (!row || !str(row.id) || !str(row.character)) return [];
  const core = obj(row.core);
  return [{
    id: str(row.id)!, character: str(row.character)!, className: str(row.className) ?? "", spec: str(row.spec) ?? "", role: asRole(row.role),
    core: core && str(core.id) && str(core.name) ? { id: str(core.id)!, name: str(core.name)! } : null,
    experience: str(row.experience) ?? "", availability: str(row.availability) ?? "", notes: str(row.notes), status: str(row.status) ?? "PENDING",
    createdAt: str(row.createdAt) ?? "", reviewedAt: str(row.reviewedAt), mine: row.mine === true, reviewNote: str(row.reviewNote)
  }];
}

export function parseApplications(body: unknown): ApplicationsAnswer {
  const data = obj(body);
  const rows = (value: unknown) => Array.isArray(value) ? value.flatMap(parseRow) : [];
  return { officer: data?.officer === true, mine: rows(data?.mine), pending: rows(data?.pending), recent: rows(data?.recent) };
}

export const isApplications = (data: unknown): data is ApplicationsAnswer => typeof data === "object" && data !== null && "pending" in data && "mine" in data;

export interface ApplyDraft { character: string; className: string; spec: string; experience: string; availability: string; notes: string; role: Role | null; coreId: string | null }
export const EMPTY_DRAFT: ApplyDraft = { character: "", className: "", spec: "", experience: "", availability: "", notes: "", role: null, coreId: null };

/** The first thing missing or too short, or null when the draft can be sent (the server's own limits). */
export function draftProblem(draft: ApplyDraft): "character" | "className" | "spec" | "experience" | "availability" | null {
  if (draft.character.trim().length < 2) return "character";
  if (!draft.className.trim()) return "className";
  if (draft.spec.trim().length < 2) return "spec";
  if (draft.experience.trim().length < 2) return "experience";
  if (draft.availability.trim().length < 2) return "availability";
  return null;
}

/** The POST /api/v1/me/apply body; the guild is named by Discord id when the page knows it, else by its public slug. */
export function applyBody(target: { guildDiscordId?: string; slug?: string }, draft: ApplyDraft): Record<string, unknown> {
  return {
    ...(target.guildDiscordId ? { guildDiscordId: target.guildDiscordId } : { slug: target.slug }),
    character: draft.character.trim(),
    answers: {
      className: draft.className.trim(), spec: draft.spec.trim(), experience: draft.experience.trim(), availability: draft.availability.trim(),
      ...(draft.notes.trim() ? { notes: draft.notes.trim() } : {}), ...(draft.role ? { role: draft.role } : {}), ...(draft.coreId ? { coreId: draft.coreId } : {})
    }
  };
}

// Page review 15 (22 Dec 2026, Kevin: "All 6"): waiting time, role and core filters, folded long answers.

/** Whole days an application has waited, or null without a date. */
export function waitingDays(createdAt: string, now = Date.now()): number | null {
  const at = Date.parse(createdAt);
  return Number.isFinite(at) ? Math.max(0, Math.floor((now - at) / 86_400_000)) : null;
}

/** The roles that appear among these applications, in Tank, Healer, DPS order. */
export const rolesIn = (rows: readonly ApplicationRow[]): Role[] => ROLES.filter((role) => rows.some((row) => row.role === role));

/** The cores these applications are for ("general" for none), in first-seen order. */
export function coresIn(rows: readonly ApplicationRow[]): { id: string; name: string | null }[] {
  const out: { id: string; name: string | null }[] = [];
  for (const row of rows) {
    const id = row.core?.id ?? "general";
    if (!out.some((core) => core.id === id)) out.push({ id, name: row.core?.name ?? null });
  }
  return out;
}

/** Applications matching the chosen role and core (null: any). */
export const filterApplications = (rows: readonly ApplicationRow[], role: Role | null, core: string | null): ApplicationRow[] =>
  rows.filter((row) => (!role || row.role === role) && (!core || (row.core?.id ?? "general") === core));

/** Whether an answer is long enough to fold to three lines. */
export const isLongAnswer = (text: string): boolean => text.length > 180 || text.split("\n").length > 3;
