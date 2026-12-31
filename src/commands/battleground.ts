import { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder, escapeMarkdown, MessageFlags, ModalBuilder, PermissionFlagsBits, SlashCommandBuilder, TextInputBuilder, TextInputStyle, type ButtonInteraction, type ChatInputCommandInteraction, type ModalSubmitInteraction, type StringSelectMenuInteraction } from "discord.js";
import { prisma } from "../database.js";
import { hasPermission } from "../permissions.js";
import { requireGuildContext } from "./context.js";
import { executeHardcoreCards } from "./hardcore-cards.js";
import { createBattleground } from "../services/battleground-organization.js";
import { manageSession, respondToSession, sessionInclude } from "../services/activity-core.js";
import { requireTeamChannel, teamLanguage, teamSessionEmbed } from "../services/activity-core-discord.js";
import { Prisma, type RaidRole } from "../generated/prisma/client.js";
import { battlegroundHistory, battlegroundParty, battlegroundStats, correctBattlegroundReport } from "../services/battleground-records.js";
import { battlegroundPrivacyHelp, battlegroundRecordPanel, battlegroundResultCard, battlegroundSetupHelp } from "./battleground-record-ui.js";
import { currentGuildScope } from "../services/guild-scope.js";
import { battlegroundEndCard } from "../services/end-cards.js";
import { scoreCardPng } from "../services/score-card.js";
import { loadCardTimeZone } from "../services/card-format.js";
import { duelLadder, percent, streakText } from "../services/duels.js";
import { ratingSeasonName, showRating } from "../services/duel-rating.js";
import { ratingFooter } from "../services/duel-rules.js";
import { updateDuelBoard } from "../services/duel-board.js";
import { updateBgLadder } from "../services/bg-ladder.js";
import { weekKeyOf } from "../services/world-pvp.js";
import { loadWorldPvpExtras } from "../services/world-pvp-extras.js";
import { markGuildChanged } from "../services/standings-feed.js";
import { addEnemy, enemySwitches, loadGankLogEmbed, removeEnemy, suggestEnemy, ENEMY_NAME_MAX, ENEMY_NOTE_MAX, type EnemyOutcome } from "../services/enemy-list.js";
import { loadPvpGroups, pvpGroupLine } from "../services/pvp-group.js";
import { createPvpGroupFromModal, PVP_FORM_ACTION, pvpGroupModal, showPvpLooking } from "./pvp-group.js";
import { t as tr } from "../i18n.js";
import { discordWhen } from "../services/raid-time.js";
import { askWhen } from "./when.js";

/** Officer switches for the world PvP extras (all on by default); the value picks the GuildSettings column. */
const WORLD_PVP_EXTRAS = [
  { value: "recap", label: "Weekly recap and defender of the week", labelFr: "Récap hebdo et défenseur de la semaine", column: "pvpRecapEnabled" },
  { value: "hotzones", label: "Hot zones", labelFr: "Zones chaudes", column: "pvpHotZonesEnabled" },
  { value: "wanted", label: "Most wanted (enemy names seen in several calls)", labelFr: "Plus recherchés (noms d'ennemis vus dans plusieurs appels)", column: "pvpMostWantedEnabled" },
  { value: "ganklog", label: "Gank log (who attacked which guildmate)", labelFr: "Journal des embuscades (qui a attaqué quel membre)", column: "pvpGankLogEnabled" },
  { value: "enemies", label: "Enemy list (kept by officers)", labelFr: "Liste d'ennemis (tenue par les officiers)", column: "pvpEnemyListEnabled" }
] as const;

export const battlegroundCommand = new SlashCommandBuilder().setName("bg").setDescription("Battleground planning")
  .setDescriptionLocalizations({ fr: "Organisation des champs de bataille" })
  .addSubcommand(s => s.setName("panel").setDescription("Create, join, my groups and upcoming sessions"))
  .addSubcommand(s => s.setName("create").setDescription("Plan a one-off session (leaders)")
    .addStringOption(o => o.setName("name").setDescription("Group name").setRequired(true).setMaxLength(50))
    .addChannelOption(o => o.setName("channel").setDescription("Existing channel defining who can see this group").setRequired(true).addChannelTypes(ChannelType.GuildText))
    .addStringOption(o => o.setName("mode").setDescription("Format").setRequired(true).addChoices(...["casual", "rated", "blitz"].map(value => ({ name: value, value }))))
    .addStringOption(o => o.setName("map").setDescription("Map or random queue").setRequired(true).setMaxLength(70))
    .addStringOption(o => o.setName("start").setDescription("When, e.g. friday 8pm to 10pm").setRequired(true))
    .addIntegerOption(o => o.setName("min-level").setDescription("Minimum level").setRequired(true).setMinValue(10).setMaxValue(90))
    .addIntegerOption(o => o.setName("max-level").setDescription("Maximum level").setRequired(true).setMinValue(10).setMaxValue(90))
    .addStringOption(o => o.setName("faction").setDescription("Faction").setRequired(true).addChoices(...["Alliance", "Horde"].map(value => ({ name: value, value }))))
    .addBooleanOption(o => o.setName("normal-realm").setDescription("Confirm this is not Hardcore").setRequired(true))
    .addIntegerOption(o => o.setName("healers").setDescription("Healer slots").setMinValue(0).setMaxValue(5))
    .addIntegerOption(o => o.setName("dps").setDescription("Damage slots").setMinValue(0).setMaxValue(5))
    .addIntegerOption(o => o.setName("tanks").setDescription("Tank slots").setMinValue(0).setMaxValue(5)))
  .addSubcommand(s => s.setName("join").setDescription("Join with your own character; no statistics opt-in")
    .addStringOption(o => o.setName("session").setDescription("Session ID from /bg upcoming").setAutocomplete(true).setRequired(true))
    .addStringOption(o => o.setName("character").setDescription("Your linked character name-realm").setRequired(true))
    .addStringOption(o => o.setName("role").setDescription("Role").setRequired(true).addChoices(...["TANK", "HEALER", "DPS"].map(value => ({ name: value, value }))))
    .addStringOption(o => o.setName("faction").setDescription("Confirm your character's faction").setRequired(true).addChoices(...["Alliance", "Horde"].map(value => ({ name: value, value }))))
    .addBooleanOption(o => o.setName("normal-realm").setDescription("Confirm your character is not Hardcore").setRequired(true)))
  .addSubcommand(s => s.setName("leave").setDescription("Withdraw your signup").addStringOption(o => o.setName("session").setDescription("Session ID").setAutocomplete(true).setRequired(true)))
  .addSubcommand(s => s.setName("mine").setDescription("My upcoming groups"))
  .addSubcommand(s => s.setName("upcoming").setDescription("Upcoming groups I can access"))
  .addSubcommand(s => s.setName("manage").setDescription("Start, cancel or close a session (leaders)")
    .addStringOption(o => o.setName("session").setDescription("Session ID").setAutocomplete(true).setRequired(true))
    .addStringOption(o => o.setName("action").setDescription("Action").setRequired(true).addChoices(...["open", "close", "start", "cancel", "complete"].map(value => ({ name: value, value })))))
  .addSubcommand(s => s.setName("view").setDescription("View group and signup details").addStringOption(o => o.setName("session").setDescription("Session ID").setAutocomplete(true).setRequired(true)))
  .addSubcommand(s => s.setName("history").setDescription("My private battleground reports").setDescriptionLocalizations({ fr: "Mes rapports PvP privés" }))
  .addSubcommand(s => s.setName("result").setDescription("View one of my private reports").setDescriptionLocalizations({ fr: "Voir un de mes rapports privés" })
    .addStringOption(o => o.setName("report").setDescription("Report ID from /bg history").setRequired(true).setMaxLength(160)))
  .addSubcommand(s => s.setName("correct").setDescription("Withdraw my incorrect report; retain correction history").setDescriptionLocalizations({ fr: "Retirer mon rapport erroné en conservant la correction" })
    .addStringOption(o => o.setName("report").setDescription("My report ID").setRequired(true).setMaxLength(160))
    .addStringOption(o => o.setName("reason").setDescription("Reason for withdrawal").setRequired(true).setMinLength(3).setMaxLength(240)))
  .addSubcommand(s => s.setName("stats").setDescription("Opt-in guild participation reports, explicitly provisional").setDescriptionLocalizations({ fr: "Participations de guilde avec accord, explicitement provisoires" })
    .addStringOption(o => o.setName("mode").setDescription("Format").setRequired(true).addChoices(...["casual", "rated", "blitz"].map(value => ({ name: value, value }))))
    .addStringOption(o => o.setName("bracket").setDescription("Reported API bracket identifier from /bg result").setRequired(true).setMaxLength(20))
    .addIntegerOption(o => o.setName("season").setDescription("Season number; defaults to current").setMinValue(1)))
  .addSubcommand(s => s.setName("duels").setDescription("Guild duel leaderboard: wins, losses, win rate and streak").setDescriptionLocalizations({ fr: "Classement des duels de la guilde" }))
  .addSubcommand(s => s.setName("duel-board").setDescription("Officers: keep a live duel board in the duel ladder channel").setDescriptionLocalizations({ fr: "Officiers : tableau des duels en direct dans le salon des statistiques PvP" })
    .addBooleanOption(o => o.setName("enabled").setDescription("Turn the live board on or off").setDescriptionLocalizations({ fr: "Activer ou désactiver le tableau" }).setRequired(true)))
  .addSubcommand(s => s.setName("duel-cards").setDescription("Officers: a card in the duel channel for each counted duel (on by default)").setDescriptionLocalizations({ fr: "Officiers : une carte dans le salon des duels pour chaque duel compté (activé par défaut)" })
    .addBooleanOption(o => o.setName("enabled").setDescription("Turn the duel cards on or off").setDescriptionLocalizations({ fr: "Activer ou désactiver les cartes" }).setRequired(true)))
  .addSubcommand(s => s.setName("season-cards").setDescription("Officers: season start and end cards (on by default)").setDescriptionLocalizations({ fr: "Officiers : cartes de début et fin de saison (activé par défaut)" })
    .addBooleanOption(o => o.setName("enabled").setDescription("Turn the season cards on or off").setDescriptionLocalizations({ fr: "Activer ou désactiver les cartes" }).setRequired(true)))
  .addSubcommand(s => s.setName("bg-ladder").setDescription("Officers: the battleground ladder message in the ladder channel (on by default)").setDescriptionLocalizations({ fr: "Officiers : classement des champs de bataille dans le salon du classement (activé par défaut)" })
    .addBooleanOption(o => o.setName("enabled").setDescription("Turn the battleground ladder on or off").setDescriptionLocalizations({ fr: "Activer ou désactiver le classement" }).setRequired(true)))
  .addSubcommand(s => s.setName("world-pvp").setDescription("Officers: world PvP (kills, defends) on the ladder message (on by default)").setDescriptionLocalizations({ fr: "Officiers : PvP en monde ouvert sur le classement (activé par défaut)" })
    .addBooleanOption(o => o.setName("enabled").setDescription("Turn world PvP (or the extra below) on or off").setDescriptionLocalizations({ fr: "Activer ou désactiver le PvP en monde ouvert (ou l'option choisie)" }).setRequired(true))
    .addStringOption(o => o.setName("extra").setDescription("An extra (on by default); leave empty for world PvP itself").setDescriptionLocalizations({ fr: "Une option (activées par défaut) ; vide pour le PvP lui-même" })
      .addChoices(...WORLD_PVP_EXTRAS.map(extra => ({ name: extra.label, value: extra.value, name_localizations: { fr: extra.labelFr } })))))
  .addSubcommand(s => s.setName("world").setDescription("World PvP: defender, hot zones, most wanted, gank log, enemy list (the ones turned on)").setDescriptionLocalizations({ fr: "PvP en monde ouvert : défenseur, zones, recherchés, embuscades, ennemis (selon les options)" }))
  .addSubcommand(s => s.setName("enemy").setDescription("The guild's enemy list: suggest a name, or officers add and remove").setDescriptionLocalizations({ fr: "Liste d'ennemis de la guilde : suggérer un nom, ou ajouter et retirer (officiers)" })
    .addStringOption(o => o.setName("action").setDescription("What to do").setDescriptionLocalizations({ fr: "Que faire" }).setRequired(true).addChoices(
      { name: "Suggest a name", value: "suggest", name_localizations: { fr: "Suggérer un nom" } },
      { name: "Add (officers)", value: "add", name_localizations: { fr: "Ajouter (officiers)" } },
      { name: "Remove (officers)", value: "remove", name_localizations: { fr: "Retirer (officiers)" } }))
    .addStringOption(o => o.setName("player").setDescription("Enemy character name").setDescriptionLocalizations({ fr: "Nom du personnage ennemi" }).setRequired(true).setMaxLength(ENEMY_NAME_MAX).setAutocomplete(true))
    .addStringOption(o => o.setName("note").setDescription("Short note (optional)").setDescriptionLocalizations({ fr: "Courte note (facultatif)" }).setMaxLength(ENEMY_NOTE_MAX)))
  .addSubcommand(s => s.setName("hardcore").setDescription("Officers: Hardcore death cards (on by default) and their channel").setDescriptionLocalizations({ fr: "Officiers : cartes de mort Hardcore (activées par défaut) et leur salon" })
    .addBooleanOption(o => o.setName("enabled").setDescription("Turn the death cards on or off").setDescriptionLocalizations({ fr: "Activer ou désactiver les cartes" }))
    .addChannelOption(o => o.setName("channel").setDescription("Where the cards go").setDescriptionLocalizations({ fr: "Où vont les cartes" }).addChannelTypes(ChannelType.GuildText))
    .addBooleanOption(o => o.setName("reset_channel").setDescription("Back to the automatic channel").setDescriptionLocalizations({ fr: "Revenir au salon automatique" })))
  .addSubcommand(s => s.setName("pvp-module").setDescription("Officers: include the PvP channels (groups, results, ladder) in /setup").setDescriptionLocalizations({ fr: "Officiers : inclure les salons PvP (groupes, résultats, classement) dans /setup" })
    .addBooleanOption(o => o.setName("enabled").setDescription("Turn the PvP channels on or off").setDescriptionLocalizations({ fr: "Activer ou désactiver les salons PvP" }).setRequired(true)))
  .addSubcommand(s => s.setName("group-finder").setDescription("Officers: one group finder channel for dungeons and PvP (on by default)").setDescriptionLocalizations({ fr: "Officiers : une seule recherche de groupe pour donjons et PvP (activé par défaut)" })
    .addBooleanOption(o => o.setName("enabled").setDescription("Merge PvP groups into the group finder, or keep them in the PvP groups channel").setDescriptionLocalizations({ fr: "Fusionner les groupes PvP dans la recherche de groupe, ou les garder dans leur salon" }).setRequired(true)))
  .addSubcommand(s => s.setName("setup").setDescription("Officer setup instructions; changes no channels or permissions").setDescriptionLocalizations({ fr: "Guide officiers, sans modification de salons ou permissions" }));

/** The answer to /bg enemy, in the server's language. */
export function enemyReply(outcome: EnemyOutcome, name: string, t: (en: string, french: string) => string): string {
  switch (outcome) {
    case "added": return t(`🎯 ${name} is on the guild's enemy list. Members see it in /bg world.`, `🎯 ${name} est sur la liste d'ennemis de la guilde. Les membres la voient dans /bg world.`);
    case "updated": return t(`🎯 ${name} was already listed; the note is updated.`, `🎯 ${name} était déjà sur la liste ; la note est mise à jour.`);
    case "suggested": return t(`Suggested ${name}. An officer adds it to the list with /bg enemy.`, `${name} est suggéré. Un officier l'ajoute à la liste avec /bg enemy.`);
    case "already": return t(`${name} is already on the list or suggested.`, `${name} est déjà sur la liste ou suggéré.`);
    case "removed": return t(`${name} is off the enemy list.`, `${name} est retiré de la liste d'ennemis.`);
    case "missing": return t(`${name} is not on the enemy list.`, `${name} n'est pas sur la liste d'ennemis.`);
    case "full": return t("The enemy list is full (200 names). Remove a name first.", "La liste d'ennemis est pleine (200 noms). Retire un nom d'abord.");
    default: return t("That name is not a character name.", "Ce nom n'est pas un nom de personnage.");
  }
}

type BgInteraction = ChatInputCommandInteraction | ButtonInteraction | ModalSubmitInteraction | StringSelectMenuInteraction;
type BgInput = { action: string; strings?: Record<string, string>; integers?: Record<string, number>; booleans?: Record<string, boolean>; channelId?: string | undefined };

// Both component forms and slash commands reach the same authorization and service path.
export async function executeBattleground(i: BgInteraction, input?: BgInput) {
  const command = i.isChatInputCommand() ? i : null;
  function text(key: string, required: true): string;
  function text(key: string, required?: false): string | null;
  function text(key: string, required = false) {
    const value = command?.options.getString(key) ?? input?.strings?.[key] ?? null;
    if (required && value === null) throw new Error(`Missing ${key}`);
    return value;
  }
  function integer(key: string, required: true): number;
  function integer(key: string, required?: false): number | null;
  function integer(key: string, required = false) {
    const value = command?.options.getInteger(key) ?? input?.integers?.[key] ?? null;
    if (required && value === null) throw new Error(`Missing ${key}`);
    return value;
  }
  const normalRealm = () => command?.options.getBoolean("normal-realm") ?? input?.booleans?.["normal-realm"] ?? false;
  if (!i.guild) { await i.reply({ content: "Server only / Serveur seulement.", flags: MessageFlags.Ephemeral }); return; }
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const ctx = await requireGuildContext(i);
  if (!ctx) return;
  const actor = await i.guild.members.fetch({ user: i.user.id, force: true });
  const memberRoleId = currentGuildScope()?.memberRoleId;
  if (memberRoleId && !actor.permissions.has(PermissionFlagsBits.Administrator) && !actor.roles.cache.has(memberRoleId)) {
    throw new Error("Current guild member role required / Rôle de membre actuel requis.");
  }
  const fr = await teamLanguage(prisma, ctx.guildId);
  const t = (en: string, french: string) => fr ? french : en;
  const sub = command?.options.getSubcommand() ?? input?.action ?? "";
  if (["create", "manage"].includes(sub) && !hasPermission(actor, "raidLeader")) throw new Error(t("Raid Leader required.", "Responsable de raid requis."));
  if ((sub === "setup" || sub === "duel-board" || sub === "duel-cards" || sub === "season-cards" || sub === "pvp-module" || sub === "group-finder" || sub === "bg-ladder" || sub === "world-pvp" || sub === "hardcore") && !hasPermission(actor, "officer")) throw new Error("Officer required / Officier requis.");
  if (sub === "hardcore" && command) { await executeHardcoreCards(command, ctx.guildId); return; }
  if (sub === "bg-ladder") {
    const enabled = command?.options.getBoolean("enabled", true) ?? false;
    await prisma.guildSettings.update({ where: { guildId: ctx.guildId }, data: { bgLadderEnabled: enabled } });
    const posted = enabled ? await updateBgLadder(i.guild) : false;
    await i.editReply({ content: enabled
      ? t(`Battleground ladder ${posted ? "posted" : "on; it appears once the ladder channel exists (/setup start)"}. It is edited in place, separate from the duel ladder.`, `Classement des champs de bataille ${posted ? "publié" : "activé ; il apparaîtra quand le salon du classement existera (/setup start)"}. Il est modifié sur place, distinct de celui des duels.`)
      : t("Battleground ladder off. The existing message stays; delete it if you wish.", "Classement des champs de bataille désactivé. Le message existant reste ; supprime-le si tu le souhaites."), allowedMentions: { parse: [] } }); return;
  }
  if (sub === "world") {
    const [week, ganks] = await Promise.all([loadWorldPvpExtras(prisma, ctx.guildId), loadGankLogEmbed(prisma, ctx.guildId)]);
    const embeds = ganks ? [...week, ganks] : week;
    await i.editReply({ content: embeds.length ? null : t("Nothing to show yet: officers choose the extras with /bg world-pvp, and they need this week's calls.", "Rien à afficher : les officiers choisissent les options avec /bg world-pvp, et il faut les appels de la semaine."), embeds, allowedMentions: { parse: [] } }); return;
  }
  if (sub === "enemy") {
    const action = text("action", true);
    if ((action === "add" || action === "remove") && !hasPermission(actor, "officer")) throw new Error(t("Officers add and remove names; use action:Suggest a name.", "Les officiers ajoutent et retirent les noms ; utilise action:Suggérer un nom."));
    const settings = await prisma.guildSettings.findUnique({ where: { guildId: ctx.guildId }, select: { pvpGankLogEnabled: true, pvpEnemyListEnabled: true } });
    if (!enemySwitches(settings).enemies) { await i.editReply({ content: t("The enemy list is off on this server (/bg world-pvp extra:Enemy list).", "La liste d'ennemis est désactivée sur ce serveur (/bg world-pvp extra:Liste d'ennemis).") }); return; }
    const player = text("player", true), note = text("note");
    const result = action === "add" ? await addEnemy(prisma, ctx.guildId, player, note)
      : action === "remove" ? await removeEnemy(prisma, ctx.guildId, player)
        : await suggestEnemy(prisma, ctx.guildId, i.user.id, player, note);
    // The list goes to members' addons in the standings feed (E3): a change is sent at once.
    if (result.outcome === "added" || result.outcome === "updated" || result.outcome === "removed") markGuildChanged(ctx.guildId);
    await i.editReply({ content: enemyReply(result.outcome, escapeMarkdown(result.name ?? ""), t), allowedMentions: { parse: [] } }); return;
  }
  if (sub === "world-pvp" && command?.options.getString("extra")) {
    const extra = WORLD_PVP_EXTRAS.find(candidate => candidate.value === command.options.getString("extra"));
    const enabled = command.options.getBoolean("enabled", true);
    if (extra) {
      await prisma.guildSettings.update({ where: { guildId: ctx.guildId }, data: { [extra.column]: enabled, ...(extra.value === "recap" && enabled ? { pvpRecapLastWeek: weekKeyOf(new Date()) - 1 } : {}) } });
      if (extra.value === "enemies") markGuildChanged(ctx.guildId);
      if (enabled) await updateBgLadder(i.guild);
      const membersOnly = extra.value === "ganklog" || extra.value === "enemies";
      await i.editReply({ content: enabled
        ? membersOnly
          ? t("On: " + extra.label + ". On by default; switch it off with enabled:false. Guild members see it in /bg world, names only, never on public pages.", "Activé : " + extra.labelFr + ". Activé par défaut ; désactive-le avec enabled:false. Les membres le voient dans /bg world, noms seulement, jamais sur les pages publiques.")
          : t("On: " + extra.label + ". On by default; switch it off with enabled:false. It appears on the ladder message and in /bg world; the weekly recap goes to the PvP channel.", "Activé : " + extra.labelFr + ". Activé par défaut ; désactive-le avec enabled:false. Il apparaît sur le message du classement et dans /bg world ; le récap hebdo va dans le salon PvP.")
        : t("Off: " + extra.label + ".", "Désactivé : " + extra.labelFr + "."), allowedMentions: { parse: [] } }); return;
    }
  }
  if (sub === "world-pvp") {
    const enabled = command?.options.getBoolean("enabled", true) ?? false;
    await prisma.guildSettings.update({ where: { guildId: ctx.guildId }, data: { worldPvpEnabled: enabled } });
    const posted = await updateBgLadder(i.guild);
    await i.editReply({ content: enabled
      ? t(`World PvP on${posted ? "" : "; it appears on the next ladder refresh"}. It is a second panel on the battleground ladder message. Deaths are never shown.`, `PvP en monde ouvert activé${posted ? "" : "; il apparaîtra au prochain rafraîchissement du classement"}. C'est un second panneau sur le message du classement des champs de bataille. Les morts ne sont jamais affichées.`)
      : t("World PvP off. It disappears from the ladder message on the next refresh; members' counters are kept.", "PvP en monde ouvert désactivé. Il disparaît du message à la prochaine mise à jour ; les compteurs des membres sont conservés."), allowedMentions: { parse: [] } }); return;
  }
  if (sub === "pvp-module") {
    const enabled = command?.options.getBoolean("enabled", true) ?? false;
    await prisma.guildSettings.update({ where: { guildId: ctx.guildId }, data: { pvpModuleEnabled: enabled } });
    await i.editReply({ content: enabled
      ? t("PvP channels on (the default). Run /setup start and press Create missing channels: it adds one PvP category (groups, results, ladder) and adopts battleground channels you already have. Nothing is posted until then.", "Salons PvP activés (par défaut). Lance /setup start et appuie sur Créer les salons manquants : une catégorie PvP (groupes, résultats, classement) est ajoutée et tes salons de champs de bataille existants sont repris. Rien n'est publié avant.")
      : t("PvP channels off. Existing channels and boards stay as they are.", "Salons PvP désactivés. Les salons et tableaux existants restent en place."), allowedMentions: { parse: [] } }); return;
  }
  if (sub === "group-finder") {
    const enabled = command?.options.getBoolean("enabled", true) ?? false;
    await prisma.guildSettings.update({ where: { guildId: ctx.guildId }, data: { unifiedGroupFinder: enabled } });
    await i.editReply({ content: enabled
      ? t("One group finder on (the default). The pinned button asks dungeon, battleground, arena or world PvP and every post goes to the group finder channel. /setup stops creating the PvP groups channel; an existing one stays and can be archived.", "Recherche de groupe unique activée (par défaut). Le bouton épinglé demande donjon, champ de bataille, arène ou PvP en monde ouvert et chaque message va dans le salon de recherche de groupe. /setup ne crée plus le salon des groupes PvP ; celui qui existe reste et peut être archivé.")
      : t("One group finder off. The pinned button posts dungeons only; PvP groups are posted in the PvP groups channel, as before.", "Recherche de groupe unique désactivée. Le bouton épinglé ne publie que des donjons ; les groupes PvP restent dans leur salon, comme avant."), allowedMentions: { parse: [] } }); return;
  }
  if (sub === "duel-board") {
    const enabled = command?.options.getBoolean("enabled", true) ?? false;
    const settings = await prisma.guildSettings.findUniqueOrThrow({ where: { guildId: ctx.guildId }, select: { duelBoardChannelId: true } });
    if (enabled && !settings.duelBoardChannelId) { await i.editReply({ content: t("The duel ladder channel does not exist yet: run /setup start and press Create missing channels.", "Le salon du classement des duels n'existe pas encore : lance /setup start et appuie sur Créer les salons manquants.") }); return; }
    await prisma.guildSettings.update({ where: { guildId: ctx.guildId }, data: { duelBoardEnabled: enabled } });
    const posted = enabled ? await updateDuelBoard(i.guild) : false;
    await i.editReply({ content: enabled
      ? t(`Live duel board ${posted ? "posted" : "saved; it appears on the next refresh"} in <#${settings.duelBoardChannelId}>. It is edited in place, never re-posted.`, `Tableau des duels ${posted ? "publié" : "enregistré ; il apparaîtra au prochain rafraîchissement"} dans <#${settings.duelBoardChannelId}>. Il est modifié sur place, jamais republié.`)
      : t("Live duel board off. The existing message stays; delete it if you wish.", "Tableau des duels désactivé. Le message existant reste ; supprime-le si tu le souhaites."), allowedMentions: { parse: [] } }); return;
  }
  if (sub === "season-cards") {
    const enabled = command?.options.getBoolean("enabled", true) ?? false;
    await prisma.guildSettings.update({ where: { guildId: ctx.guildId }, data: { seasonCardsEnabled: enabled } });
    await i.editReply({ content: enabled
      ? t("Season cards on (the default): a podium card when a dungeon season ends and a card when one begins, in the dungeon leaderboard channel. Nothing is awarded.", "Cartes de saison activées (par défaut) : une carte de podium à la fin d'une saison de donjons et une carte au début de la suivante, dans le salon du classement des donjons. Rien n'est attribué.")
      : t("Season cards off. Cards already queued are not posted either.", "Cartes de saison désactivées. Les cartes déjà en file ne sont pas publiées non plus."), allowedMentions: { parse: [] } }); return;
  }
  if (sub === "duel-cards") {
    const enabled = command?.options.getBoolean("enabled", true) ?? false;
    await prisma.guildSettings.update({ where: { guildId: ctx.guildId }, data: { duelCardsEnabled: enabled } });
    await i.editReply({ content: enabled
      ? t("Duel cards on (the default): each counted duel gets a card in the duel ladder channel; many duels at once are folded into one summary card. Nobody is pinged.", "Cartes de duel activées (par défaut) : chaque duel compté a sa carte dans le salon du classement des duels ; plusieurs duels d'un coup sont regroupés dans une carte résumé. Personne n'est mentionné.")
      : t("Duel cards off. Cards already queued are not posted either. The live duel board is not affected.", "Cartes de duel désactivées. Les cartes déjà en file ne sont pas publiées non plus. Le tableau des duels n'est pas touché."), allowedMentions: { parse: [] } }); return;
  }
  if (sub === "setup" || sub === "privacy-help") {
    await i.editReply({ content: sub === "setup" ? battlegroundSetupHelp(fr) : battlegroundPrivacyHelp(fr), allowedMentions: { parse: [] } }); return;
  }
  if (sub === "history" || sub === "result") {
    const rows = await battlegroundHistory(prisma, ctx.guildId, ctx.memberId, sub === "result" ? text("report", true) : undefined);
    if (sub === "result") {
      const id = text("report", true);
      const row = rows.find(row => row.id === id || row.reportId === id);
      if (!row) throw new Error("Own report not found / Rapport personnel introuvable.");
      const recent = await battlegroundHistory(prisma, ctx.guildId, ctx.memberId).catch(() => [row]);
      const party = await battlegroundParty(prisma, ctx.guildId, ctx.memberId, row).catch(() => []);
      const png = await scoreCardPng(battlegroundEndCard({ ...row, party }, recent, fr ? "fr" : "en", await loadCardTimeZone(prisma, ctx.guildId))).catch(() => null);
      const embed = battlegroundResultCard(row, fr);
      await i.editReply({ embeds: [embed], ...(png ? { files: [new AttachmentBuilder(png, { name: "match.png" })] } : {}), allowedMentions: { parse: [] } }); return;
    }
    const description = rows.length ? rows.map(row => `${escapeMarkdown(row.id)} · ${escapeMarkdown(row.gameEdition)} · ${escapeMarkdown(row.mode)} · ${escapeMarkdown(row.bracket)}\n<t:${Math.floor(row.endedAt.getTime() / 1000)}:f> · ${row.outcome} · ${row.status}`).join("\n\n")
      : t("No personal reports. The paired Companion uploads your postmatch reports automatically.", "Aucun rapport personnel. Le Compagnon lié importe tes rapports après match automatiquement.");
    await i.editReply({ embeds: [new EmbedBuilder().setTitle(t("My recent reports (up to 25)", "Mes rapports récents (25 maximum)")).setDescription(description.slice(0, 4000))
      .setFooter({ text: t("Private · /bg result report:<ID> · /bg correct report:<ID> reason:<reason>", "Privé · /bg result report:<ID> · /bg correct report:<ID> reason:<motif>") })], allowedMentions: { parse: [] } }); return;
  }
  if (sub === "correct") {
    await correctBattlegroundReport(prisma, ctx.guildId, ctx.memberId, text("report", true), text("reason", true));
    await i.editReply({ content: t("Your report is withdrawn from statistics. The correction is retained in your private history.", "Ton rapport est retiré des statistiques. La correction reste dans ton historique privé."), allowedMentions: { parse: [] } }); return;
  }
  if (sub === "stats") {
    const mode = text("mode"), bracket = text("bracket");
    if (!mode || !bracket) {
      await i.editReply({ content: t("The battleground ladder in the PvP stats channel updates by itself, by battleground and level bracket. For one format only: `/bg stats mode:casual bracket:<bracket>` (the bracket is shown by `/bg result`); add `season:<number>` for an earlier season.", "Le classement des champs de bataille du salon des statistiques PvP se met à jour tout seul, par champ de bataille et tranche de niveaux. Pour un seul format : `/bg stats mode:casual bracket:<tranche>` (la tranche est affichée par `/bg result`) ; ajoute `season:<numéro>` pour une saison passée."), allowedMentions: { parse: [] } }); return;
    }
    const guild = await prisma.guild.findUniqueOrThrow({ where: { id: ctx.guildId }, select: { gameEdition: true } });
    const now = new Date();
    const selected = integer("season");
    const season = await prisma.officialSeason.findFirst({ where: { gameEdition: guild.gameEdition, ...(selected ? { number: selected } : { startsAt: { lte: now } }) }, orderBy: { startsAt: "desc" } });
    if (!season) { await i.editReply({ content: t("No season is available for this edition.", "Aucune saison disponible pour cette édition.") }); return; }
    const next = await prisma.officialSeason.findFirst({ where: { gameEdition: guild.gameEdition, startsAt: { gt: season.startsAt } }, orderBy: { startsAt: "asc" } });
    const endsAt = next && next.startsAt < now ? next.startsAt : now;
    if (season.startsAt >= endsAt) { await i.editReply({ content: t("This season has not started.", "Cette saison n'a pas commencé.") }); return; }
    const stats = await battlegroundStats(prisma, ctx.guildId, { edition: guild.gameEdition, ...(mode ? { mode } : {}), ...(bracket ? { bracket } : {}), startsAt: season.startsAt, endsAt });
    await i.editReply({ embeds: [new EmbedBuilder().setTitle(t("Provisional guild participation reports", "Participations de guilde provisoires"))
      .setDescription(`${escapeMarkdown(guild.gameEdition)} · ${t("Season", "Saison")} ${season.number} · ${escapeMarkdown(mode ?? t("All formats", "Tous formats"))} · ${t("API bracket", "Bracket API")}: ${escapeMarkdown(bracket)}\n<t:${Math.floor(season.startsAt.getTime() / 1000)}:d> → <t:${Math.floor(endsAt.getTime() / 1000)}:d>`)
      .addFields({ name: t("Player participations (not unique matches)", "Participations (pas des matchs uniques)"), value: String(stats.participations), inline: true },
        { name: t("Reported wins / losses / draws", "Victoires / défaites / nuls rapportés"), value: `${stats.wins} / ${stats.losses} / ${stats.draws}`, inline: true },
        { name: t("Reported win rate", "Taux de victoire rapporté"), value: stats.winRate === null ? "—" : `${(stats.winRate * 100).toFixed(1)}%`, inline: true },
        { name: t("Known-outcome sample / unknown", "Échantillon connu / résultat inconnu"), value: `${stats.wins + stats.losses + stats.draws} / ${stats.unknownOutcomes}`, inline: true },
        { name: t("Verified unique matches", "Matchs uniques vérifiés"), value: t("Unavailable: adapters and cross-reporter identity are not verified.", "Indisponibles : adaptateurs et identité entre rapporteurs non validés.") })
      .setFooter({ text: t("Withdrawn/conflicting reports excluded. Provisional, not official or ranked. No MMR, skill score or competitive points.", "Retraits et conflits exclus. Provisoire, sans classement officiel. Aucun MMR, score de talent ou point compétitif.") })], allowedMentions: { parse: [] } }); return;
  }
  if (sub === "duels") {
    // Counted duels between this guild's members, reported by their own companions (services/duels.ts). Public in the guild; no points.
    const guild = await prisma.guild.findUniqueOrThrow({ where: { id: ctx.guildId }, select: { gameEdition: true } });
    const { standings, duels, mode, season, startsAt } = await duelLadder(prisma, ctx.guildId, guild.gameEdition, { limit: 15 });
    const scoreOf = (row: (typeof standings)[number]) => mode === "points" ? `${row.score} pts` : row.placement ? t(`placement ${row.placement.duels}/${row.placement.needDuels}`, `placement ${row.placement.duels}/${row.placement.needDuels}`) : showRating(row.score);
    const lines = standings.map((row) => `**${row.rank ?? "·"}.** ${escapeMarkdown(row.name)} — ${scoreOf(row)} · ${row.wins}${t("W", "V")} ${row.losses}${t("L", "D")} (${percent(row.winRate)}) · ${streakText(row.streak, fr ? "fr" : "en")}`);
    await i.editReply({ embeds: [new EmbedBuilder().setTitle(t("Guild duel leaderboard", "Classement des duels de la guilde"))
      .setDescription(lines.length ? lines.join("\n") : t("No duel recorded yet. Duel a guildmate with the Guilded addon and companion on.", "Aucun duel enregistré. Affronte un membre de la guilde avec l'addon et le compagnon Guilded."))
      .setFooter({ text: mode === "rating" && season ? `${duels} ${t("counted duels", "duels comptés")} · ${ratingFooter(fr ? "fr" : "en", ratingSeasonName(season.id, fr ? "fr" : "en"), startsAt)}`.slice(0, 2000) : t(`${duels} counted duels · ${guild.gameEdition} · score: 10 per win, +2 per level the opponent is above you, -2 per level below (0-20) · no rewards`, `${duels} duels comptés · ${guild.gameEdition} · score : 10 par victoire, +2 par niveau de l'adversaire au-dessus de toi, -2 en dessous (0-20) · aucune récompense`) })], allowedMentions: { parse: [] } }); return;
  }
  if (sub === "panel") {
    await i.editReply({ components: [battlegroundPanel(fr, ctx.guildId), battlegroundRecordPanel(fr, ctx.guildId)], embeds: [new EmbedBuilder().setTitle(t("Battlegrounds", "Champs de bataille")).setDescription(t(
      "Create: /bg create\nJoin: /bg upcoming → /bg join\nMy groups: /bg mine\nDetails: /bg view\nLeave: /bg leave\n\nMy results: /bg history\nGuild statistics: /bg stats\nPrivate planning; reports are shared. No automatic posts or awards. Unverified queue formats cannot start; provisional reports are excluded from verified statistics.",
      "Créer : /bg create\nRejoindre : /bg upcoming → /bg join\nMes groupes : /bg mine\nDétails : /bg view\nQuitter : /bg leave\n\nMes résultats : /bg history\nStatistiques de guilde : /bg stats\nPlanification privée ; les rapports sont partagés. Aucun message automatique ni récompense. Les formats non vérifiés ne démarrent pas ; les rapports provisoires restent hors des statistiques vérifiées."))] });
    return;
  }
  if (sub === "create") {
    const channel = await requireTeamChannel(i.guild, command?.options.getChannel("channel", true).id ?? input?.channelId ?? i.channelId ?? "", actor);
    if (!normalRealm()) throw new Error(t("Battleground groups are off on Hardcore realms.", "Les groupes de champs de bataille sont désactivés sur les royaumes Hardcore."));
    const lang = fr ? "fr" as const : "en" as const;
    const settings = await prisma.guildSettings.findUnique({ where: { guildId: ctx.guildId }, select: { timezone: true } });
    const when = await askWhen(i, { time: text("start", true) }, { zone: settings?.timezone ?? "America/Toronto", lang, expired: tr(lang, "when.expired") });
    if (!when) return;
    const guild = await prisma.guild.findUniqueOrThrow({ where: { id: ctx.guildId }, select: { gameEdition: true } });
    const mode = text("mode", true);
    const session = await createBattleground(prisma, ctx.guildId, {
      name: text("name", true), channelId: channel.id, startsAt: when.start, durationMinutes: when.end ? Math.round((when.end.getTime() - when.start.getTime()) / 60_000) : 120,
      tanks: integer("tanks") ?? 0, healers: integer("healers") ?? 1, dps: integer("dps") ?? (mode === "blitz" ? 1 : 4),
      plan: { version: 1, edition: guild.gameEdition, realmType: "normal", mode, map: text("map", true),
        minLevel: integer("min-level", true), maxLevel: integer("max-level", true), faction: text("faction", true) },
    });
    await i.editReply({ components: [], content: t(`Created planning session ${session.id}: ${discordWhen(when, lang)}. View /bg view; join /bg join.`, `Séance créée : ${session.id}, ${discordWhen(when, lang)}. Voir /bg view; inscription /bg join.`), allowedMentions: { parse: [] } });
    return;
  }
  if (sub === "mine" || sub === "upcoming") {
    const sessions = await prisma.activitySession.findMany({ where: {
      core: { guildId: ctx.guildId, archived: false, battlegroundPlan: { not: Prisma.DbNull } },
      status: { in: ["PLANNED", "ACTIVE"] }, endsAt: { gt: new Date() },
      ...(sub === "mine" ? { responses: { some: { memberId: ctx.memberId, status: { in: ["CONFIRMED", "WAITLISTED", "TENTATIVE"] } } } } : {}),
    }, include: sessionInclude, orderBy: { scheduledAt: "asc" }, take: 100 });
    const visible = [];
    for (const session of sessions) {
      try { await requireTeamChannel(i.guild, session.core.channelId, actor); visible.push(session); } catch { /* private/deleted channel */ }
      if (visible.length === 5) break;
    }
    // The PvP group finder's posts (kind PVP) come first: they are what members join with the buttons.
    const finder = (await loadPvpGroups(prisma, ctx.guildId, i.guild.id, sub === "mine" ? ctx.memberId : null)).slice(0, 5).map(group => pvpGroupLine(group, fr ? "fr" : "en"));
    await i.editReply(visible.length || finder.length ? { embeds: [new EmbedBuilder().setTitle(t("Upcoming groups", "Groupes à venir")).setDescription([...finder, ...visible.map(s => `${escapeMarkdown(s.core.name)} · <t:${Math.floor(s.scheduledAt.getTime() / 1000)}:F>\n/bg view session:${s.id}`)].join("\n\n").slice(0, 4000))], allowedMentions: { parse: [] } }
      : { content: sub === "mine"
        ? t("You have not joined any groups. Press Who's looking to find one, or Create to start your own.", "Tu n'as rejoint aucun groupe. Appuie sur Qui cherche pour en trouver un, ou sur Créer pour lancer le tien.")
        : t("No open groups yet. Press Create to start one; leaders can also plan a session with /bg create.", "Aucun groupe ouvert pour le moment. Appuie sur Créer pour en lancer un ; les responsables peuvent aussi planifier une séance avec /bg create.") });
    return;
  }
  const id = text("session", true);
  const session = await prisma.activitySession.findFirst({ where: { id, core: { guildId: ctx.guildId, battlegroundPlan: { not: Prisma.DbNull } } }, include: sessionInclude });
  if (!session) throw new Error("BG session not found / Séance PvP introuvable.");
  await requireTeamChannel(i.guild, session.core.channelId, actor);
  if (sub === "join" || sub === "leave") {
    const result = await respondToSession(prisma, ctx.guildId, id, ctx.memberId, sub === "leave" ? "ABSENT" : "CONFIRMED",
      text("role") as RaidRole | null, text("character"), new Date(), sub === "join"
        ? { normalRealm: normalRealm(), faction: text("faction", true) } : undefined);
    await i.editReply({ content: result.response.status === "WAITLISTED" ? t("On the waiting list.", "En attente.") : sub === "leave" ? t("Withdrawn.", "Inscription retirée.") : t("Signup confirmed.", "Inscription confirmée.") });
  } else if (sub === "manage") {
    await manageSession(prisma, ctx.guildId, id, text("action", true) as "open" | "close" | "start" | "cancel" | "complete");
    await i.editReply({ content: t("Session updated.", "Séance mise à jour.") });
  } else await i.editReply({ embeds: [teamSessionEmbed(session, fr)], allowedMentions: { parse: [] } });
}

export const BG_PREFIX = "bgui:";
export function battlegroundPanel(fr: boolean, guildId: string) {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    ...[["create", fr ? "Créer" : "Create"], ["looking", fr ? "Qui cherche" : "Who's looking"], ["mine", fr ? "Mes groupes" : "My groups"], ["upcoming", fr ? "À venir" : "Upcoming"]].map(([id, label]) =>
      new ButtonBuilder().setCustomId(`${BG_PREFIX}${guildId}:${id}`).setLabel(label!).setStyle(ButtonStyle.Secondary)));
}

function bgField(id: string, label: string, placeholder: string, maxLength: number) {
  return new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId(id).setLabel(label)
    .setStyle(TextInputStyle.Short).setPlaceholder(placeholder).setRequired(true).setMaxLength(maxLength));
}

export function battlegroundCreateModal(mode: string, faction: string, fr: boolean, guildId: string) {
  return new ModalBuilder().setCustomId(`${BG_PREFIX}${guildId}:create-form:${mode}:${faction}`).setTitle(fr ? "Planifier un champ de bataille" : "Plan a battleground")
    .addComponents(bgField("name", fr ? "Nom du groupe" : "Group name", fr ? "Groupe du vendredi" : "Friday group", 50),
      bgField("map", fr ? "Carte ou file aléatoire" : "Map or random queue", fr ? "Aléatoire" : "Random", 70),
      bgField("start", fr ? "Date et heure, avec ou sans la fin" : "Date and time, with or without the end", fr ? "vendredi 20h à 22h" : "friday 8pm to 10pm", 60),
      bgField("levels", fr ? "Niveaux minimum-maximum" : "Minimum-maximum levels", mode === "blitz" ? "90-90" : "10-19", 7),
      bgField("roles", fr ? "Places tank/heal/DPS" : "Tank/healer/DPS slots", mode === "blitz" ? "0/1/1" : "0/1/4", 8));
}

export function battlegroundJoinModal(fr: boolean, guildId: string) {
  return new ModalBuilder().setCustomId(`${BG_PREFIX}${guildId}:join-form`).setTitle(fr ? "Rejoindre un groupe" : "Join a group")
    .addComponents(bgField("session", fr ? "ID de séance (/bg upcoming)" : "Session ID (/bg upcoming)", "c...", 40),
      bgField("character", fr ? "Ton personnage-royaume" : "Your character-realm", "Name-Realm", 120),
      bgField("role", fr ? "Rôle : TANK, HEALER ou DPS" : "Role: TANK, HEALER or DPS", "DPS", 6),
      bgField("faction", "Faction : Alliance / Horde", "Alliance", 8),
      bgField("normal", fr ? "Sans Hardcore : écris normal" : "Not Hardcore: type normal", "normal", 6));
}

export function battlegroundFormInput(i: Pick<ModalSubmitInteraction, "customId" | "fields" | "channelId">): BgInput {
  const field = (key: string) => i.fields.getTextInputValue(key).trim();
  const actionId = i.customId.replace(/^bgui:[^:]+:/, "bgui:");
  if (actionId === `${BG_PREFIX}join-form`) return { action: "join", strings: {
    session: field("session"), character: field("character"), role: field("role").toUpperCase(),
    faction: /^alliance$/i.test(field("faction")) ? "Alliance" : /^horde$/i.test(field("faction")) ? "Horde" : field("faction"),
  }, booleans: { "normal-realm": field("normal").toLowerCase() === "normal" } };
  const match = /^bgui:create-form:(casual|rated|blitz):(Alliance|Horde)$/.exec(actionId);
  if (!match) throw new Error("Invalid BG form / Formulaire PvP invalide.");
  const levels = /^(\d{2})\s*-\s*(\d{2})$/.exec(field("levels"));
  const roles = /^(\d)\s*\/\s*(\d)\s*\/\s*(\d)$/.exec(field("roles"));
  if (!levels || !roles) throw new Error("Use levels 10-19 and roles 0/1/4 / Niveaux 10-19 et rôles 0/1/4.");
  return { action: "create", channelId: i.channelId ?? undefined, strings: {
    name: field("name"), map: field("map"), start: field("start"), mode: match[1]!, faction: match[2]!,
  }, integers: { "min-level": Number(levels[1]), "max-level": Number(levels[2]), tanks: Number(roles[1]), healers: Number(roles[2]), dps: Number(roles[3]) },
    booleans: { "normal-realm": true } }; // The preceding selector explicitly confirms normal realm.
}

export async function handleBattlegroundComponent(i: ButtonInteraction | ModalSubmitInteraction | StringSelectMenuInteraction) {
  const action = i.customId.split(":").slice(2).join(":");
  if (i.isModalSubmit() && action === PVP_FORM_ACTION) { await createPvpGroupFromModal(i); return; }
  if (i.isButton() && action === "looking") { await showPvpLooking(i); return; }
  if (i.isModalSubmit()) { await executeBattleground(i, battlegroundFormInput(i)); return; }
  if (i.isButton() && ["mine", "upcoming", "history", "stats", "privacy-help", "setup"].includes(action)) {
    await executeBattleground(i, { action: action }); return;
  }
  const ctx = await requireGuildContext(i);
  if (!ctx || !i.guild) return;
  const actor = await i.guild.members.fetch({ user: i.user.id, force: true });
  await requireTeamChannel(i.guild, i.channelId, actor);
  const fr = await teamLanguage(prisma, ctx.guildId);
  if (i.isButton() && action === "join") { await i.showModal(battlegroundJoinModal(fr, ctx.guildId)); return; }
  // Create is the PvP group finder: any member, one post per group (like the dungeon finder). Scheduled sessions stay on /bg create.
  if (i.isButton() && action === "create") { await i.showModal(pvpGroupModal(fr, ctx.guildId)); return; }
  if (!hasPermission(actor, "raidLeader")) throw new Error("Raid Leader required / Responsable de raid requis.");
  if (i.isStringSelectMenu() && action === "format") {
    const match = /^(casual|rated|blitz):(Alliance|Horde)$/.exec(i.values[0] ?? "");
    if (!match) throw new Error("Invalid BG format / Format PvP invalide.");
    await i.showModal(battlegroundCreateModal(match[1]!, match[2]!, fr, ctx.guildId)); return;
  }
  throw new Error("Unknown BG control / Contrôle PvP inconnu.");
}
