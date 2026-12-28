import type { PrismaClient } from "../generated/prisma/client.js";
import { asLang, type Lang } from "../i18n.js";
import { createAuditService } from "./audit.js";
import { corePrivateChannel } from "./core-privacy.js";
import { applyAbsencesToRaid } from "./mobile-absences.js";
import { closePugRequest, pugTargets } from "./pug-requests.js";
import { takeOffAlliance } from "./raid-alliance.js";

// Recruiting for a raid core's raid (owner, 27 December 2026): the only way such a raid leaves the core. An officer chooses
// between this Discord only (the guild's signup channel) and other guilds too (the PUG board, services/pug-requests.ts).
// Stopping takes everything public down again. The caller refreshes the signup post (syncSignupEmbed or a RAID_POST job).

type Db = PrismaClient;
const pick = (lang: Lang, en: string, fr: string) => (lang === "fr" ? fr : en);

export type StartResult = "started" | "already" | "no-core" | "closed" | "no-channel";

/** Opens a core raid to this Discord. Changes nothing on Discord by itself. */
export async function startRecruiting(db: Db, input: { guildId: string; raidId: string; by: string }, now = new Date()): Promise<StartResult> {
  const raid = await db.raid.findFirst({ where: { id: input.raidId, guildId: input.guildId }, select: { id: true, title: true, coreId: true, status: true, scheduledAt: true, recruitingAt: true } });
  if (!raid?.coreId) return "no-core";
  if (raid.status !== "PLANNED" || raid.scheduledAt <= now) return "closed";
  if (raid.recruitingAt) return "already";
  if (!(await db.guildSettings.findUnique({ where: { guildId: input.guildId }, select: { raidSignupChannelId: true } }))?.raidSignupChannelId) return "no-channel";
  await db.raid.updateMany({ where: { id: raid.id, guildId: input.guildId }, data: { recruitingAt: now, recruitingBy: input.by } });
  await applyAbsencesToRaid(db, { ...raid, guildId: input.guildId, recruitingAt: now });
  await createAuditService(db).record({ guildId: input.guildId, actorId: input.by, action: "RAID_OFFICER", entityId: raid.id, metadata: { change: "recruit-start", title: raid.title } });
  return "started";
}

/** Makes a core raid private again: no public post, no public sharing, no copy in the alliance's guilds, no request to other guilds. Answers how many
 *  of this guild's players from outside the core stay signed up, and whether it was shared with an alliance (whose sign-ups are gone). */
export async function stopRecruiting(db: Db, input: { guildId: string; raidId: string; by: string }, allows: (id: string) => boolean = () => true, now = new Date()): Promise<{ stopped: boolean; outsiders: number; unshared: boolean }> {
  const raid = await db.raid.findFirst({ where: { id: input.raidId, guildId: input.guildId }, select: { id: true, title: true, coreId: true, recruitingAt: true, allianceId: true } });
  if (!raid?.coreId) return { stopped: false, outsiders: 0, unshared: false };
  await db.raid.updateMany({ where: { id: raid.id, guildId: input.guildId }, data: { recruitingAt: null, recruitingBy: null, publicPug: false } });
  if (raid.allianceId) await takeOffAlliance(db, raid.id);
  const requests = await db.pugRequest.findMany({ where: { raidId: raid.id, status: "OPEN" }, select: { id: true } });
  for (const request of requests) await closePugRequest(db, request.id, "officer", allows, now);
  const outsiders = await db.raidSignup.count({ where: { raidId: raid.id, status: { not: "CANCELLED" }, member: { coreMemberships: { none: { coreId: raid.coreId } } } } });
  if (raid.recruitingAt) await createAuditService(db).record({ guildId: input.guildId, actorId: input.by, action: "RAID_OFFICER", entityId: raid.id, metadata: { change: "recruit-stop", title: raid.title, outsiders } });
  return { stopped: !!raid.recruitingAt, outsiders, unshared: !!raid.allianceId };
}

export interface RecruitState {
  raid: { id: string; title: string; scheduledAt: Date; status: string; coreId: string; recruitingAt: Date | null };
  coreName: string;
  /** Where the raid is posted while private; null when the core has no channel of its own. */
  homeChannelId: string | null;
  publicChannelId: string | null;
  /** This guild joined the PUG board, and how many other guilds would see a request. */
  board: { joined: boolean; guilds: number };
  openRequestId: string | null;
}

/** What the Recruit screen needs to say who will see the raid. Null for a raid with no core. */
export async function recruitState(db: Db, guildId: string, raidId: string, allows: (id: string) => boolean = () => true): Promise<RecruitState | null> {
  const raid = await db.raid.findFirst({ where: { id: raidId, guildId }, select: { id: true, title: true, scheduledAt: true, status: true, coreId: true, recruitingAt: true,
    guild: { select: { gameEdition: true } }, core: { select: { name: true, signupChannelId: true, chatChannelId: true } } } });
  if (!raid?.coreId || !raid.core) return null;
  const [settings, joined, open] = await Promise.all([
    db.guildSettings.findUnique({ where: { guildId }, select: { raidSignupChannelId: true, coreChannelId: true, notifyChannelId: true, wowChatChannelId: true } }),
    db.pugBoardGuild.findUnique({ where: { guildId }, select: { guildId: true } }),
    db.pugRequest.findFirst({ where: { raidId, status: "OPEN" }, select: { id: true } })
  ]);
  const others = joined ? await pugTargets(db, { guildId, edition: raid.guild.gameEdition }, allows) : [];
  return {
    raid: { id: raid.id, title: raid.title, scheduledAt: raid.scheduledAt, status: raid.status, coreId: raid.coreId, recruitingAt: raid.recruitingAt }, coreName: raid.core.name,
    homeChannelId: corePrivateChannel(raid.core, settings), publicChannelId: settings?.raidSignupChannelId ?? null,
    board: { joined: !!joined, guilds: others.length }, openRequestId: open?.id ?? null
  };
}

/** One line for the officer who just made a core raid: where it went, and how to recruit. */
export async function privateRaidNote(db: Pick<Db, "raidCore" | "guildSettings">, guildId: string, coreId: string, lang: Lang | string): Promise<string> {
  const language = asLang(lang);
  const [core, settings] = await Promise.all([
    db.raidCore.findFirst({ where: { id: coreId, guildId }, select: { signupChannelId: true, chatChannelId: true } }),
    db.guildSettings.findUnique({ where: { guildId }, select: { raidSignupChannelId: true, coreChannelId: true, notifyChannelId: true, wowChatChannelId: true } })
  ]);
  const home = corePrivateChannel(core, settings);
  return home
    ? pick(language, `🔒 Private: posted in <#${home}> for the core only. To recruit outside the core, press **Officer** on that post, then **Recruit**.`,
      `🔒 Privé : publié dans <#${home}>, pour le core seulement. Pour recruter hors du core, appuie sur **Officier** sous ce message, puis **Recruter**.`)
    : pick(language, "🔒 Private: this core has no channel of its own, so nothing was posted. Create its channels with `/core edit`, or recruit for the raid from `/officer panel`.",
      "🔒 Privé : ce core n'a pas de salon à lui, donc rien n'est publié. Crée ses salons avec `/core edit`, ou recrute pour le raid depuis `/officer panel`.");
}
