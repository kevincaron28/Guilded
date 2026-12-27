import type { PrismaClient, RaidRole } from "../generated/prisma/client.js";
import { ApplicationStatus } from "../generated/prisma/client.js";
import { createApplicationService } from "./application.js";
import { CLASSES } from "../wow-data.js";
import { editionClass, editionClasses } from "./edition-facts.js";
import { guildEdition } from "./game-edition.js";

// Phone app 1.0: apply to a guild from its public page, and officers review applications on the phone.
// Applying needs only a signed-in Discord user (the applicant may not be in the guild yet); reviewing needs the officer check the
// route makes in Discord (all applications for an officer, one core's for that core's officers). Decisions go through the same
// application service as the Discord card buttons (transition), and the route then runs the same follow-ups (roles, core roster, card).

type Db = Pick<PrismaClient, "guild" | "guildPage" | "recruitmentListing" | "member" | "application" | "raidCore" | "guildSettings">;

const GUILD_ID = /^\d{5,30}$/;
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const ROLES: RaidRole[] = ["TANK", "HEALER", "DPS"];
export const RECENT_DECIDED = 30;

export interface ApplyForm {
  guildDiscordId: string;
  guildName: string;
  /** The guild (or one of its cores) is listed as taking applications. */
  open: boolean;
  note: string | null;
  classes: readonly string[];
  roles: readonly RaidRole[];
  /** Cores taking applications (empty: a general guild application only). */
  cores: { id: string; name: string }[];
  /** A general guild application is taken (the guild's own listing is open). */
  general: boolean;
  /** I already have an application waiting in this guild. */
  pending: boolean;
}

export interface ApplicationRow {
  id: string; character: string; className: string; spec: string; role: RaidRole | null; core: { id: string; name: string } | null;
  experience: string; availability: string; notes: string | null; status: ApplicationStatus; createdAt: string; reviewedAt: string | null; mine: boolean;
  /** Page review 15: the officer's note with the decision (optional on the wire). */
  reviewNote?: string | null;
}
export interface ApplicationsAnswer { officer: boolean; mine: ApplicationRow[]; pending: ApplicationRow[]; recent: ApplicationRow[] }

/** What a reviewer may see and decide: every application (guild officer) or the listed cores' (core officers). */
export type ReviewScope = { all: true } | { all: false; coreIds: string[] };

const NO_FORM_ROLES = ROLES;

async function guildFor(database: Db, input: { guildDiscordId?: unknown; slug?: unknown }, allows: (id: string) => boolean) {
  if (typeof input.guildDiscordId === "string" && GUILD_ID.test(input.guildDiscordId)) {
    if (!allows(input.guildDiscordId)) return null;
    const guilds = await database.guild.findMany({ where: { discordId: input.guildDiscordId }, select: { id: true, discordId: true, name: true, isTestServer: true }, take: 1 });
    return guilds[0] && !guilds[0].isTestServer ? guilds[0] : null;
  }
  // A public guild page knows only its slug, never the Discord server id.
  if (typeof input.slug === "string" && SLUG.test(input.slug)) {
    const page = await database.guildPage.findFirst({ where: { slug: input.slug, published: true }, select: { guild: { select: { id: true, discordId: true, name: true, isTestServer: true } } } });
    return page && !page.guild.isTestServer && allows(page.guild.discordId) ? page.guild : null;
  }
  return null;
}

/** The guild's application form and whether it takes applications; null for a server Guilded does not serve. */
export async function applyFormFor(database: Db, discordUserId: string, input: { guildDiscordId?: unknown; slug?: unknown }, allows: (id: string) => boolean = () => true): Promise<ApplyForm | null> {
  const guild = await guildFor(database, input, allows);
  if (!guild) return null;
  const [listings, pending] = await Promise.all([
    database.recruitmentListing.findMany({ where: { guildId: guild.id, open: true }, select: { coreId: true, classes: true, roles: true, note: true, core: { select: { id: true, name: true, archivedAt: true } } } }),
    database.application.count({ where: { guildId: guild.id, status: { in: ["PENDING", "TRIAL"] }, member: { discordUserId } } })
  ]);
  const general = listings.find((row) => !row.coreId) ?? null;
  const cores = listings.flatMap((row) => row.core && !row.core.archivedAt ? [{ id: row.core.id, name: row.core.name }] : []);
  const classes = [...new Set(listings.flatMap((row) => row.classes))];
  const roles = [...new Set(listings.flatMap((row) => row.roles.filter((r): r is RaidRole => (ROLES as string[]).includes(r))))];
  return {
    guildDiscordId: guild.discordId, guildName: guild.name, open: !!general || cores.length > 0, note: general?.note ?? listings.find((row) => row.note)?.note ?? null,
    classes: classes.length ? classes : editionClasses(await guildEdition(database, guild.id)), roles: roles.length ? roles : NO_FORM_ROLES, cores, general: !!general, pending: pending > 0
  };
}

const text = (value: unknown, min: number, max: number): string | null => typeof value === "string" && value.trim().length >= min && value.trim().length <= max ? value.trim() : null;

export type ApplyOutcome =
  | { status: "ok"; application: { id: string; guildId: string; coreId: string | null }; guildDiscordId: string; created: unknown }
  | { status: "invalid" } | { status: "gone" } | { status: "closed" } | { status: "pending" } | { status: "refused"; message: string };

/** One application. Answers: className, spec, experience, availability, notes?, role?, coreId?; `character` is the character name. */
export async function submitApplication(database: Db, discordUserId: string, body: { answers?: unknown; character?: unknown; guildDiscordId?: unknown; slug?: unknown }, allows: (id: string) => boolean = () => true): Promise<ApplyOutcome> {
  const answers = body.answers && typeof body.answers === "object" && !Array.isArray(body.answers) ? body.answers as { className?: unknown; spec?: unknown; experience?: unknown; availability?: unknown; notes?: unknown; role?: unknown; coreId?: unknown } : null;
  if (!answers) return { status: "invalid" };
  const character = text(body.character, 2, 60);
  const className = typeof answers.className === "string" ? CLASSES.find((name) => name.toLowerCase() === (answers.className as string).trim().toLowerCase()) : undefined;
  const spec = text(answers.spec, 2, 40);
  const experience = text(answers.experience, 2, 500);
  const availability = text(answers.availability, 2, 200);
  const notes = answers.notes === undefined || answers.notes === null || answers.notes === "" ? undefined : text(answers.notes, 1, 500);
  const role = answers.role === undefined || answers.role === null || answers.role === "" ? undefined : ROLES.find((r) => r === answers.role);
  const coreId = answers.coreId === undefined || answers.coreId === null || answers.coreId === "" ? undefined : typeof answers.coreId === "string" && ID.test(answers.coreId) ? answers.coreId : null;
  if (!character || !className || !spec || !experience || !availability || notes === null || (answers.role && !role) || coreId === null) return { status: "invalid" };
  const form = await applyFormFor(database, discordUserId, body, allows);
  if (!form) return { status: "gone" };
  if (!form.open || (coreId ? !form.cores.some((core) => core.id === coreId) : !form.general)) return { status: "closed" };
  if (form.pending) return { status: "pending" };
  const guild = await guildFor(database, body, allows);
  if (!guild) return { status: "gone" };
  // A class the guild's WoW version does not have (the form never offers one).
  if (!editionClass(className, await guildEdition(database, guild.id))) return { status: "invalid" };
  // The application needs a member row. Someone not in the server yet gets an INACTIVE one: it opens nothing (every phone route needs ACTIVE).
  let member = await database.member.findFirst({ where: { guildId: guild.id, discordUserId }, select: { id: true } });
  if (!member) {
    const known = await database.member.findFirst({ where: { discordUserId }, select: { displayName: true }, orderBy: { createdAt: "asc" } });
    // A double tap can race this create; the row the other request made is then the one to use.
    member = await database.member.create({ data: { guildId: guild.id, discordUserId, displayName: known?.displayName ?? "Applicant", status: "INACTIVE" }, select: { id: true } })
      .catch(async (error: unknown) => {
        const existing = await database.member.findFirst({ where: { guildId: guild.id, discordUserId }, select: { id: true } });
        if (existing) return existing;
        throw error;
      });
  }
  try {
    const created = await createApplicationService(database as unknown as PrismaClient).create({
      guildId: guild.id, memberId: member.id, character, className, spec, experience, availability,
      ...(notes ? { notes } : {}), ...(coreId ? { coreId } : {}), ...(role ? { role } : {})
    });
    return { status: "ok", application: { id: created.id, guildId: guild.id, coreId: created.coreId ?? null }, guildDiscordId: guild.discordId, created };
  } catch (error) {
    return { status: "refused", message: error instanceof Error ? error.message : "The application was not accepted." };
  }
}

const select = { id: true, character: true, className: true, spec: true, role: true, coreId: true, experience: true, availability: true, notes: true, status: true, createdAt: true, reviewedAt: true, reviewNote: true,
  core: { select: { id: true, name: true } }, member: { select: { discordUserId: true } } } as const;
type Row = {
  id: string; character: string; className: string; spec: string; role: RaidRole | null; coreId: string | null; experience: string; availability: string; notes: string | null; status: ApplicationStatus;
  createdAt: Date; reviewedAt: Date | null; reviewNote?: string | null; core: { id: string; name: string } | null; member: { discordUserId: string };
};
const present = (row: Row, discordUserId: string): ApplicationRow => ({
  id: row.id, character: row.character, className: row.className, spec: row.spec, role: row.role, core: row.core, experience: row.experience, availability: row.availability, notes: row.notes,
  status: row.status, createdAt: row.createdAt.toISOString(), reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null, mine: row.member.discordUserId === discordUserId,
  reviewNote: row.reviewNote ?? null
});
const inScope = (scope: ReviewScope, row: { coreId: string | null }) => scope.all || (row.coreId !== null && scope.coreIds.includes(row.coreId));

/** My applications, plus (with a review scope) the pending ones and the recently decided ones I may review. Null: not a server Guilded serves. */
export async function applicationsFor(database: Db, discordUserId: string, guildDiscordId: unknown, scope: ReviewScope | null, allows: (id: string) => boolean = () => true): Promise<ApplicationsAnswer | null> {
  const guild = await guildFor(database, { guildDiscordId }, allows);
  if (!guild) return null;
  const canReview = scope !== null && (scope.all || scope.coreIds.length > 0);
  const [mine, queue, decided] = await Promise.all([
    database.application.findMany({ where: { guildId: guild.id, member: { discordUserId } }, select, orderBy: { createdAt: "desc" }, take: 20 }),
    canReview ? database.application.findMany({ where: { guildId: guild.id, status: { in: ["PENDING", "TRIAL"] }, ...(scope.all ? {} : { coreId: { in: scope.coreIds } }) }, select, orderBy: { createdAt: "asc" }, take: 100 }) : [],
    canReview ? database.application.findMany({ where: { guildId: guild.id, status: { in: ["APPROVED", "REJECTED"] }, ...(scope.all ? {} : { coreId: { in: scope.coreIds } }) }, select, orderBy: { reviewedAt: "desc" }, take: RECENT_DECIDED }) : []
  ]);
  return { officer: canReview, mine: mine.map((row) => present(row, discordUserId)), pending: queue.map((row) => present(row, discordUserId)), recent: decided.map((row) => present(row, discordUserId)) };
}

export type DecideOutcome =
  | { status: "ok"; decision: ApplicationStatus; application: unknown; guildId: string; guildDiscordId: string; note: string | null }
  | { status: "invalid" } | { status: "gone" } | { status: "forbidden" } | { status: "refused"; message: string };

/** accept -> APPROVED, refuse -> REJECTED, through the application service's transition (a decided application cannot change again). */
export const REVIEW_NOTE_MAX = 300;
export async function decideApplication(database: Db, reviewerDiscordUserId: string, input: { guildDiscordId?: unknown; applicationId?: unknown; decision?: unknown; note?: unknown }, scope: ReviewScope, allows: (id: string) => boolean = () => true): Promise<DecideOutcome> {
  if (typeof input.applicationId !== "string" || !ID.test(input.applicationId) || (input.decision !== "accept" && input.decision !== "refuse")) return { status: "invalid" };
  // Page review 15: an optional short note from the officer (optional, additive).
  if (input.note !== undefined && (typeof input.note !== "string" || input.note.length > REVIEW_NOTE_MAX)) return { status: "invalid" };
  // eslint-disable-next-line no-control-regex -- stripping control characters is the point
  const note = typeof input.note === "string" ? input.note.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim() || null : null;
  const guild = await guildFor(database, { guildDiscordId: input.guildDiscordId }, allows);
  if (!guild) return { status: "gone" };
  const service = createApplicationService(database as unknown as PrismaClient);
  const application = await service.get(guild.id, input.applicationId);
  if (!application) return { status: "gone" };
  if (!inScope(scope, application)) return { status: "forbidden" };
  const decision = input.decision === "accept" ? ApplicationStatus.APPROVED : ApplicationStatus.REJECTED;
  try {
    await service.transition(guild.id, application.id, decision, reviewerDiscordUserId);
  } catch (error) {
    return { status: "refused", message: error instanceof Error ? error.message : "The application could not be changed." };
  }
  if (note) await database.application.update({ where: { id: application.id }, data: { reviewNote: note } });
  return { status: "ok", decision, application, guildId: guild.id, guildDiscordId: guild.discordId, note };
}
