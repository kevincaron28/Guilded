import { BRAND } from "./brand.js";
import type { Lang } from "./i18n.js";

// Names and topics of the channels and categories /setup creates, in English and French, so
// a French guild gets a French server. The bot recognizes both spellings (for example when
// tidying channels it made earlier), so switching language later never strands a channel.

export type ChannelField = "pugChannelId" | "notifyChannelId" | "raidSignupChannelId" | "raidLogChannelId" | "logChannelId"
  | "dungeonLeaderboardChannelId" | "dungeonSignupChannelId" | "dungeonChannelId"
  | "lootChannelId" | "craftChannelId" | "craftOrdersChannelId" | "craftArchiveChannelId" | "craftLadderChannelId" | "readinessChannelId" | "coreChannelId" | "applicationChannelId" | "attendanceChannelId" | "guideChannelId" | "answerChannelId" | "weeklyReportChannelId" | "inviteChannelId"
  | "goldCandleChannelId";

// Access: "open" everyone talks; "readonly" everyone reads, only the bot and
// leadership post (signup channels are read-only too: people use the buttons);
// "officers" hidden from everyone but Guild Master/Officer; "leaders" hidden
// from everyone but the leadership roles; "board" the craft board forum.
export type Access = "open" | "readonly" | "pinned" | "officers" | "leaders" | "board";
// Québec Gold's layout (owner, 11 December 2026): WoW info, WoW chat (sign-ups and the group finder), WoW voice and one
// leaderboards category for every board. "raid" is the WoW chat category and "dungeon" is no longer used by new channels;
// both keep their old names so servers set up earlier keep their categories.
export type CategoryKey = "guild" | "info" | "raid" | "voice" | "boards" | "dungeon" | "craft" | "officers";

export const CATEGORY_NAMES: Record<Lang, Record<CategoryKey, string>> = {
  en: { guild: "⚜️ Guilded", info: "⚔️ World of Warcraft Forever", raid: "💬 WoW Chat", voice: "🔊 WoW Voice", boards: "📊 Leaderboards", dungeon: "🏰 Dungeons", craft: "🔨 Crafting", officers: "🔒 Officers" },
  fr: { guild: "⚜️ Guilded", info: "⚔️ World of Warcraft Forever", raid: "💬 Chat WoW", voice: "🔊 Vocal WoW", boards: "📊 Classements", dungeon: "🏰 Donjons", craft: "🔨 Artisanat", officers: "🔒 Officiers" }
};

export interface ChannelSpec { name: string; topic: string; access: Access; category: CategoryKey; forum?: boolean }

export const COMMUNITY_CATEGORY_NAMES: Record<Lang, string> = { en: "Community", fr: "Communauté" };
export const COMMUNITY_CHANNEL_SPECS: Record<Lang, Record<"activities" | "standings" | "chat" | "honors" | "admin", Pick<ChannelSpec, "name" | "topic" | "access">>> = {
  en: {
    activities: { name: "activities", topic: "Start here: daily dice, current activities, personal points and helper recognition. Use the pinned buttons. Organizer templates: /community hub.", access: "readonly" },
    standings: { name: "🏆・leaderboard", topic: "The community podium. Click for your points, daily dice, full rankings and previous seasons. Earned score and spendable balance are separate.", access: "readonly" },
    chat: { name: "community-chat", topic: "Community chat for everyone, across all games.", access: "open" },
    honors: { name: "🏅・hall-of-fame", topic: "Every Monday: the MVP of the week and a recap of the guild's week. At each month's end: the top 3 of the community podium.", access: "readonly" },
    admin: { name: "discord-admin", topic: "For the Discord community officers, not the WoW guild officers (their channels are in the Officers category). Helper nominations and other community reviews land here.", access: "officers" }
  },
  fr: {
    activities: { name: "activités", topic: "À toi de jouer : dé quotidien, activités, points et entraide. Utilise les boutons du panneau épinglé. Modèles organisateurs : /community hub.", access: "readonly" },
    standings: { name: "🏆・leaderboard", topic: "Le podium de la gang. Clique pour tes points, ton dé, le classement complet et les anciennes saisons. Score gagné et solde disponible restent distincts.", access: "readonly" },
    chat: { name: "chat-communauté", topic: "Clavardage de la gang, pour tout le monde, tous jeux confondus.", access: "open" },
    honors: { name: "🏅・palmarès", topic: "Chaque lundi : le MVP de la semaine et le résumé de la semaine de la guilde. À la fin du mois : le top 3 du podium de la gang.", access: "readonly" },
    admin: { name: "admin-discord", topic: "Pour les officiers de la communauté Discord, pas ceux de la guilde WoW (leurs salons sont dans la catégorie Officiers). Les nominations d’entraide et autres validations communautaires arrivent ici.", access: "officers" }
  }
};

// Spellings used before the October 2026 accent fix; existing servers keep these channels.
const LEGACY_COMMUNITY_CHANNEL_NAMES: Record<keyof (typeof COMMUNITY_CHANNEL_SPECS)["en"], string[]> = {
  activities: ["activites"], standings: [], chat: ["chat-communaute"], honors: ["🏅・palmares"], admin: ["admin", "administration"]
};
// Every name a server's existing community channel may have, so setup reuses it instead of duplicating it.
export const communityChannelNames = (key: keyof (typeof COMMUNITY_CHANNEL_SPECS)["en"]): string[] =>
  [COMMUNITY_CHANNEL_SPECS.en[key].name, COMMUNITY_CHANNEL_SPECS.fr[key].name, ...LEGACY_COMMUNITY_CHANNEL_NAMES[key]];

const ACCESS: Record<ChannelField, { access: Access; category: CategoryKey; forum?: boolean }> = {
  pugChannelId: { access: "readonly", category: "raid" },
  notifyChannelId: { access: "readonly", category: "guild" },
  weeklyReportChannelId: { access: "readonly", category: "boards" },
  raidSignupChannelId: { access: "readonly", category: "raid" },
  coreChannelId: { access: "readonly", category: "raid" },
  raidLogChannelId: { access: "readonly", category: "boards" },
  lootChannelId: { access: "readonly", category: "boards" },
  dungeonSignupChannelId: { access: "pinned", category: "raid" },
  dungeonLeaderboardChannelId: { access: "readonly", category: "boards" },
  dungeonChannelId: { access: "readonly", category: "boards" },
  craftChannelId: { access: "board", category: "craft", forum: true },
  // 9.1 (owner, 7 November 2026): the open requests at a glance, and the finished ones.
  craftOrdersChannelId: { access: "readonly", category: "craft" },
  craftArchiveChannelId: { access: "readonly", category: "craft" },
  craftLadderChannelId: { access: "readonly", category: "craft" },
  logChannelId: { access: "officers", category: "officers" },
  readinessChannelId: { access: "leaders", category: "officers" },
  applicationChannelId: { access: "officers", category: "officers" },
  attendanceChannelId: { access: "officers", category: "officers" },
  answerChannelId: { access: "open", category: "guild" },
  guideChannelId: { access: "pinned", category: "guild" },
  // WoW info category (roadmap 16, Québec Gold layout): members who want in the guild are WoW players.
  inviteChannelId: { access: "open", category: "info" },
  // Optional (7 December 2026): GoldCandle's auction house recaps, created only from /setup's GoldCandle screen.
  goldCandleChannelId: { access: "readonly", category: "craft" }
};

const TEXT: Record<Lang, Record<ChannelField, { name: string; topic: string }>> = {
  en: {
    pugChannelId: { name: "open-raids", topic: "Open raid spots from other Guilded guilds. Join the host Discord and use its signup post. /raid pug board" },
    weeklyReportChannelId: { name: "wow-weekly-report", topic: "WoW weekly report: raids, loot and dungeons; each core keeps its own loot rules" },
    answerChannelId: { name: "bot-faq", topic: "Talk to Guilded: bot help, WoW addon installation and companion setup, for all members" },
    notifyChannelId: { name: `${BRAND.channelPrefix}-announcements`, topic: `WoW raid reminders and automatic announcements from ${BRAND.name}` },
    raidSignupChannelId: { name: "raid-signups", topic: "Raid signups: use the buttons under each raid post" },
    coreChannelId: { name: "raid-roster", topic: "Raid core rosters: core members get signup priority" },
    raidLogChannelId: { name: "raid-logs", topic: "Raid summaries and Warcraft Logs, posted after each raid" },
    lootChannelId: { name: "loot-log", topic: "Loot awards and EP/GP changes" },
    dungeonSignupChannelId: { name: "group-finder", topic: "Dungeon, leveling and PvP groups: post with the pinned button (dungeon, battleground, arena or world PvP); join as tank, healer or DPS" },
    dungeonLeaderboardChannelId: { name: "dungeon-leaderboard", topic: "Dungeon challenge standings, updated automatically" },
    dungeonChannelId: { name: "dungeon-runs", topic: "Completed dungeon runs and new records" },
    craftChannelId: { name: "craft-board", topic: "Craft requests: press Request a craft in the pinned post. Crafters filter by profession tag and press I'll craft it." },
    craftOrdersChannelId: { name: "craft-orders", topic: "Open craft requests at a glance, one line each, updated when a crafter takes or finishes one. Ask on the craft board." },
    craftArchiveChannelId: { name: "craft-archive", topic: "Finished and cancelled craft requests." },
    craftLadderChannelId: { name: "top-crafters", topic: "The guild's top crafters: one point per finished craft, updated after each one." },
    logChannelId: { name: "officer-log", topic: "WoW officer log: joins, moderation, bank and craft requests (Discord community reviews go to the Discord admin channel)" },
    readinessChannelId: { name: "raid-readiness", topic: "Who is ready for raid night: gear and consumable checks (officers and raid leaders only)" },
    attendanceChannelId: { name: "raid-attendance", topic: "Who was present, late, benched or absent at each raid (officers only), posted with the raid report" },
    applicationChannelId: { name: "raid-applications", topic: "New recruitment applications (officers only): decide on each card, or use /mod application list|view|approve|reject|trial" },
    guideChannelId: { name: `${BRAND.channelPrefix}-guide`, topic: "How Guilded works, and what's new when it updates" },
    inviteChannelId: { name: "guild-invites", topic: "To join the guild or link your character: write your full character name here (first and last name, for example Lebowski Holyroller). An officer invites you in game if needed, and the bot adds a ✅ and links the character to you." },
    goldCandleChannelId: { name: "goldcandle-market", topic: "GoldCandle: daily, weekly and monthly WoW Forever auction house recaps. Prices and alerts: /craft market. App: https://kcaron.top/goldcandle/ · Android: https://play.google.com/store/apps/details?id=top.kcaron.goldline" }
  },
  fr: {
    pugChannelId: { name: "raids-ouverts", topic: "Places de raid des autres guildes Guilded. Rejoins le Discord hôte et utilise son inscription. /raid pug board" },
    weeklyReportChannelId: { name: "bilan-hebdo-wow", topic: "Bilan de la semaine WoW : raids, butin et donjons; chaque core garde ses propres règles de butin" },
    answerChannelId: { name: "bot-faq", topic: "Jase avec Guilded : aide du bot, installation de l’addon WoW et du compagnon, pour toute la gang" },
    notifyChannelId: { name: `${BRAND.channelPrefix}-annonces`, topic: `Rappels de raid et annonces automatiques WoW de ${BRAND.name}` },
    raidSignupChannelId: { name: "inscriptions-raid", topic: "Inscriptions aux raids : utilise les boutons sous chaque annonce de raid" },
    coreChannelId: { name: "cores-de-raid", topic: "Compositions des cores de raid : les membres du core ont la priorité aux inscriptions" },
    raidLogChannelId: { name: "rapports-raid", topic: "Résumés de raid et Warcraft Logs, publiés après chaque raid" },
    lootChannelId: { name: "butin", topic: "Butin attribué et changements d'EP/GP" },
    dungeonSignupChannelId: { name: "recherche-de-groupe", topic: "Groupes de donjon, de leveling et de PvP : publie avec le bouton épinglé, rejoins comme tank, heal ou DPS" },
    dungeonLeaderboardChannelId: { name: "classement-donjons", topic: "Classement du défi des donjons, mis à jour automatiquement" },
    dungeonChannelId: { name: "donjons-termines", topic: "Donjons terminés et nouveaux records" },
    craftChannelId: { name: "tableau-artisanat", topic: "Demandes d'artisanat : appuie sur Demander un craft dans le message épinglé. Les artisans filtrent par métier et appuient sur Je le fabrique." },
    craftOrdersChannelId: { name: "commandes-artisanat", topic: "Les demandes d'artisanat ouvertes d'un coup d'œil, une ligne chacune, mises à jour quand un artisan en prend ou en termine une. Demande sur le tableau d'artisanat." },
    craftArchiveChannelId: { name: "archive-artisanat", topic: "Demandes d'artisanat terminées et annulées." },
    craftLadderChannelId: { name: "meilleurs-artisans", topic: "Les meilleurs artisans de la guilde : un point par commande terminée, mis à jour après chacune." },
    logChannelId: { name: "journal-officiers", topic: "Journal des officiers WoW : arrivées, modération, banque et demandes d'artisanat (les validations de la communauté Discord vont au salon admin Discord)" },
    readinessChannelId: { name: "preparation-raid", topic: "Qui est prêt pour la soirée de raid : équipement et consommables (officiers et chefs de raid seulement)" },
    attendanceChannelId: { name: "presences-raid", topic: "Présents, retards, banc et absents de chaque raid (officiers seulement), publié avec le rapport de raid" },
    applicationChannelId: { name: "candidatures-raid", topic: "Nouvelles candidatures de recrutement (officiers seulement) : décide sur chaque carte, ou utilise /mod application list|view|approve|reject|trial" },
    guideChannelId: { name: `${BRAND.channelPrefix}-guide`, topic: "Commence ici : utiliser Guilded, installer l’addon WoW et connecter le compagnon" },
    inviteChannelId: { name: "invitation-guilde", topic: "Pour joindre la guilde ou lier ton personnage : écris ici le nom complet de ton personnage (prénom et nom, par exemple Lebowski Holyroller). Un officier t'invite en jeu au besoin, le bot ajoute un ✅ et lie le personnage à ton compte." },
    goldCandleChannelId: { name: "goldcandle-marché", topic: "GoldCandle : récaps quotidiens, hebdos et mensuels des prix de l'HV de WoW Forever. Prix et alertes : /craft market. Appli : https://kcaron.top/fr/goldcandle/ · Android : https://play.google.com/store/apps/details?id=top.kcaron.goldline" }
  }
};

export function channelSpec(field: ChannelField, lang: Lang): ChannelSpec {
  return { ...ACCESS[field], ...TEXT[lang][field] };
}

// Every name the bot has ever given this channel (either language).
// Names used by earlier versions still count (the group finder was "dungeon-signups").
const LEGACY_NAMES: Partial<Record<ChannelField, string[]>> = { guideChannelId: [`${BRAND.channelPrefix}-addon`], raidSignupChannelId: ["raid-inscription", "raid-inscriptions"], dungeonSignupChannelId: ["dungeon-signups", "inscriptions-donjon"] };
/** Every channel field /setup knows (the guard test checks member-facing text against their names). */
export const CHANNEL_FIELDS = Object.keys(TEXT.en) as ChannelField[];
export const channelNames = (field: ChannelField): string[] => [TEXT.en[field].name, TEXT.fr[field].name, ...(LEGACY_NAMES[field] ?? [])];
export const categoryNames = (key: CategoryKey): string[] => [...new Set([
  CATEGORY_NAMES.en[key], CATEGORY_NAMES.fr[key], ...(key === "guild" ? ["⚜️ Guild", "⚜️ Guilde"] : key === "raid" ? ["⚔️ Raiding", "⚔️ Raids WoW", "⚔️ Raids"]
    // Names used before Québec Gold's emoji (12 December 2026): servers set up on 11-12 December keep these categories.
    : key === "info" ? ["🛡️ World of Warcraft Forever"] : key === "boards" ? ["🏆 Leaderboards", "🏆 Classements"] : [])
])];

// These channels are part of setup/reset even when an administrator renames them.
export const RESET_REQUIRED_CHANNELS: ChannelField[] = ["raidSignupChannelId", "guideChannelId", "answerChannelId"];

// Recover known leftovers after an older reset erased their saved IDs. Restrict
// recovery to text channels in Guilded's categories, never similarly named user channels.
export function isSetupLeftover(field: ChannelField, name: string, parentName: string | undefined): boolean {
  return RESET_REQUIRED_CHANNELS.includes(field) && channelNames(field).includes(name)
    && parentName !== undefined && [...categoryNames(channelSpec(field, "en").category), "⚜️ Guilded"].includes(parentName);
}

// Optional module: deliberately excluded from ALL_CHANNELS and normal setup/reset.
export const BG_SETUP_NAMES = {
  en: { category: "🏴 Battlegrounds", groups: "battleground-groups", results: "battleground-results", stats: "battleground-statistics" },
  fr: { category: "🏴 Champs de bataille", groups: "groupes-jcj", results: "resultats-jcj", stats: "statistiques-jcj" }
} as const;

// 8.5 track B2: the PvP category `/setup` creates when an officer switches the PvP module on. New channels use these names;
// channels already named like BG_SETUP_NAMES (or saved in the settings) are adopted instead of duplicated. `stats` is the
// battleground ladder channel (it also holds the statistics panel); `duels` is the separate duel ladder channel. The two
// ladders never share a channel or points. `legacyStats` are earlier 8.5 names that are still adopted.
export const PVP_SETUP_NAMES = {
  en: { category: "⚔️ PvP", groups: "pvp-groups", results: "pvp-results", stats: "bg-ladder", duels: "duel-ladder", legacyStats: "pvp-ladder" },
  fr: { category: "⚔️ JcJ", groups: "groupes-pvp", results: "resultats-jcj", stats: "statistiques-jcj", duels: "classement-duels", legacyStats: "classement-pvp" }
} as const;

// The plain WoW channels the one-click setup adds (Québec Gold's layout, owner 11 December 2026, trimmed to Québec Gold's
// 20-22 December merges): no bot posts in them, they are where the guild talks. Each is skipped when the server already has a
// channel of that name in either language (emoji ignored). No longer made, because Québec Gold archived or deleted them:
// wow-info (merged into wow-rules), raid-chat (raid cards go to the hall of fame), wow-leveling, wow-help, wow-pvp (PvP groups
// are in the group finder) and the Raid 2 / Dungeon 3 voice channels (the bot opens its own raid and group voice channels).
export interface HubChannel { key: "info" | "raid" | "voice"; access: "open" | "readonly" | "officers"; voice?: boolean; en: string; fr: string; topic?: { en: string; fr: string } }
export const WOW_HUB_CHANNELS: HubChannel[] = [
  { key: "info", access: "readonly", en: "wow-announcements", fr: "wow-annonces", topic: { en: "Guild announcements from the officers.", fr: "Annonces de la guilde par les officiers." } },
  { key: "info", access: "readonly", en: "wow-rules", fr: "wow-règles", topic: { en: "Guild rules and the guild in short: raid nights, loot rules and who to ask. Read them before your first raid.", fr: "Les règles et la guilde en bref : soirées de raid, règles de butin et à qui demander. Lis-les avant ton premier raid." } },
  { key: "info", access: "readonly", en: "wow-patch-notes", fr: "wow-patch-notes", topic: { en: "WoW Forever patch notes and hotfixes.", fr: "Notes de mise à jour et correctifs de WoW Forever." } },
  { key: "raid", access: "open", en: "wow-chat", fr: "chat-wow" },
  { key: "raid", access: "open", en: "guild-chat", fr: "chat-guilde" },
  { key: "raid", access: "open", en: "wow-media", fr: "wow-multimédia" },
  { key: "voice", access: "open", voice: true, en: "Guild WoW", fr: "Guilde WoW" },
  { key: "voice", access: "open", voice: true, en: "Raid 1", fr: "Raid 1" },
  { key: "voice", access: "open", voice: true, en: "Dungeon 1", fr: "Donjons 1" },
  { key: "voice", access: "open", voice: true, en: "Dungeon 2", fr: "Donjons 2" },
  { key: "voice", access: "open", voice: true, en: "PvP", fr: "PvP" },
  { key: "voice", access: "officers", voice: true, en: "Officers WoW", fr: "Officier WoW" }
];
/** Hub channels setup made before Québec Gold's December merges. Never made again; kept so the channel order still places them. */
export const RETIRED_HUB_CHANNELS: HubChannel[] = [
  { key: "info", access: "readonly", en: "wow-info", fr: "infos-wow" },
  { key: "raid", access: "open", en: "raid-chat", fr: "chat-raids" },
  { key: "raid", access: "open", en: "wow-leveling", fr: "wow-leveling" },
  { key: "raid", access: "open", en: "wow-help", fr: "wow-question-aide" },
  { key: "raid", access: "open", en: "wow-pvp", fr: "wow-pvp" },
  { key: "voice", access: "open", voice: true, en: "Raid 2", fr: "Raid 2" },
  { key: "voice", access: "open", voice: true, en: "Dungeon 3", fr: "Donjons 3" }
];
/** A channel name without emoji, separators or case, so "📢・wow-annonces" matches "wow-annonces". */
export const looseChannelName = (name: string): string => name.toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}]+/gu, "");
