import { ChannelType, MessageFlags, SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../database.js";
import { hasPermission } from "../permissions.js";
import { guildService, requireGuildContext } from "./context.js";
import { configureQuestionAutomation, configureRecap, recurringScheduleSchema } from "../services/recurring-delivery.js";
import { automationChannelAccess } from "../services/recurring-discord.js";
import { watchWindow } from "../services/group-watch.js";
import { weeklyQuestionDraftSchema } from "../services/weekly-question.js";
import { previewRaidSignupSweep, sweepSummary } from "../services/raid-signup-sweep.js";
import { MAX_KEEP_DAYS, MOMENT_KEEP_DAYS, honorsSweepSummary, previewAwardsCleanup, previewHonorsCleanup } from "../services/honors-cleanup.js";

export const automationCommand = new SlashCommandBuilder().setName("automation").setDescription("Optional reminders and recurring delivery")
  .setDescriptionLocalizations({ fr: "Rappels facultatifs et envois récurrents" })
  .addSubcommand(s => s.setName("recap").setDescription("My weekly recap by private DM; off by default")
    .addStringOption(o => o.setName("action").setDescription("On consents to one private DM per week").setRequired(true).addChoices(...["status", "on", "off"].map(value => ({ name: value, value }))))
    .addIntegerOption(o => o.setName("day").setDescription("0 Sunday through 6 Saturday; default Monday").setMinValue(0).setMaxValue(6))
    .addStringOption(o => o.setName("time").setDescription("HH:mm local time; default 09:00"))
    .addStringOption(o => o.setName("timezone").setDescription("IANA timezone; guild default"))
    .addStringOption(o => o.setName("quiet").setDescription("Quiet hours HH:mm-HH:mm; default 22:00-08:00")))
  .addSubcommand(s => s.setName("question").setDescription("Officers: automate the saved weekly question in its reviewed channel")
    .addStringOption(o => o.setName("action").setDescription("On enables the saved question/channel/schedule").setRequired(true).addChoices(...["status", "on", "off"].map(value => ({ name: value, value }))))
    .addStringOption(o => o.setName("quiet").setDescription("Quiet hours HH:mm-HH:mm; default 22:00-08:00")))
  .addSubcommand(s => s.setName("vacancies").setDescription("Officers: deliver matches only for members with active /dungeon watch opt-in")
    .addStringOption(o => o.setName("action").setDescription("Enable, pause or inspect").setRequired(true).addChoices(...["status", "on", "off"].map(value => ({ name: value, value }))))
    .addChannelOption(o => o.setName("channel").setDescription("Only opportunities posted in this existing channel").addChannelTypes(ChannelType.GuildText)))
  .addSubcommand(s => s.setName("raid-cleanup").setDescription("Officers: clear past raids' posts from the raid signup channel; off by default")
    .addStringOption(o => o.setName("action").setDescription("Preview lists what would go and removes nothing").setRequired(true).addChoices(...["status", "preview", "on", "off"].map(value => ({ name: value, value })))))
  .addSubcommand(s => s.setName("honors-cleanup").setDescription("Officers: clear old cards from the hall of fame channel; off by default")
    .addStringOption(o => o.setName("action").setDescription("Preview counts what would go and removes nothing").setRequired(true).addChoices(...["status", "preview", "on", "off"].map(value => ({ name: value, value }))))
    .addIntegerOption(o => o.setName("days").setDescription("Days achievements, badges and promotions stay (2 to start)").setMinValue(1).setMaxValue(MAX_KEEP_DAYS)));

export async function executeAutomation(i: ChatInputCommandInteraction) {
  if (!i.guild) { await i.reply({ content: "Server only / Serveur seulement.", flags: MessageFlags.Ephemeral }); return; }
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const ctx = await requireGuildContext(i);
  if (!ctx) return;
  const settings = await guildService.getSettings(ctx.guildId);
  const fr = settings?.language === "fr", t = (en: string, french: string) => fr ? french : en;
  const sub = i.options.getSubcommand(), action = i.options.getString("action", true);
  const actor = await i.guild.members.fetch({ user: i.user.id, force: true });
  if (sub !== "recap" && !hasPermission(actor, "officer")) throw new Error("Officer required / Officier requis.");
  let content: string;
  if (sub === "recap") {
    let plan = await prisma.recurringRecap.findUnique({ where: { memberId: ctx.memberId } });
    if (action !== "status") {
      const old = recurringScheduleSchema.safeParse(plan?.settings);
      const clock = i.options.getString("time");
      if (clock && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(clock)) throw new Error("Use HH:mm / Utilise HH:mm.");
      const quiet = watchWindow(i.options.getString("quiet") ?? (old.success ? `${formatMinute(old.data.quietStart)}-${formatMinute(old.data.quietEnd)}` : "22:00-08:00"));
      plan = await configureRecap(prisma, ctx.guildId, ctx.memberId, {
        timezone: i.options.getString("timezone") ?? (old.success ? old.data.timezone : settings?.timezone ?? "America/Toronto"),
        weekday: i.options.getInteger("day") ?? (old.success ? old.data.weekday : 1),
        minute: clock ? Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3)) : old.success ? old.data.minute : 540,
        quietStart: quiet.start, quietEnd: quiet.end,
      }, action === "on");
    }
    content = t("My private weekly recap", "Mon bilan hebdomadaire privé") + ` · ${plan?.enabled ? "ON" : "OFF"}`;
    if (plan) {
      const schedule = recurringScheduleSchema.parse(plan.settings);
      content += `\n${scheduleText(schedule, fr)}\n${t("Last delivery", "Dernier envoi")}: ${plan.status}${plan.lastAttemptAt ? ` · <t:${Math.floor(plan.lastAttemptAt.getTime() / 1000)}:f>` : ""}`;
    }
    content += "\n" + t("One private DM per week, only to you. Pause: /automation recap action:off. Uncertain deliveries are held, never blindly resent.", "Un MP par semaine, seulement pour toi. Pause : /automation recap action:off. Un envoi incertain n'est jamais renvoyé automatiquement.");
  } else if (sub === "raid-cleanup") {
    content = await raidCleanup(i, ctx.guildId, action, fr);
  } else if (sub === "honors-cleanup") {
    content = await honorsCleanup(i, ctx.guildId, action, fr);
  } else if (sub === "question") {
    let plan = await prisma.weeklyQuestionPlan.findUnique({ where: { guildId: ctx.guildId } });
    if (!plan) throw new Error("Save /organize poll weekly-preview first / Enregistre d'abord /organize poll weekly-preview.");
    if (action === "off") {
      await configureQuestionAutomation(prisma, ctx.guildId, i.user.id, false, { start: 1320, end: 480 });
      await i.editReply({ content: t("Weekly question automation paused.", "Publication automatique de la question suspendue.") });
      return;
    }
    const question = weeklyQuestionDraftSchema.parse(plan.settings);
    if (!await automationChannelAccess(i.guild, i.user.id, question.channelId)) throw new Error("Channel permission unavailable / Accès au salon indisponible.");
    if (action !== "status") plan = await configureQuestionAutomation(prisma, ctx.guildId, i.user.id, action === "on", watchWindow(i.options.getString("quiet") ?? "22:00-08:00"));
    const delivery = await prisma.weeklyQuestionOccurrence.findFirst({ where: { guildId: ctx.guildId }, orderBy: { createdAt: "desc" } });
    const schedule = recurringScheduleSchema.safeParse(plan.automation);
    content = t("Weekly question", "Question hebdomadaire") + ` · ${schedule.success && !plan.paused ? "ON" : "OFF"}\n<#${question.channelId}> · ${question.question}\n`
      + (schedule.success ? scheduleText(schedule.data, fr) + "\n" : "")
      + `${t("Last delivery", "Dernier envoi")}: ${delivery?.status ?? "—"}\n`
      + t("One per week. No mentions or points. Editing the saved question disables automation until you enable it again. Pause: /automation question action:off.", "Une par semaine. Sans mentions ni points. Modifier la question désactive l'automatisation. Pause : /automation question action:off.");
  } else {
    if (action === "on") {
      const channelId = i.options.getChannel("channel")?.id;
      if (!channelId) throw new Error("Choose the destination channel / Choisis le salon.");
      if (!await automationChannelAccess(i.guild, i.user.id, channelId)) throw new Error("Channel permission unavailable / Accès au salon indisponible.");
      await prisma.guildSettings.update({ where: { guildId: ctx.guildId }, data: { targetedAlertsEnabled: true, targetedAlertsChannelId: channelId, targetedAlertsAutomationApprovedBy: i.user.id } });
    } else if (action === "off") {
      await prisma.guildSettings.update({ where: { guildId: ctx.guildId }, data: { targetedAlertsEnabled: false, targetedAlertsAutomationApprovedBy: null } });
    }
    const current = await prisma.guildSettings.findUniqueOrThrow({ where: { guildId: ctx.guildId } });
    const latest = await prisma.targetedAlertAttempt.findFirst({ where: { guildId: ctx.guildId }, orderBy: { attemptedAt: "desc" } });
    content = t("Group and vacancy matches", "Groupes et places disponibles") + ` · ${current.targetedAlertsEnabled && current.targetedAlertsAutomationApprovedBy ? "ON" : "OFF"}`
      + (current.targetedAlertsChannelId ? `\n<#${current.targetedAlertsChannelId}>` : "") + `\n${t("Last delivery", "Dernier envoi")}: ${latest?.status ?? "—"}\n`
      + t("Checked every 5 minutes. Only active /dungeon watch subscribers; their quiet hours and expiry apply. Maximum 2 notices/day, 6h apart. No DM fallback. Pause: /automation vacancies action:off.", "Vérification toutes les 5 minutes. Seulement les abonnés /dungeon watch actifs; silence et expiration respectés. Maximum 2 avis/jour, espacés de 6 h. Aucun MP. Pause : /automation vacancies action:off.");
  }
  await i.editReply({ content: content.slice(0, 1950), allowedMentions: { parse: [] } });
}

const formatMinute = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
function scheduleText(s: { weekday: number; minute: number; timezone: string; quietStart: number; quietEnd: number }, fr: boolean) {
  const days = fr ? ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"] : ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return `${days[s.weekday]} ${formatMinute(s.minute)} · ${s.timezone} · ${fr ? "Silence" : "Quiet"} ${formatMinute(s.quietStart)}–${formatMinute(s.quietEnd)}`;
}

// The raid signup channel cleanup (services/raid-signup-sweep.ts): officers preview it, then switch it on. Every 6 hours once on.
async function raidCleanup(i: ChatInputCommandInteraction, guildId: string, action: string, fr: boolean): Promise<string> {
  const t = (en: string, french: string) => fr ? french : en;
  if (action === "on" || action === "off") await prisma.guildSettings.update({ where: { guildId }, data: { raidSignupCleanupEnabled: action === "on" } });
  const current = await prisma.guildSettings.findUniqueOrThrow({ where: { guildId }, select: { raidSignupCleanupEnabled: true, raidSignupChannelId: true } });
  const channelId = current.raidSignupChannelId;
  const head = t("Raid signup channel cleanup", "Nettoyage du salon des inscriptions de raid") + ` · ${current.raidSignupCleanupEnabled ? "ON" : "OFF"}`
    + (channelId ? `\n<#${channelId}>` : `\n${t("No raid signup channel is set (/config channel).", "Aucun salon d'inscriptions de raid (/config channel).")}`);
  const rules = t("Once a raid's date has passed, its signup post and members' posts written before it are removed; with no raid planned, members' posts older than 7 days. Pins, threads and anything about a coming raid stay. Every 6 hours, listed in the officer log. Preview: /automation raid-cleanup action:preview. Stop: action:off.",
    "Après la date d'un raid, son inscription et les messages des membres écrits avant sont retirés; sans raid prévu, les messages de membres de plus de 7 jours. Épinglés, fils et tout ce qui touche un raid à venir restent. Toutes les 6 h, noté dans le journal des officiers. Aperçu : /automation raid-cleanup action:preview. Arrêt : action:off.");
  if (action !== "preview" || !channelId || !i.guild) return `${head}\n${rules}`;
  const channel = await i.guild.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased()) return `${head}\n${t("The raid signup channel can't be read.", "Le salon des inscriptions de raid est illisible.")}`;
  const posts = await previewRaidSignupSweep(channel as never, prisma, guildId, channelId, i.client.user.id);
  return `${head}\n${posts.length ? sweepSummary(posts, channelId, fr ? "fr" : "en", true) : t("Nothing to remove right now.", "Rien à retirer pour le moment.")}\n${t("Nothing was removed.", "Rien n'a été retiré.")}`;
}

// The hall of fame channel cleanup (services/honors-cleanup.ts): officers preview it, then switch it on. Every 6 hours once on.
async function honorsCleanup(i: ChatInputCommandInteraction, guildId: string, action: string, fr: boolean): Promise<string> {
  const t = (en: string, french: string) => fr ? french : en;
  const current = await prisma.communityHonors.findUnique({ where: { guildId }, select: { channelId: true, awardsChannelId: true, cleanupEnabled: true, cleanupKeepDays: true } });
  if (!current?.channelId) return t("The hall of fame isn't set up yet: press \"Set up community\" in `/setup start`.", "Le palmarès n'est pas encore en place : appuie sur « Configurer la communauté » dans `/setup start`.");
  // Previewing with other days only tries them; on saves them.
  const days = i.options.getInteger("days") ?? current.cleanupKeepDays;
  if (action === "on" || action === "off") await prisma.communityHonors.update({ where: { guildId }, data: { cleanupEnabled: action === "on", ...(action === "on" ? { cleanupKeepDays: days } : {}) } });
  const enabled = action === "on" || (action !== "off" && current.cleanupEnabled);
  const shown = action === "status" ? current.cleanupKeepDays : days;
  const head = `${t("Hall of fame cleanup", "Nettoyage du palmarès")} · ${enabled ? "ON" : "OFF"}\n<#${current.channelId}>`;
  const rules = t(`Achievement, badge and promotion cards leave after ${shown} day(s); raid boss kills, Hardcore deaths and the server anniversary after ${MOMENT_KEEP_DAYS}. The weekly MVP stays until the next one is posted. Pins, the monthly podium and everything else stay. Every 6 hours. Preview: /automation honors-cleanup action:preview. Stop: action:off.`,
    `Les cartes de succès, d'insignes et de promotions partent après ${shown} jour(s); les boss de raid vaincus, les morts Hardcore et l'anniversaire du serveur après ${MOMENT_KEEP_DAYS}. Le MVP de la semaine reste jusqu'au suivant. Épinglés, podium du mois et tout le reste sont gardés. Toutes les 6 h. Aperçu : /automation honors-cleanup action:preview. Arrêt : action:off.`);
  if (action !== "preview" || !i.guild) return `${head}\n${rules}`;
  const channel = await i.guild.channels.fetch(current.channelId).catch(() => null);
  if (!channel?.isTextBased()) return `${head}\n${t("The hall of fame channel can't be read.", "Le salon du palmarès est illisible.")}`;
  const lang = fr ? "fr" : "en", awardsId = current.awardsChannelId && current.awardsChannelId !== current.channelId ? current.awardsChannelId : null;
  // The weekly MVP and monthly top 3 channel, when they have their own: only replaced weekly MVPs leave it.
  const awardsChannel = awardsId ? await i.guild.channels.fetch(awardsId).catch(() => null) : null;
  const awards = awardsChannel?.isTextBased() ? await previewAwardsCleanup(awardsChannel as never, prisma, guildId, i.client.user.id) : null;
  const sweep = await previewHonorsCleanup(channel as never, prisma, guildId, i.client.user.id, days, new Date(), awards?.latestWeek ?? null);
  return `${head}\n${honorsSweepSummary(sweep, current.channelId, lang)}${awards ? `\n<#${awardsId}> : ${honorsSweepSummary(awards, awardsId!, lang)}` : ""}\n${t("Nothing was removed.", "Rien n'a été retiré.")}`;
}
