import type { Client } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { asLang, type Lang } from "../i18n.js";
import { companionDownloadLine } from "./companion-download.js";
import { CLEANUP_DELAY_MS, nameKeyOf } from "./invite-queue.js";
import { requestInviteRow } from "./invite-request.js";
import { panelArtEmbed } from "./panel-art.js";

// 8.5 light recruiting kit, on top of the invite queue: a stage and an officer note on each recruit record, interview
// questions per server, and a recruiting post template with one shared cooldown. Written from scratch; nothing automatic
// beyond one reminder when the cooldown is over.

export const STAGES = ["PENDING", "INVITED", "JOINED", "PROMOTED", "DECLINED"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABEL: Record<Stage, string> = { PENDING: "asked", INVITED: "invited", JOINED: "joined", PROMOTED: "promoted", DECLINED: "declined" };
export const MAX_QUESTIONS = 5;
export const MAX_ANSWERS_LENGTH = 1000;

/** Questions typed as "one | two | three" (or one per line): trimmed, at most five of 150 characters. */
export function parseQuestions(text: string | null | undefined): string[] {
  return (text ?? "").split(/[|\n]/).map((line) => line.trim().replace(/\s+/g, " ")).filter(Boolean).slice(0, MAX_QUESTIONS).map((q) => q.slice(0, 150));
}

export function storedQuestions(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((q): q is string => typeof q === "string" && q.trim() !== "").slice(0, MAX_QUESTIONS) : [];
}

/** Everything after the name line of a post: the applicant's answers. */
export function parseInviteAnswers(content: string | null | undefined): string | null {
  const lines = (content ?? "").split(/\r?\n/);
  const first = lines.findIndex((line) => line.trim());
  const rest = lines.slice(first + 1).map((line) => line.trim()).filter(Boolean).join("\n");
  return rest ? rest.slice(0, MAX_ANSWERS_LENGTH) : null;
}

export function questionsBlock(lang: Lang, questions: readonly string[]): string {
  if (!questions.length) return "";
  const intro = lang === "fr" ? "Sous ton nom, réponds à ces questions (une réponse par ligne) :" : "Under your name, answer these questions (one answer per line):";
  return `${intro}\n${questions.map((q, i) => `${i + 1}. ${q}`).join("\n")}`;
}

// Owner, 15 December 2026: the guide says plainly that typing the full name here also links the character.
export function guideText(lang: Lang, questions: readonly string[]): string {
  const how = lang === "fr"
    ? "**Envie de rejoindre la guilde ou de lier ton personnage ?** Écris simplement le **nom complet de ton personnage** (prénom et nom) dans ce salon, par exemple `Lebowski Holyroller`.\nC'est tout : un officier t'invite en jeu au besoin, et le personnage est lié à ton compte Discord. Tu peux aussi envoyer le nom au bot en message privé, ou appuyer sur le bouton."
    : "**Want to join the guild or link your character?** Just type your **full character name** (first and last) in this channel, for example `Lebowski Holyroller`.\nThat's all: an officer invites you in game if needed, and the character is linked to your Discord account. You can also send the name to the bot in a private message, or press the button.";
  // The companion's direct download link too (owner, 15 December 2026).
  return [how, companionDownloadLine(lang), questionsBlock(lang, questions)].filter(Boolean).join("\n\n");
}

/** Keeps the pinned guide message in the invite channel current; returns its ID (null when it could not be posted). */
type GuideMessage = { id: string; editable?: boolean; content?: string; components?: unknown[]; embeds?: { image?: { url: string } | null }[]; author?: { id: string } | null; pin?: () => Promise<unknown>; edit: (options: object) => Promise<unknown> };

export async function ensureInviteGuide(client: Pick<Client, "channels">, database: Pick<PrismaClient, "guildSettings">, guildId: string,
  log: (line: string) => void = (line) => console.log(line)): Promise<string | null> {
  const settings = await database.guildSettings.findUnique({ where: { guildId }, select: { inviteChannelId: true, inviteGuideMessageId: true, inviteQuestions: true, language: true } });
  if (!settings?.inviteChannelId?.trim()) return null;
  const channel = await client.channels.fetch(settings.inviteChannelId).catch(() => null);
  if (!channel?.isTextBased() || !("messages" in channel) || !("send" in channel)) return null;
  const lang = asLang(settings.language);
  const content = guideText(lang, storedQuestions(settings.inviteQuestions));
  const discordGuildId = "guildId" in channel && typeof channel.guildId === "string" ? channel.guildId : "";
  const components = discordGuildId ? [requestInviteRow(lang, discordGuildId)] : [];
  const refresh = async (message: GuideMessage): Promise<string> => {
    // A guide posted before the painted banner gets it on its next refresh (Québec Gold, 11 December 2026).
    const banner = panelArtEmbed("invite");
    const hasBanner = message.embeds?.some((embed) => embed.image?.url === banner.data.image?.url) ?? false;
    if (message.editable && (message.content !== content || !hasBanner || (components.length > 0 && !message.components?.length))) await message.edit({ content, embeds: [banner], components, allowedMentions: { parse: [] } });
    return message.id;
  };
  const existing = settings.inviteGuideMessageId ? await channel.messages.fetch(settings.inviteGuideMessageId).catch(() => null) : null;
  if (existing?.editable) return refresh(existing as unknown as GuideMessage);
  // Only in the configured channel, and only with the rights to post and pin there.
  const me = (channel as { client?: { user?: { id?: string } | null } }).client?.user ?? null;
  const permissions = me && "permissionsFor" in channel ? (channel as unknown as { permissionsFor: (user: unknown) => { has: (permission: string) => boolean } | null }).permissionsFor(me) : null;
  if (permissions && !(permissions.has("ViewChannel") && permissions.has("SendMessages") && permissions.has("ManageMessages"))) return null;
  // Never a second copy: a bot message in the channel that already carries the request button is the guide (stored again).
  const recent = me?.id ? await channel.messages.fetch({ limit: 100 }).catch(() => null) : null;
  const listed = recent && typeof (recent as { values?: unknown }).values === "function" ? [...(recent as unknown as { values: () => Iterable<GuideMessage> }).values()] : [];
  const copy = listed.find((message) => message.author?.id === me?.id && /"invite:ask:/.test(JSON.stringify(message.components ?? [])));
  if (copy) {
    await copy.pin?.().catch(() => undefined);
    await database.guildSettings.update({ where: { guildId }, data: { inviteGuideMessageId: copy.id } });
    log(`Invite guide: adopted the existing bot guide ${copy.id} in channel ${settings.inviteChannelId}.`);
    return refresh(copy);
  }
  const posted = await channel.send({ content, embeds: [panelArtEmbed("invite")], components, allowedMentions: { parse: [] } }).catch(() => null);
  if (!posted) return null;
  await posted.pin().catch(() => undefined);
  await database.guildSettings.update({ where: { guildId }, data: { inviteGuideMessageId: posted.id } });
  log(`Invite guide: posted and pinned the guide ${posted.id} in channel ${settings.inviteChannelId}.`);
  return posted.id;
}

/** Start-up: every pinned invite guide the bot already posted gets the current text (an edit, never a new post). Returns how many were checked. */
export async function refreshInviteGuides(client: Pick<Client, "channels">, database: Pick<PrismaClient, "guildSettings">,
  allows: (discordGuildId: string) => boolean = () => true): Promise<number> {
  const servers = await database.guildSettings.findMany({ where: { inviteQueueEnabled: true, inviteChannelId: { not: null }, inviteGuideMessageId: { not: null } }, select: { guildId: true, guild: { select: { discordId: true } } } });
  let checked = 0;
  for (const server of servers) {
    if (!allows(server.guild.discordId)) continue;
    if (await ensureInviteGuide(client, database, server.guildId).catch(() => null)) checked++;
  }
  return checked;
}

/** Sets stage and/or note on every post of a name. Returns how many records changed. */
export async function updateRecruit(database: Pick<PrismaClient, "inviteRequest">, guildId: string, name: string, change: { stage?: Stage; note?: string | null }): Promise<number> {
  const data: { status?: Stage; note?: string | null; invitedAt?: Date; cleanupAt?: Date | null; cleanedAt?: null; cleanTries?: number; cleanQueuedAt?: null; legacyHandled?: boolean } = {};
  if (change.stage) { data.status = change.stage; if (change.stage !== "PENDING") { data.invitedAt = new Date(); data.cleanupAt = new Date(Date.now() + CLEANUP_DELAY_MS); } else Object.assign(data, { cleanupAt: null, cleanedAt: null, cleanTries: 0, cleanQueuedAt: null, legacyHandled: false }); }
  if (change.note !== undefined) data.note = change.note ? change.note.slice(0, 500) : null;
  if (!Object.keys(data).length) return 0;
  const result = await database.inviteRequest.updateMany({ where: { guildId, nameKey: nameKeyOf(name) }, data });
  return result.count;
}

// ---- Recruiting post template and shared cooldown ----

export const DEFAULT_TEMPLATE = "Guild recruiting! We are looking for new members. Write your full character name in the guild-invites channel and an officer will invite you.";
export const MIN_COOLDOWN_HOURS = 1;
export const MAX_COOLDOWN_HOURS = 720;

export interface CooldownState { cooling: boolean; until: Date | null; by: string | null }
export function cooldownState(settings: { recruitLastPostAt: Date | null; recruitLastPostBy: string | null; recruitCooldownHours: number }, now = new Date()): CooldownState {
  if (!settings.recruitLastPostAt) return { cooling: false, until: null, by: null };
  const until = new Date(settings.recruitLastPostAt.getTime() + settings.recruitCooldownHours * 3_600_000);
  return { cooling: until > now, until, by: settings.recruitLastPostBy };
}

/** An officer says the post went out. Refused while the shared cooldown runs. */
export async function markRecruitPosted(database: Pick<PrismaClient, "guildSettings">, guildId: string, officerDiscordId: string, now = new Date()): Promise<{ ok: boolean; state: CooldownState }> {
  const settings = await database.guildSettings.findUnique({ where: { guildId }, select: { recruitLastPostAt: true, recruitLastPostBy: true, recruitCooldownHours: true } });
  const state = settings ? cooldownState(settings, now) : { cooling: false, until: null, by: null };
  if (state.cooling) return { ok: false, state };
  await database.guildSettings.upsert({ where: { guildId }, create: { guildId, recruitLastPostAt: now, recruitLastPostBy: officerDiscordId }, update: { recruitLastPostAt: now, recruitLastPostBy: officerDiscordId, recruitRemindedAt: null } });
  return { ok: true, state: cooldownState({ recruitLastPostAt: now, recruitLastPostBy: officerDiscordId, recruitCooldownHours: settings?.recruitCooldownHours ?? 72 }, now) };
}

/** Once the cooldown is over, one reminder in the officer log. Automatic, so preview-gated. Returns how many guilds were reminded. */
export async function sendRecruitReminders(client: Pick<Client, "channels">, database: Pick<PrismaClient, "guildSettings">, now = new Date()): Promise<number> {
  const rows = await database.guildSettings.findMany({
    where: { recruitLastPostAt: { not: null }, recruitRemindedAt: null, logChannelId: { not: null } },
    select: { guildId: true, logChannelId: true, recruitLastPostAt: true, recruitLastPostBy: true, recruitCooldownHours: true, language: true, guild: { select: { discordId: true } } }
  });
  let sent = 0;
  for (const row of rows) {
    if (cooldownState(row, now).cooling) continue;
    const channel = await client.channels.fetch(row.logChannelId!).catch(() => null);
    if (!channel?.isTextBased() || !("send" in channel)) continue;
    const text = asLang(row.language) === "fr"
      ? "📣 Le délai de recrutement est écoulé : vous pouvez publier de nouveau le message de recrutement (`/mod invites post`)."
      : "📣 The recruiting cooldown is over: you can post the recruiting message again (`/mod invites post`).";
    await channel.send({ content: text, allowedMentions: { parse: [] } }).catch(() => undefined);
    await database.guildSettings.update({ where: { guildId: row.guildId }, data: { recruitRemindedAt: now } });
    sent++;
  }
  return sent;
}
