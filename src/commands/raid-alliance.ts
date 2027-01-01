import { ActionRowBuilder, MessageFlags, SlashCommandBuilder, StringSelectMenuBuilder, type ButtonInteraction, type ChatInputCommandInteraction, type GuildMember, type StringSelectMenuInteraction } from "discord.js";
import { prisma } from "../database.js";
import { asLang, type Lang } from "../i18n.js";
import { keepPrivateReply } from "../services/private-reply-cleanup.js";
import { hasPermission } from "../permissions.js";
import { createAuditService } from "../services/audit.js";
import { withGuildScope } from "../services/guild-scope.js";
import { createRaidService } from "../services/raid.js";
import { ALLIANCE_PREFIX, AllianceError, allianceLedger, allianceOfGuild, allianceRoster, createAlliance, createInvite, joinAlliance, leaveAlliance,
  MAX_ALLIANCE_GUILDS, partnerSignup, PRIVATE_RAID_SHARE, recordAllianceLoot, recordPartnerAttendance, removeAllianceLoot, shareRaid, type PartnerAnswer } from "../services/raid-alliance.js";
import { ALLIANCE_SIGNUP_PREFIX, deleteMirror, syncAllianceMirrors, tellAlliancePromoted } from "../services/raid-alliance-posts.js";
import { guildService, requireGuildContext } from "./context.js";
import { syncSignupEmbed } from "./raid.js";

// /raid alliance (10.1): two or three small guilds share 20 and 40-man raids. Officers of each guild opt in (create,
// invite, join, leave); the host guild's Raid Leaders share a raid, take attendance and keep the shared loot ledger.
// Mounted under /raid (commands/index.ts) because the top-level command list is full, so every subcommand checks the role.

export const raidAllianceCommand = new SlashCommandBuilder()
  .setName("raidalliance")
  .setDescription("Raid with 1 or 2 other guilds.")
  .setDescriptionLocalizations({ fr: "Partager des raids avec 1 ou 2 autres guildes." })
  .addSubcommand((sub) => sub.setName("create").setDescription("Officers: start an alliance (host).")
    .addStringOption((o) => o.setName("name").setDescription("Name").setMaxLength(60).setRequired(true)))
  .addSubcommand((sub) => sub.setName("invite").setDescription("Officers: code for a guild to join."))
  .addSubcommand((sub) => sub.setName("join").setDescription("Officers: join with a code.")
    .addStringOption((o) => o.setName("code").setDescription("Code").setMaxLength(20).setRequired(true)))
  .addSubcommand((sub) => sub.setName("leave").setDescription("Officers: leave (host: end it)."))
  .addSubcommand((sub) => sub.setName("info").setDescription("Guilds and shared raids."))
  .addSubcommand((sub) => sub.setName("share").setDescription("Leaders: share a raid.")
    .addStringOption((o) => o.setName("raid").setDescription("Raid").setAutocomplete(true).setRequired(true))
    .addBooleanOption((o) => o.setName("off").setDescription("Stop sharing")))
  .addSubcommand((sub) => sub.setName("attendance").setDescription("Leaders: who came.")
    .addStringOption((o) => o.setName("raid").setDescription("Raid").setAutocomplete(true).setRequired(true)))
  .addSubcommand((sub) => sub.setName("loot").setDescription("Leaders: log loot.")
    .addStringOption((o) => o.setName("raid").setDescription("Raid").setAutocomplete(true).setRequired(true))
    .addStringOption((o) => o.setName("player").setDescription("Who").setAutocomplete(true).setRequired(true))
    .addStringOption((o) => o.setName("item").setDescription("Item").setMaxLength(120).setRequired(true))
    .addStringOption((o) => o.setName("boss").setDescription("Boss").setMaxLength(80)))
  .addSubcommand((sub) => sub.setName("ledger").setDescription("Shared loot ledger."))
  .addSubcommand((sub) => sub.setName("unloot").setDescription("Leaders: remove loot.")
    .addStringOption((o) => o.setName("entry").setDescription("Entry").setAutocomplete(true).setRequired(true)));

const OFFICER_SUBS = new Set(["create", "invite", "join", "leave"]);
const LEADER_SUBS = new Set(["share", "attendance", "loot", "unloot"]);
export const ALLIANCE_ATTENDANCE_PREFIX = `${ALLIANCE_PREFIX}a:`;
const when = (date: Date) => `<t:${Math.floor(date.getTime() / 1000)}:f>`;

// Our own messages pass through in the member's language; anything else stays generic.
function answer(error: unknown, lang: Lang): never {
  if (error instanceof AllianceError) throw new Error(lang === "fr" ? FR[error.message] ?? error.message : error.message);
  throw error;
}
const FR: Record<string, string> = {
  "Give the alliance a name.": "Donne un nom à l'alliance.",
  "This guild is already in a raid alliance. Leave it first.": "Cette guilde est déjà dans une alliance de raid. Quitte-la d'abord.",
  "This guild is not in a raid alliance yet.": "Cette guilde n'est pas encore dans une alliance de raid.",
  "This guild is not in a raid alliance.": "Cette guilde n'est pas dans une alliance de raid.",
  "Only the guild that started the alliance can invite.": "Seule la guilde qui a créé l'alliance peut inviter.",
  "Only the guild that started the alliance can share raids.": "Seule la guilde qui a créé l'alliance peut partager des raids.",
  "That invite code is wrong or has expired. Ask the host guild's officers for a new one.": "Ce code d'invitation est faux ou expiré. Demande-en un nouveau aux officiers de la guilde hôte.",
  "A test server and a real guild cannot share raids.": "Un serveur de test et une vraie guilde ne peuvent pas partager de raids.",
  "Raid not found in this guild.": "Raid introuvable dans cette guilde.",
  [PRIVATE_RAID_SHARE]: "Ce raid est privé à son core. Appuie sur Officier sous son message, puis sur Recruter, avant de le partager.",
  "Only a planned raid can be shared.": "Seul un raid prévu peut être partagé.",
  "No other guild has joined the alliance yet. Send them an invite code first.": "Aucune autre guilde n'a encore rejoint l'alliance. Envoie-leur d'abord un code d'invitation.",
  "This raid is no longer shared with your guild.": "Ce raid n'est plus partagé avec ta guilde.",
  "Your guild hosts this raid: sign up on its own post.": "Ta guilde organise ce raid : inscris-toi sur sa propre annonce.",
  "Sign-ups for this raid are closed.": "Les inscriptions pour ce raid sont fermées.",
  "That player did not sign up for this raid.": "Ce joueur ne s'est pas inscrit à ce raid.",
  "That raid is not shared with an alliance.": "Ce raid n'est pas partagé avec une alliance.",
  "Name the item.": "Nomme l'objet.",
  "Name the player.": "Nomme le joueur.",
  "That loot entry is gone.": "Cette entrée de butin n'existe plus.",
  "Only the guild that hosted that raid can remove its loot.": "Seule la guilde qui a organisé ce raid peut retirer son butin."
};

// The host's post (and so every copy) after a change, run in the host guild's scope.
async function refreshHostPost(client: ChatInputCommandInteraction["client"], raidId: string): Promise<void> {
  const raid = await prisma.raid.findUnique({ where: { id: raidId }, select: { guildId: true, guild: { select: { discordId: true } } } });
  const discordGuild = raid ? client.guilds.cache.get(raid.guild.discordId) : undefined;
  if (!raid) return;
  if (!discordGuild) { await syncAllianceMirrors(client, raidId); return; }
  await withGuildScope(prisma, raid.guildId, () => syncSignupEmbed(discordGuild, raid.guildId, raidId));
}

export async function executeRaidAlliance(interaction: ChatInputCommandInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context) return;
  const { guildId, memberId } = context;
  const sub = interaction.options.getSubcommand();
  const lang = asLang((await guildService.getSettings(guildId))?.language);
  const say = (en: string, fr: string) => lang === "fr" ? fr : en;
  const member = interaction.member as GuildMember | null;
  if (OFFICER_SUBS.has(sub) && (!member || !hasPermission(member, "officer"))) throw new Error(say("Only Officers and Guild Masters manage the alliance.", "Seuls les officiers et le maître de guilde gèrent l'alliance."));
  if (LEADER_SUBS.has(sub) && (!member || !hasPermission(member, "raidLeader"))) throw new Error(say("Only Raid Leaders, Officers and Guild Masters do this.", "Seuls les chefs de raid, les officiers et le maître de guilde font ça."));
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const audit = (change: string, entityId: string, metadata: Record<string, string | boolean> = {}) =>
    createAuditService(prisma).record({ guildId, actorId: interaction.user.id, action: "CONFIG_UPDATED", entityId, metadata: { change, ...metadata } });
  try {
    if (sub === "create") {
      const alliance = await createAlliance(prisma, guildId, memberId, interaction.options.getString("name", true));
      await audit("raid-alliance-create", alliance.id);
      await interaction.editReply(say(`**${alliance.name}** is started, with this guild as host. Next: \`/raid alliance invite\` gives a code for another guild's officers (${MAX_ALLIANCE_GUILDS} guilds at most).`,
        `**${alliance.name}** est créée, avec cette guilde comme hôte. Ensuite : \`/raid alliance invite\` donne un code pour les officiers d'une autre guilde (${MAX_ALLIANCE_GUILDS} guildes au plus).`));
      return;
    }
    if (sub === "invite") {
      const invite = await createInvite(prisma, guildId);
      keepPrivateReply(interaction); // the code is shown once
      await audit("raid-alliance-invite", invite.alliance.id);
      await interaction.editReply(say(`Invite code for **${invite.alliance.name}**: \`${invite.code}\`\nAn officer of the other guild types \`/raid alliance join\` with it in their own server. It works once, until ${when(invite.expiresAt)}.`,
        `Code d'invitation pour **${invite.alliance.name}** : \`${invite.code}\`\nUn officier de l'autre guilde tape \`/raid alliance join\` avec ce code dans son serveur. Il marche une fois, jusqu'au ${when(invite.expiresAt)}.`));
      return;
    }
    if (sub === "join") {
      const alliance = await joinAlliance(prisma, guildId, memberId, interaction.options.getString("code", true));
      await audit("raid-alliance-join", alliance.id);
      await interaction.editReply(say(`This guild joined **${alliance.name}**. Raids the host shares are posted in your raid sign-up channel, where your members sign up with their own buttons.`,
        `Cette guilde a rejoint **${alliance.name}**. Les raids que l'hôte partage sont publiés dans ton salon d'inscription aux raids, où tes membres s'inscrivent avec leurs propres boutons.`));
      return;
    }
    if (sub === "leave") {
      const left = await leaveAlliance(prisma, guildId);
      for (const post of left.posts) await deleteMirror(interaction.client, post).catch(() => undefined);
      await audit("raid-alliance-leave", left.alliance.id, { disbanded: left.disbanded });
      await interaction.editReply(left.disbanded
        ? say(`**${left.alliance.name}** is ended. Your raids are your own again and the other guilds' sign-ups on planned raids are removed.`, `**${left.alliance.name}** est dissoute. Tes raids redeviennent les tiens et les inscriptions des autres guildes aux raids prévus sont retirées.`)
        : say(`This guild left **${left.alliance.name}**. Your members' sign-ups on its planned raids are removed.`, `Cette guilde a quitté **${left.alliance.name}**. Les inscriptions de tes membres à ses raids prévus sont retirées.`));
      return;
    }
    if (sub === "info") {
      const alliance = await allianceOfGuild(prisma, guildId);
      if (!alliance) { await interaction.editReply(say("This guild is not in a raid alliance. Officers start one with `/raid alliance create`.", "Cette guilde n'est pas dans une alliance de raid. Les officiers en créent une avec `/raid alliance create`.")); return; }
      const raids = await prisma.raid.findMany({ where: { allianceId: alliance.id, status: { in: ["PLANNED", "ACTIVE"] } }, orderBy: { scheduledAt: "asc" }, take: 10, select: { title: true, scheduledAt: true, guildId: true } });
      const name = (id: string) => alliance.guilds.find(row => row.guildId === id)?.guild.name ?? "?";
      const lines = [`**${alliance.name}**`,
        ...alliance.guilds.map(row => `- ${row.guild.name}${row.guildId === alliance.hostGuildId ? say(" (host)", " (hôte)") : ""}`),
        "", raids.length ? say("Shared raids:", "Raids partagés :") : say("No shared raid planned.", "Aucun raid partagé prévu."),
        ...raids.map(raid => `- ${raid.title}, ${when(raid.scheduledAt)} (${name(raid.guildId)})`)];
      await interaction.editReply(lines.join("\n").slice(0, 2000));
      return;
    }
    if (sub === "share") {
      const off = interaction.options.getBoolean("off") ?? false;
      const shared = await shareRaid(prisma, interaction.options.getString("raid", true), guildId, !off);
      for (const post of shared.posts) await deleteMirror(interaction.client, post).catch(() => undefined);
      await audit(off ? "raid-alliance-unshare" : "raid-alliance-share", shared.raid.id);
      await refreshHostPost(interaction.client, shared.raid.id);
      const missing = off ? [] : (await prisma.guildSettings.findMany({ where: { guildId: { in: shared.alliance!.guilds.map(row => row.guildId).filter(id => id !== guildId) }, raidSignupChannelId: null }, select: { guildId: true } }))
        .map(row => shared.alliance!.guilds.find(g => g.guildId === row.guildId)?.guild.name).filter(Boolean);
      await interaction.editReply(off
        ? say(`**${shared.raid.title}** is no longer shared; the other guilds' posts and sign-ups are removed.`, `**${shared.raid.title}** n'est plus partagé; les annonces et inscriptions des autres guildes sont retirées.`)
        : say(`**${shared.raid.title}** is shared with the alliance. Its sign-up post now shows every guild's sign-ups against the same role caps.`, `**${shared.raid.title}** est partagé avec l'alliance. Son annonce montre maintenant les inscriptions de toutes les guildes, avec les mêmes limites par rôle.`)
          + (missing.length ? say(`\n${missing.join(", ")} has no raid sign-up channel set, so nothing was posted there yet.`, `\n${missing.join(", ")} n'a pas de salon d'inscription aux raids, donc rien n'y est encore publié.`) : ""));
      return;
    }
    if (sub === "attendance") {
      const raid = await prisma.raid.findFirst({ where: { id: interaction.options.getString("raid", true), guildId } });
      if (!raid) throw new AllianceError("Raid not found in this guild.");
      if (!raid.allianceId) throw new AllianceError("That raid is not shared with an alliance.");
      if (raid.status !== "ACTIVE" && raid.status !== "COMPLETED") throw new Error(say("Attendance is taken once the raid has started.", "La présence se prend une fois le raid commencé."));
      await interaction.editReply(await attendancePicker(raid.id, raid.title, lang));
      return;
    }
    if (sub === "loot") {
      const entry = await recordAllianceLoot(prisma, { raidId: interaction.options.getString("raid", true), guildId, player: interaction.options.getString("player", true),
        itemName: interaction.options.getString("item", true), bossName: interaction.options.getString("boss"), recordedBy: interaction.user.id });
      await audit("raid-alliance-loot", entry.id, { item: entry.itemName });
      await interaction.editReply(say(`Added to the alliance ledger: **${entry.itemName}** to ${entry.playerName}.`, `Ajouté au registre de l'alliance : **${entry.itemName}** pour ${entry.playerName}.`));
      return;
    }
    if (sub === "ledger") {
      const alliance = await allianceOfGuild(prisma, guildId);
      if (!alliance) throw new AllianceError("This guild is not in a raid alliance.");
      const rows = await allianceLedger(prisma, alliance.id, 25);
      await interaction.editReply(rows.length
        ? [say(`**${alliance.name}** loot ledger (latest ${rows.length}):`, `Registre du butin de **${alliance.name}** (${rows.length} derniers) :`),
          ...rows.map(row => `- ${row.itemName} → ${row.playerName}${row.guildName ? ` [${row.guildName}]` : ""}, ${row.raidTitle}${row.bossName ? ` (${row.bossName})` : ""}, <t:${Math.floor(row.recordedAt.getTime() / 1000)}:d>`)].join("\n").slice(0, 2000)
        : say("The alliance's loot ledger is empty.", "Le registre du butin de l'alliance est vide."));
      return;
    }
    if (sub === "unloot") {
      const entry = await removeAllianceLoot(prisma, interaction.options.getString("entry", true), guildId);
      await audit("raid-alliance-unloot", entry.id, { item: entry.itemName });
      await interaction.editReply(say(`Removed **${entry.itemName}** (${entry.playerName}) from the ledger.`, `**${entry.itemName}** (${entry.playerName}) retiré du registre.`));
    }
  } catch (error) { answer(error, lang); }
}

// Everyone who signed up, from every guild, in menus of 25: picked players were there, the rest of that menu were not.
async function attendancePicker(raidId: string, title: string, lang: Lang) {
  const roster = await allianceRoster(prisma, raidId);
  const marked = new Set([
    ...(await prisma.raidAttendance.findMany({ where: { raidId, status: { in: ["PRESENT", "LATE", "BENCHED"] } }, select: { memberId: true } })).map(row => `h:${row.memberId}`),
    ...(await prisma.raidAllianceAttendance.findMany({ where: { raidId, status: { in: ["PRESENT", "LATE", "BENCHED"] } }, select: { memberId: true } })).map(row => `p:${row.memberId}`)]);
  const rows: ActionRowBuilder<StringSelectMenuBuilder>[] = [];
  for (let start = 0; start < Math.min(roster.length, 125); start += 25) {
    const chunk = roster.slice(start, start + 25);
    rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder()
      .setCustomId(`${ALLIANCE_ATTENDANCE_PREFIX}${raidId}:${start / 25}`)
      .setPlaceholder(lang === "fr" ? `Présents (${start + 1} à ${start + chunk.length})` : `Who came (${start + 1} to ${start + chunk.length})`)
      .setMinValues(0).setMaxValues(chunk.length)
      .addOptions(chunk.map(row => ({ label: row.label.slice(0, 100), value: row.key, default: marked.has(row.key), ...(row.guild ? { description: row.guild.slice(0, 100) } : {}) })))));
  }
  return { content: roster.length
    ? lang === "fr" ? `**${title}** : choisis qui est venu, de toutes les guildes. Les autres de chaque menu sont notés absents.` : `**${title}**: pick who came, from every guild. The others in each menu are marked absent.`
    : lang === "fr" ? `Personne n'est inscrit à **${title}**.` : `Nobody signed up for **${title}**.`, components: rows };
}

export async function handleAllianceAttendanceSelect(interaction: StringSelectMenuInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context) return;
  const lang = asLang((await guildService.getSettings(context.guildId))?.language);
  const member = interaction.member as GuildMember | null;
  if (!member || !hasPermission(member, "raidLeader")) throw new Error(lang === "fr" ? "Seuls les chefs de raid, les officiers et le maître de guilde font ça." : "Only Raid Leaders, Officers and Guild Masters do this.");
  const [raidId, chunkText] = interaction.customId.slice(ALLIANCE_ATTENDANCE_PREFIX.length).split(":");
  const raid = raidId ? await prisma.raid.findFirst({ where: { id: raidId, guildId: context.guildId } }) : null;
  if (!raid?.allianceId) throw new Error(lang === "fr" ? "Raid introuvable dans cette guilde." : "Raid not found in this guild.");
  await interaction.deferUpdate();
  const roster = await allianceRoster(prisma, raid.id);
  const chunk = roster.slice(Number(chunkText) * 25, Number(chunkText) * 25 + 25);
  const picked = new Set(interaction.values);
  const raids = createRaidService(prisma);
  for (const row of chunk) {
    const status = picked.has(row.key) ? "PRESENT" as const : "ABSENT" as const;
    const [kind, playerId] = row.key.split(":") as ["h" | "p", string];
    if (kind === "h") await raids.recordAttendance({ raidId: raid.id, guildId: raid.guildId, memberId: playerId, status, recordedBy: interaction.user.id });
    else await recordPartnerAttendance(prisma, { raidId: raid.id, memberId: playerId, status, recordedBy: interaction.user.id });
  }
  await interaction.editReply(await attendancePicker(raid.id, raid.title, lang));
  await interaction.followUp({ content: lang === "fr" ? `Présence enregistrée : ${[...picked].length} présents sur ${chunk.length}.` : `Attendance saved: ${[...picked].length} of ${chunk.length} came.`, flags: MessageFlags.Ephemeral });
}

// A partner guild member's button on the copy of a shared raid in their own server.
export async function handleAllianceSignupButton(interaction: ButtonInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context) return;
  const lang = asLang((await guildService.getSettings(context.guildId))?.language);
  const [raidId, postGuildId, answerText] = interaction.customId.slice(ALLIANCE_SIGNUP_PREFIX.length).split(":");
  // The button belongs to the in-game guild its post was made for; a member of another guild in the same server cannot use it.
  if (!raidId || postGuildId !== context.guildId || !["TANK", "HEALER", "DPS", "CANCEL"].includes(answerText ?? "")) throw new Error(lang === "fr" ? "Ce bouton n'est pas pour ta guilde." : "This button is not for your guild.");
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  let result;
  try { result = await partnerSignup(prisma, { raidId, guildId: context.guildId, memberId: context.memberId, answer: answerText as PartnerAnswer }); }
  catch (error) { answer(error, lang); }
  const role = { TANK: lang === "fr" ? "tank" : "Tank", HEALER: lang === "fr" ? "soigneur" : "Healer", DPS: "DPS" } as const;
  await interaction.editReply(result.status === "CANCELLED"
    ? lang === "fr" ? "C'est noté, tu ne viens pas." : "Got it, you're not coming."
    : result.status === "WAITLISTED"
      ? lang === "fr" ? `Les places de ${role[result.role!]} sont prises : tu es sur la liste d'attente et tu montes dès qu'une place se libère.` : `The ${role[result.role!]} spots are taken, so you're on the waitlist and move up when one opens.`
      : lang === "fr" ? `Tu es inscrit comme ${role[result.role!]}.` : `You're signed up as ${role[result.role!]}.`);
  // A cancel or a role change can free a seat: whoever moved off the waitlist is told, as on a host raid.
  await tellAlliancePromoted(interaction.client, prisma, raidId, result.promoted).catch((error: unknown) => console.warn("Alliance promotion messages failed", error));
  await refreshHostPost(interaction.client, raidId).catch((error: unknown) => console.warn("Alliance raid post not refreshed", error));
}
