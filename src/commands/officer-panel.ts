import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags, SlashCommandBuilder, StringSelectMenuBuilder,
  type ButtonInteraction, type ChatInputCommandInteraction, type GuildMember, type StringSelectMenuInteraction
} from "discord.js";
import { prisma } from "../database.js";
import { asLang, type Lang } from "../i18n.js";
import { hasPermission } from "../permissions.js";
import { officerId } from "../services/officer-buttons.js";
import { formatRaidTime } from "../services/raid-time.js";
import { guildService, requireGuildContext } from "./context.js";
import { recruitId } from "./core-recruit.js";
import { handleOfficerButton, officerAccess } from "./officer-tools.js";
import { handlePostSwitch } from "./post-switches.js";
import type { Handler } from "./router.js";

// /officer panel: the officer menu. Six subjects named after what an officer wants to do, each with its buttons, so nobody has to
// know which of the 170 commands holds what (Kevin, 31 December 2026: "There are many commands and officer buttons and it can be a bit
// confusing"). It adds no power: a button runs the existing command for the clicker, privately, with that command's own role check.
// A raid or a core is picked from a list and opens the same officer menu as the 🛡️ button on its card, so each setting has one place.
// Ids: opanel:<guild>:<key>. The guild pins a posted menu to its in-game guild (services/guild-scope.ts).

export const OFFICER_PANEL_PREFIX = "opanel:";

export const officerPanelCommand = new SlashCommandBuilder()
  .setName("officerpanel")
  .setDescription("The officer menu.")
  .addBooleanOption((o) => o.setName("post").setDescription("Post it here"));

type Text = Record<Lang, string>;

export interface PanelTool {
  key: string;
  /** The command the button stands for: "/officer bank list". It must work with nothing typed. */
  path: string;
  /** Switches the command is given, such as /setup start's status. */
  flags?: Record<string, boolean>;
  label: Text;
  emoji: string;
  /** One line under the title: what the button shows or changes. */
  about: Text;
}

export interface PanelSubject { key: string; emoji: string; label: Text; about: Text; pick?: "raid" | "core"; tools: readonly PanelTool[]; typed?: readonly { path: string; about: Text }[]; recruit?: boolean }

// The six buttons of menus posted before 31 December 2026 keep their keys: promotions, dni, bank, raidkills, sync, held.
export const PANEL_SUBJECTS: readonly PanelSubject[] = [
  { key: "raids", emoji: "📅", label: { en: "Raids", fr: "Raids" }, pick: "raid",
    about: { en: "Change, lock or cancel a raid; signups, recruiting, readiness", fr: "Modifier, verrouiller ou annuler un raid; inscriptions, recrutement, préparation" },
    tools: [
      { key: "readiness", path: "/lead readiness-raid", emoji: "🎒", label: { en: "Who is ready", fr: "Qui est prêt" }, about: { en: "gear, consumables and what each member still misses", fr: "équipement, consommables et ce qui manque à chacun" } },
      { key: "attendance", path: "/lead history", emoji: "🧾", label: { en: "Attendance", fr: "Présences" }, about: { en: "who came to each raid of the season", fr: "qui est venu à chaque raid de la saison" } },
      { key: "raidkills", path: "/lead raid-kills list", emoji: "💀", label: { en: "Boss kills", fr: "Boss vaincus" }, about: { en: "the latest kills, and the codes to correct one", fr: "les dernières victoires, et les codes pour en corriger une" } }
    ],
    typed: [{ path: "/lead create", about: { en: "a new raid (a core's raids are made from the core)", fr: "un nouveau raid (ceux d'un core se créent depuis le core)" } }] },
  { key: "cores", emoji: "🛡️", label: { en: "Raid cores", fr: "Cores de raid" }, pick: "core", recruit: true,
    about: { en: "A core's players, loot method, dates, size and raids", fr: "Les joueurs d'un core, sa méthode de butin, ses dates, sa taille et ses raids" },
    tools: [
      { key: "coresetup", path: "/core setup", emoji: "➕", label: { en: "New core", fr: "Nouveau core" }, about: { en: "name it, pick its players and its rules", fr: "son nom, ses joueurs et ses règles" } },
      { key: "corelist", path: "/core list", emoji: "📋", label: { en: "All cores", fr: "Tous les cores" }, about: { en: "each core and how many players it has", fr: "chaque core et son nombre de joueurs" } }
    ] },
  { key: "members", emoji: "👥", label: { en: "Members", fr: "Membres" },
    about: { en: "Applications, promotions, unlinked characters, who is away", fr: "Candidatures, promotions, personnages non liés, absents" },
    tools: [
      { key: "applications", path: "/mod application list", emoji: "📨", label: { en: "Applications", fr: "Candidatures" }, about: { en: "who asked to join", fr: "qui demande à entrer" } },
      { key: "promotions", path: "/officer promotion list", emoji: "🎖️", label: { en: "Promotions", fr: "Promotions" }, about: { en: "who is ready for the next rank", fr: "qui est prêt pour le rang suivant" } },
      { key: "unlinked", path: "/officer character unclaimed", emoji: "🔗", label: { en: "Unlinked characters", fr: "Personnages non liés" }, about: { en: "characters seen in game that belong to nobody here", fr: "personnages vus en jeu qui n'appartiennent à personne ici" } },
      { key: "away", path: "/officer reports inactive", emoji: "💤", label: { en: "Not seen lately", fr: "Pas vus récemment" }, about: { en: "members away from the game", fr: "membres absents du jeu" } },
      { key: "dni", path: "/mod dni list", emoji: "🚫", label: { en: "Do not invite", fr: "Ne pas inviter" }, about: { en: "names the guild keeps out", fr: "les noms que la guilde n'invite pas" } }
    ],
    typed: [{ path: "/mod warn", about: { en: "warn a member; also `timeout`, `kick`, `ban`", fr: "avertir un membre; aussi `timeout`, `kick`, `ban`" } }] },
  { key: "points", emoji: "🏆", label: { en: "Points and bank", fr: "Points et banque" },
    about: { en: "Bank requests, stock, EPGP corrections", fr: "Demandes à la banque, stock, corrections EPGP" },
    tools: [
      { key: "bank", path: "/officer bank list", emoji: "🏦", label: { en: "Bank requests", fr: "Demandes à la banque" }, about: { en: "what members asked for", fr: "ce que les membres demandent" } },
      { key: "stock", path: "/officer bank stock", emoji: "📦", label: { en: "Bank stock", fr: "Stock de la banque" }, about: { en: "the minimums you want to keep", fr: "les minimums à garder" } }
    ],
    typed: [
      { path: "/lead award-ep", about: { en: "a raid's EP, approved with a button", fr: "les EP d'un raid, approuvés avec un bouton" } },
      { path: "/lead epgp reverse", about: { en: "undo a point entry", fr: "annuler une entrée de points" } }
    ] },
  { key: "dungeons", emoji: "🏰", label: { en: "Dungeons and sync", fr: "Donjons et synchro" },
    about: { en: "Held runs, stuck uploads, dungeon points", fr: "Runs retenues, envois bloqués, points de donjon" },
    tools: [
      { key: "held", path: "/officer dungeon flagged", emoji: "🔎", label: { en: "Held runs", fr: "Runs retenues" }, about: { en: "unlikely runs that wait for an officer", fr: "runs improbables qui attendent un officier" } },
      { key: "sync", path: "/officer dungeon sync", emoji: "🔄", label: { en: "Sync health", fr: "Santé de la synchro" }, about: { en: "uploads from the game that are stuck", fr: "envois du jeu qui sont bloqués" } },
      { key: "dungeonpoints", path: "/officer dungeon audit", emoji: "📜", label: { en: "Point history", fr: "Historique des points" }, about: { en: "every dungeon point given or taken", fr: "chaque point de donjon donné ou retiré" } }
    ] },
  { key: "server", emoji: "⚙️", label: { en: "Server settings", fr: "Réglages du serveur" },
    about: { en: "Channels, roles, welcome, language, reminders", fr: "Salons, rôles, bienvenue, langue, rappels" },
    tools: [
      { key: "setup", path: "/setup start", emoji: "🛠️", label: { en: "Change settings", fr: "Changer les réglages" }, about: { en: "every setting, step by step; each click is saved", fr: "tous les réglages, étape par étape; chaque clic est enregistré" } },
      { key: "checklist", path: "/setup start", flags: { status: true }, emoji: "✅", label: { en: "What is missing", fr: "Ce qui manque" }, about: { en: "the checklist, with a button to fix each item", fr: "la liste de vérification, avec un bouton pour corriger" } },
      { key: "settings", path: "/config view", emoji: "👁️", label: { en: "See all settings", fr: "Voir tous les réglages" }, about: { en: "what is set now, on one screen", fr: "ce qui est réglé maintenant, sur un seul écran" } },
      { key: "posts", path: "/officer reports posts", emoji: "📣", label: { en: "Automatic posts", fr: "Messages automatiques" }, about: { en: "daily recap, weekly records and new versions, on or off", fr: "bilan quotidien, records de la semaine et nouvelles versions, activés ou non" } }
    ] }
];
export const PANEL_TOOLS: readonly PanelTool[] = PANEL_SUBJECTS.flatMap((subject) => subject.tools);

const panelId = (guildId: string, key: string) => `${OFFICER_PANEL_PREFIX}${guildId}:${key}`;
const rowsOf = (buttons: ButtonBuilder[]) => Array.from({ length: Math.ceil(buttons.length / 3) }, (_, i) => new ActionRowBuilder<ButtonBuilder>().addComponents(buttons.slice(i * 3, i * 3 + 3)));
const GOLD = 0xd4af37;

/** The first screen: one button per subject. */
export function officerPanelMessage(guildId: string, lang: Lang) {
  const embed = new EmbedBuilder().setColor(GOLD).setTitle(lang === "fr" ? "Menu des officiers" : "Officer menu")
    .setDescription([lang === "fr" ? "Que veux-tu faire ? Chaque bouton ouvre un écran que toi seul vois." : "What do you want to do? Each button opens a screen only you can see.", "",
      ...PANEL_SUBJECTS.map((subject) => `${subject.emoji} **${subject.label[lang]}**\n${subject.about[lang]}`)].join("\n"));
  const components = rowsOf(PANEL_SUBJECTS.map((subject) => new ButtonBuilder().setCustomId(panelId(guildId, `go-${subject.key}`))
    .setLabel(subject.label[lang]).setEmoji(subject.emoji).setStyle(ButtonStyle.Secondary)));
  return { content: "", embeds: [embed], components, allowedMentions: { parse: [] as never[] } };
}

export interface PanelChoice { id: string; label: string; description?: string }

/** One subject's screen: its raids or cores to pick from, its buttons, and the way back. */
export function officerSubjectMessage(guildId: string, subject: PanelSubject, lang: Lang, choices: readonly PanelChoice[] = []) {
  const colon = lang === "fr" ? " :" : ":";
  const recruit = { emoji: "📣", label: { en: "Recruit", fr: "Recruter" }, about: { en: "prepares the post, shows you a preview, then posts it", fr: "prépare le message, te montre l'aperçu, puis le publie" } } as const;
  const lines = [...subject.tools, ...(subject.recruit ? [recruit] : [])].map((tool) => `${tool.emoji} **${tool.label[lang]}**${colon} ${tool.about[lang]}`);
  const pickLine = subject.pick === "raid"
    ? (choices.length ? (lang === "fr" ? "**Choisis un raid** pour ouvrir son menu : détails, verrou, annulation, inscriptions, recrutement." : "**Pick a raid** to open its menu: details, lock, cancel, signups, recruiting.") : (lang === "fr" ? "Aucun raid à venir." : "No upcoming raid."))
    : subject.pick === "core"
      ? (choices.length ? (lang === "fr" ? "**Choisis un core** pour ouvrir son menu : joueurs, butin, dates, taille, raids." : "**Pick a core** to open its menu: players, loot, dates, size, raids.") : (lang === "fr" ? "Aucun core pour l'instant." : "No core yet."))
      : null;
  const typed = (subject.typed ?? []).map((entry) => `\`${entry.path}\`${colon} ${entry.about[lang]}`);
  const embed = new EmbedBuilder().setColor(GOLD).setTitle(`${subject.emoji} ${subject.label[lang]}`)
    .setDescription([...(pickLine ? [pickLine, ""] : []), ...lines, ...(typed.length ? ["", lang === "fr" ? "**À taper**" : "**To type**", ...typed] : [])].join("\n"));
  const buttons = subject.tools.map((tool) => new ButtonBuilder().setCustomId(panelId(guildId, tool.key)).setLabel(tool.label[lang]).setEmoji(tool.emoji).setStyle(ButtonStyle.Secondary));
  if (subject.recruit) buttons.push(new ButtonBuilder().setCustomId(recruitId(guildId)).setLabel(recruit.label[lang]).setEmoji(recruit.emoji).setStyle(ButtonStyle.Primary));
  const components: ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[] = [];
  if (subject.pick && choices.length) components.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(panelId(guildId, `pick-${subject.pick}`))
    .setPlaceholder(subject.pick === "raid" ? (lang === "fr" ? "Choisis un raid" : "Pick a raid") : (lang === "fr" ? "Choisis un core" : "Pick a core"))
    .addOptions(choices.slice(0, 25).map((choice) => ({ label: choice.label.slice(0, 100) || "?", value: choice.id, ...(choice.description ? { description: choice.description.slice(0, 100) } : {}) })))));
  components.push(...rowsOf(buttons), new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(panelId(guildId, "home"))
    .setLabel(lang === "fr" ? "Menu des officiers" : "Officer menu").setEmoji("↩️").setStyle(ButtonStyle.Secondary)));
  return { content: "", embeds: [embed], components, allowedMentions: { parse: [] as never[] } };
}

/** The raids still to come (a cancelled one can be reopened), or the cores in use, for the list at the top of a subject. */
async function panelChoices(db: typeof prisma, guildId: string, pick: PanelSubject["pick"], lang: Lang): Promise<PanelChoice[]> {
  if (pick === "raid") {
    const timezone = (await guildService.getSettings(guildId))?.timezone ?? "America/Toronto";
    const raids = await db.raid.findMany({ where: { guildId, isTest: false, status: { in: ["PLANNED", "CANCELLED"] }, scheduledAt: { gte: new Date(Date.now() - 12 * 3_600_000) } }, orderBy: { scheduledAt: "asc" }, take: 25,
      select: { id: true, title: true, status: true, scheduledAt: true, core: { select: { name: true } } } });
    return raids.map((raid) => ({ id: raid.id, label: raid.title, description: [formatRaidTime(raid.scheduledAt, timezone, lang), raid.core?.name, raid.status === "CANCELLED" ? (lang === "fr" ? "annulé" : "cancelled") : null].filter(Boolean).join(" · ") }));
  }
  if (pick === "core") return (await db.raidCore.findMany({ where: { guildId, archivedAt: null }, orderBy: { name: "asc" }, take: 25, select: { id: true, name: true, schedule: true } }))
    .map((core) => ({ id: core.id, label: core.name, ...(core.schedule ? { description: core.schedule } : {}) }));
  return [];
}

export async function executeOfficerPanel(interaction: ChatInputCommandInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context) return;
  const lang = asLang((await guildService.getSettings(context.guildId))?.language);
  if (!interaction.member || !hasPermission(interaction.member as GuildMember, "officer")) {
    await interaction.reply({ content: lang === "fr" ? "Seuls les officiers et le maître de guilde peuvent utiliser ces outils." : "Only Officers and Guild Masters can use these tools.", flags: MessageFlags.Ephemeral });
    return;
  }
  const message = officerPanelMessage(context.guildId, lang);
  if (!interaction.options.getBoolean("post")) {
    await interaction.reply({ ...message, flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const channel = interaction.channel;
  const posted = channel && "send" in channel ? await channel.send(message).then(() => true, () => false) : false;
  await interaction.editReply({ content: posted
    ? (lang === "fr" ? "Panneau publié. Seuls les officiers peuvent utiliser ses boutons." : "Panel posted. Only officers can use its buttons.")
    : (lang === "fr" ? "Je ne peux pas écrire dans ce salon." : "I can't post in this channel.") });
}

/** The button seen as the command it stands for: that subcommand, with nothing typed but the given switches. */
export function asCommand(button: ButtonInteraction, command: string, sub: string, group: string | null = null, flags: Record<string, boolean> = {}): ChatInputCommandInteraction {
  const none = () => null;
  const options = {
    getSubcommand: () => sub, getSubcommandGroup: () => group, get: none, getString: none, getInteger: none, getNumber: none,
    getBoolean: (name: string) => flags[name] ?? null, getUser: none, getMember: none, getChannel: none, getRole: none, getAttachment: none
  };
  return seenAs<object>(button, { commandName: command, options }) as unknown as ChatInputCommandInteraction;
}

/** The same interaction with some properties replaced. */
function seenAs<T extends object>(target: T, changes: Record<string, unknown>): T {
  return new Proxy(target, {
    get(real, property) {
      if (typeof property === "string" && property in changes) return changes[property];
      const value = Reflect.get(real, property, real) as unknown;
      return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(real) : value;
    }
  });
}

/** Any step of "Recruit for a core" (its buttons, menus and form). */
export const isCoreRecruitId = (customId: string) => customId.startsWith(OFFICER_PANEL_PREFIX) && customId.split(":")[2] === "recruit";

/** The handler behind a tool's command, found the way a typed command finds it. */
export async function panelCommand(tool: PanelTool): Promise<{ run: Handler; view(button: ButtonInteraction): ChatInputCommandInteraction }> {
  // Loaded on the click: these files import the whole command list, which holds this one.
  const [{ commands }, { legacyView, resolveCommand }] = await Promise.all([import("./index.js"), import("./router.js")]);
  const [command, ...rest] = tool.path.slice(1).split(" ") as [string, ...string[]];
  const sub = rest.at(-1)!, group = rest.length > 1 ? rest[0]! : null;
  const view = (button: ButtonInteraction) => asCommand(button, command, sub, group, tool.flags);
  const found = resolveCommand(commands, view({} as ButtonInteraction));
  const run = found.handler
    ?? (found.legacy === "setup" ? (await import("./setup.js")).executeSetup : found.legacy === "config" ? (await import("./settings.js")).executeConfig
      : found.legacy === "core" ? (await import("./core.js")).executeCore : undefined);
  if (!run) throw new Error(`No handler for ${tool.path}`);
  return { run, view: (button) => found.merged ? legacyView(view(button), found.legacy, found.sub) : view(button) };
}

export interface PanelDeps { db: typeof prisma; command: typeof panelCommand; open(interaction: ButtonInteraction): Promise<void> }
const defaultPanelDeps: PanelDeps = { db: prisma, command: panelCommand, open: (interaction) => handleOfficerButton(interaction) };

export async function handleOfficerPanel(interaction: ButtonInteraction | StringSelectMenuInteraction, deps: PanelDeps = defaultPanelDeps): Promise<void> {
  const [, guildId = "", key = ""] = interaction.customId.split(":");
  // The menu may be in a channel anyone can read, so the role is checked here before the command checks it again.
  if (!officerAccess(interaction)) {
    await interaction.reply({ content: "Only Officers and Guild Masters can use these tools. / Réservé aux officiers et au maître de guilde.", flags: MessageFlags.Ephemeral });
    return;
  }
  if (interaction.isStringSelectMenu()) {
    const kind = key === "pick-raid" ? "raid" : key === "pick-core" ? "core" : null;
    if (kind && interaction.values[0]) await deps.open(seenAs(interaction as unknown as ButtonInteraction, { customId: officerId(kind, interaction.values[0], "menu") }));
    return;
  }
  const tool = PANEL_TOOLS.find((entry) => entry.key === key);
  if (tool) {
    const { run, view } = await deps.command(tool);
    await run(view(interaction));
    return;
  }
  if (await handlePostSwitch(interaction, guildId, key)) return;
  const subject = PANEL_SUBJECTS.find((entry) => key === `go-${entry.key}`);
  if (!subject && key !== "home") return;
  // A posted menu stays as it is for everyone: its screens open privately. Inside a private one they replace each other.
  const own = interaction.message.flags.has(MessageFlags.Ephemeral);
  if (own) await interaction.deferUpdate(); else await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const lang = asLang((await guildService.getSettings(guildId))?.language);
  await interaction.editReply(subject ? officerSubjectMessage(guildId, subject, lang, await panelChoices(deps.db, guildId, subject.pick, lang)) : officerPanelMessage(guildId, lang));
}
