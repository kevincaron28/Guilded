import type { PrismaClient, RaidTemplate } from "../generated/prisma/client.js";
import { raidPreset } from "./raid-presets.js";
import { localParts, parseRaidTime } from "./raid-time.js";
import type { CreateRaidInput } from "./raid.js";

// Raid templates (6 December 2026): an officer saves a raid setup once and posts an ordinary raid from it.

export const MAX_RAID_TEMPLATES = 25;
const HOUR_MS = 3_600_000;
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export interface TemplateOptions {
  title?: string | null;
  description?: string | null;
  time?: string | null;
  coreId?: string | null;
  preset?: string | null;
  tankLimit?: number | null;
  healerLimit?: number | null;
  dpsLimit?: number | null;
  meleeLimit?: number | null;
  rangedLimit?: number | null;
  bosses?: string | null;
  closeHours?: number | null;
  repeatWeekly?: boolean | null;
}

export type TemplateData = Omit<RaidTemplate, "id" | "guildId" | "name" | "nameKey" | "createdBy" | "createdAt" | "updatedAt">;

type SourceRaid = {
  title: string; description: string | null; scheduledAt: Date; coreId: string | null; signupsCloseAt: Date | null; repeatWeekly: boolean;
  tankLimit: number | null; healerLimit: number | null; dpsLimit: number | null; meleeLimit: number | null; rangedLimit: number | null;
  bosses: { name: string }[];
};

/** "friday 20:00": the raid's weekday and time in the server's timezone, readable again by parseRaidTime. */
export function weekdayTime(date: Date, timeZone: string): string {
  const parts = localParts(date, timeZone);
  return `${WEEKDAYS[parts.weekday]} ${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`;
}

/**
 * What a template holds. A typed option wins, then the raid being copied, then what the template of the same name already
 * had (saving over a name updates it). A preset sets the three role seats unless they are typed.
 */
export function templateData(options: TemplateOptions, source: SourceRaid | null, previous: RaidTemplate | null, timeZone: string, now = new Date()): TemplateData {
  const preset = raidPreset(options.preset);
  const pick = <T>(typed: T | null | undefined, copied: T | null | undefined, kept: T | null | undefined): T | null =>
    typed ?? (source ? copied ?? null : kept ?? null);
  const title = (options.title ?? source?.title ?? previous?.title ?? "").trim();
  if (title.length < 3) throw new Error("Give the template a raid title (title:), or copy a raid (raid:). / Donne un titre de raid (title:), ou copie un raid (raid:).");
  const time = pick(options.time?.trim(), source ? weekdayTime(source.scheduledAt, timeZone) : null, previous?.time);
  // A typo is refused now, not on the night someone posts from the template.
  if (options.time) parseRaidTime(options.time.trim(), timeZone, now);
  const closeHours = pick(options.closeHours, source?.signupsCloseAt ? Math.round((source.scheduledAt.getTime() - source.signupsCloseAt.getTime()) / HOUR_MS) : null, previous?.closeHours);
  const typedBosses = options.bosses?.split(",").map((name) => name.trim()).filter(Boolean);
  const seats = {
    tankLimit: pick(options.tankLimit ?? preset?.tankLimit, source?.tankLimit, previous?.tankLimit),
    healerLimit: pick(options.healerLimit ?? preset?.healerLimit, source?.healerLimit, previous?.healerLimit),
    dpsLimit: pick(options.dpsLimit ?? preset?.dpsLimit, source?.dpsLimit, previous?.dpsLimit),
    meleeLimit: pick(options.meleeLimit, source?.meleeLimit, previous?.meleeLimit),
    rangedLimit: pick(options.rangedLimit, source?.rangedLimit, previous?.rangedLimit)
  };
  return {
    title,
    description: pick(options.description?.trim(), source?.description, previous?.description),
    time,
    coreId: pick(options.coreId, source?.coreId, previous?.coreId),
    ...seats,
    bosses: typedBosses ?? (source ? source.bosses.map((boss) => boss.name) : previous?.bosses ?? []),
    // A deadline from a raid whose start was moved can fall outside 1-168 hours: then there is none.
    closeHours: closeHours !== null && closeHours >= 1 && closeHours <= 168 ? closeHours : null,
    repeatWeekly: options.repeatWeekly ?? (source ? source.repeatWeekly : previous?.repeatWeekly ?? false)
  };
}

/** The raid a template makes, at `time` (typed when posting) or at the template's usual time. */
export function raidFromTemplate(template: RaidTemplate, input: { time?: string | null; createdBy: string; timeZone: string; now?: Date }): CreateRaidInput {
  const time = input.time?.trim() || template.time;
  if (!time) throw new Error("This template has no usual time: add time:. / Ce modèle n'a pas d'heure : ajoute time:.");
  return {
    guildId: template.guildId,
    title: template.title,
    scheduledAt: parseRaidTime(time, input.timeZone, input.now ?? new Date()),
    createdBy: input.createdBy,
    ...(template.description ? { description: template.description } : {}),
    ...(template.coreId ? { coreId: template.coreId } : {}),
    ...(template.tankLimit === null ? {} : { tankLimit: template.tankLimit }),
    ...(template.healerLimit === null ? {} : { healerLimit: template.healerLimit }),
    ...(template.dpsLimit === null ? {} : { dpsLimit: template.dpsLimit }),
    ...(template.meleeLimit === null ? {} : { meleeLimit: template.meleeLimit }),
    ...(template.rangedLimit === null ? {} : { rangedLimit: template.rangedLimit }),
    ...(template.bosses.length ? { bosses: template.bosses } : {}),
    ...(template.closeHours === null ? {} : { signupsCloseHours: template.closeHours }),
    ...(template.repeatWeekly ? { repeatWeekly: true } : {})
  };
}

type Db = Pick<PrismaClient, "raidTemplate">;
export const templateKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

export function listTemplates(database: Db, guildId: string): Promise<RaidTemplate[]> {
  return database.raidTemplate.findMany({ where: { guildId }, orderBy: { nameKey: "asc" }, take: MAX_RAID_TEMPLATES });
}

export function findTemplate(database: Db, guildId: string, value: string): Promise<RaidTemplate | null> {
  return database.raidTemplate.findFirst({ where: { guildId, OR: [{ id: value }, { nameKey: templateKey(value) }] } });
}

export async function saveTemplate(database: Db, guildId: string, name: string, createdBy: string, data: TemplateData): Promise<{ template: RaidTemplate; updated: boolean }> {
  const clean = name.trim().replace(/\s+/g, " ");
  if (!clean) throw new Error("Give the template a name. / Donne un nom au modèle.");
  const nameKey = templateKey(clean);
  const existing = await database.raidTemplate.findUnique({ where: { guildId_nameKey: { guildId, nameKey } } });
  if (!existing && await database.raidTemplate.count({ where: { guildId } }) >= MAX_RAID_TEMPLATES) {
    throw new Error(`A server keeps at most ${MAX_RAID_TEMPLATES} raid templates: delete one first. / Maximum ${MAX_RAID_TEMPLATES} modèles : supprimes-en un.`);
  }
  const template = await database.raidTemplate.upsert({
    where: { guildId_nameKey: { guildId, nameKey } },
    create: { ...data, guildId, name: clean, nameKey, createdBy },
    update: { ...data, name: clean }
  });
  return { template, updated: Boolean(existing) };
}
