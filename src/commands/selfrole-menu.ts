import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  PermissionFlagsBits,
  RoleSelectMenuBuilder,
  StringSelectMenuBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Guild,
  type GuildMember,
  type Role,
  type RoleSelectMenuInteraction,
  type StringSelectMenuInteraction
} from "discord.js";
import { hasPermission } from "../permissions.js";
import { applyOnboarding, guildedPrompts, onboardingAvailable, type SlotChoice } from "../services/discord-onboarding.js";
import { selfRoleProblem } from "../services/selfrole.js";
import { classColor } from "../services/score-card.js";
import { localClassName } from "../services/character-display.js";
import { CLASSES } from "../wow-data.js";
import { currentEdition } from "../services/edition-context.js";
import { editionClass } from "../services/edition-facts.js";
import type { Lang } from "../i18n.js";

// Class and raid role menus (audit 3 Dec 2026, item 7 "medium"): one officer-posted message with two select
// menus; members pick their class and raid role and the bot gives the matching Discord roles. Each menu
// option's value is "slot:roleId", so the posted message itself holds the role choice: no table, and an
// officer changes a slot's role with the "Choose roles" button (the panel is edited in place). Posting
// finds roles by their English or French name and creates the missing ones (no permissions, class colour).
// Deleting the message turns the panel off; a member who picks nothing has no class or raid role.

export const SELF_MENU_PREFIX = "selfmenu:";
const CLASS_MENU = `${SELF_MENU_PREFIX}class`;
const RAID_MENU = `${SELF_MENU_PREFIX}raid`;
const EDIT_BUTTON = `${SELF_MENU_PREFIX}edit`;
const ONBOARD_BUTTON = `${SELF_MENU_PREFIX}onboard`;
const ONBOARD_ADD = `${SELF_MENU_PREFIX}onboard-add:`;
const ONBOARD_REMOVE = `${SELF_MENU_PREFIX}onboard-remove`;
const SLOT_PICK = `${SELF_MENU_PREFIX}slot:`;
const ROLE_PICK = `${SELF_MENU_PREFIX}role:`;

type Slot = { key: string; kind: "class" | "raid"; en: string; fr: string; color?: string; aliases?: string[] };
/** Every class of every WoW version, so a posted panel always reads back; a guild is only offered its own version's. */
export const CLASS_SLOTS: Slot[] = CLASSES.map(name => ({ key: name.toLowerCase(), kind: "class", en: name, fr: localClassName(name, "fr"), color: classColor(name) }));
export const RAID_SLOTS: Slot[] = [
  { key: "tank", kind: "raid", en: "Tank", fr: "Tank" },
  // French players say "Heal" (owner, 7 Dec 2026); a server that already has the older "Soigneur" role keeps it.
  { key: "healer", kind: "raid", en: "Healer", fr: "Heal", aliases: ["Soigneur", "Heals"] },
  { key: "dps", kind: "raid", en: "DPS", fr: "DPS" }
];
const ALL_SLOTS = [...CLASS_SLOTS, ...RAID_SLOTS];
/** What a panel offers: the classes of the guild's WoW version, then the raid roles. A posted panel's own classes tell its version,
 *  because its buttons belong to the whole Discord server and not to one in-game guild. */
export function offeredSlots(onPanel?: Map<string, string>): Slot[] {
  const has = (...keys: string[]) => keys.some(key => onPanel?.has(key));
  const edition = has("demon hunter", "evoker") ? "retail" : has("death knight", "monk") ? "classic-mists" : currentEdition();
  return ALL_SLOTS.filter(slot => slot.kind === "raid" || editionClass(slot.en, edition));
}
const slotByKey = (key: string) => ALL_SLOTS.find(slot => slot.key === key);
// The most raid roles one member can hold from the menu (a druid can tank and heal); one main class.
const RAID_MAX = RAID_SLOTS.length;

const COPY = {
  en: {
    intro: "Pick your class and raid role below. Pick again to change; clear a menu to remove the role.",
    classMenu: "Your class",
    raidMenu: "Your raid role(s)",
    edit: "Choose roles (officers)",
    officers: "Only officers can change which roles this panel gives.",
    pickSlot: "Which menu entry should use another role?",
    pickRole: "Pick the Discord role for",
    saved: "Saved: this entry now gives",
    gone: "That panel no longer exists.",
    now: "Your roles from this panel:",
    none: "You no longer have a role from this menu.",
    skipped: "Not changed (role missing, unsafe or above my role):",
    unsafe: "That role cannot be self-assigned (moderation permissions, bot role, authority role, or above my role).",
    posted: "Class and raid role panel posted.",
    created: "Created:",
    used: "Using existing:",
    left: "Left out (unsafe, above my role, or could not be created):",
    noRoles: "No role could be used or created. Check that I have Manage Roles.",
    onboard: "Discord onboarding (officers)",
    onboardOfficers: "Only officers with Manage Server can change the server's onboarding.",
    onboardNone: "This server does not have Discord's Community feature, so it has no onboarding.",
    onboardAsk: "Add this panel's class and raid role choices as two questions in Discord's server onboarding? New members pick them while joining and get the same roles. Only these two questions change: your other questions, channels and the on/off switch stay as they are.",
    onboardAdd: "Add the questions",
    onboardRemove: "Remove them",
    onboardAdded: "Done: the two questions are in your server onboarding. If onboarding is off, switch it on in Server Settings > Onboarding.",
    onboardRemoved: "Done: the two questions are removed from your server onboarding.",
    onboardRefused: "Discord refused the change. I need Manage Server and Manage Roles, and Discord's own onboarding requirements must be met (Server Settings > Onboarding).",
    onboardNoRoles: "This panel has no usable role to offer."
  },
  fr: {
    intro: "Choisis ta classe et ton rôle de raid ci-dessous. Choisis à nouveau pour changer; vide un menu pour retirer le rôle.",
    classMenu: "Ta classe",
    raidMenu: "Ton ou tes rôles de raid",
    edit: "Choisir les rôles (officiers)",
    officers: "Seuls les officiers peuvent changer les rôles donnés par ce panneau.",
    pickSlot: "Quelle entrée du menu doit utiliser un autre rôle?",
    pickRole: "Choisis le rôle Discord pour",
    saved: "Enregistré : cette entrée donne maintenant",
    gone: "Ce panneau n'existe plus.",
    now: "Tes rôles de ce panneau :",
    none: "Tu n'as plus de rôle de ce menu.",
    skipped: "Non modifié (rôle absent, risqué ou au-dessus du mien) :",
    unsafe: "Ce rôle ne peut pas être attribué librement (permissions de modération, rôle de bot, rôle d'autorité ou au-dessus du mien).",
    posted: "Panneau de classe et de rôle de raid publié.",
    created: "Créés :",
    used: "Existants utilisés :",
    left: "Laissés de côté (risqués, au-dessus de mon rôle ou impossibles à créer) :",
    noRoles: "Aucun rôle n'a pu être utilisé ni créé. Vérifie que j'ai la permission Gérer les rôles.",
    onboard: "Accueil Discord (officiers)",
    onboardOfficers: "Seuls les officiers avec « Gérer le serveur » peuvent changer l'accueil du serveur.",
    onboardNone: "Ce serveur n'a pas la fonction Communauté de Discord, donc pas d'accueil.",
    onboardAsk: "Ajouter les choix de classe et de rôle de raid de ce panneau comme deux questions dans l'accueil du serveur Discord? Les nouveaux membres les choisissent en arrivant et reçoivent les mêmes rôles. Seules ces deux questions changent : tes autres questions, salons et l'interrupteur restent tels quels.",
    onboardAdd: "Ajouter les questions",
    onboardRemove: "Les retirer",
    onboardAdded: "C'est fait : les deux questions sont dans l'accueil de ton serveur. Si l'accueil est désactivé, active-le dans Paramètres du serveur > Accueil.",
    onboardRemoved: "C'est fait : les deux questions sont retirées de l'accueil de ton serveur.",
    onboardRefused: "Discord a refusé le changement. Il me faut « Gérer le serveur » et « Gérer les rôles », et les exigences de l'accueil Discord doivent être remplies (Paramètres du serveur > Accueil).",
    onboardNoRoles: "Ce panneau n'a aucun rôle utilisable à offrir."
  }
} satisfies Record<Lang, Record<string, string>>;

const slotName = (slot: Slot, lang: Lang) => lang === "fr" ? slot.fr : slot.en;
const roleSafe = (role: Role, guild: Guild, botTop: number) =>
  !selfRoleProblem({ id: role.id, name: role.name, managed: role.managed, permissions: role.permissions.bitfield }, guild.id) && role.position < botTop;

/** The panel's three rows for a slot -> role id map; slots without a role are left out of their menu. */
export function panelComponents(roles: Map<string, string>, lang: Lang, onboarding = false) {
  const copy = COPY[lang];
  const menu = (id: string, placeholder: string, slots: Slot[], max: number) => {
    const options = slots.filter(slot => roles.has(slot.key)).map(slot => ({ label: slotName(slot, lang), value: `${slot.key}:${roles.get(slot.key)}` }));
    return options.length ? new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder()
      .setCustomId(id).setPlaceholder(placeholder).setMinValues(0).setMaxValues(Math.min(max, options.length)).addOptions(options)) : null;
  };
  return [
    menu(CLASS_MENU, copy.classMenu, CLASS_SLOTS, 1),
    menu(RAID_MENU, copy.raidMenu, RAID_SLOTS, RAID_MAX),
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(EDIT_BUTTON).setLabel(copy.edit).setStyle(ButtonStyle.Secondary),
      ...(onboarding ? [new ButtonBuilder().setCustomId(ONBOARD_BUTTON).setLabel(copy.onboard).setStyle(ButtonStyle.Secondary)] : []))
  ].filter(row => row !== null);
}

/** slot -> role id read back from a posted panel (its select menu option values). */
export function panelRoles(message: { components: { toJSON(): unknown }[] }, only?: string): Map<string, string> {
  const roles = new Map<string, string>();
  for (const row of message.components) {
    const json = row.toJSON() as { components?: { custom_id?: string; options?: { value: string }[] }[] };
    for (const component of json.components ?? []) {
      if (!component.custom_id?.startsWith(SELF_MENU_PREFIX) || (only && component.custom_id !== only)) continue;
      for (const option of component.options ?? []) {
        const [key, roleId] = option.value.split(":");
        if (key && roleId && slotByKey(key)) roles.set(key, roleId);
      }
    }
  }
  return roles;
}

/** /setup selfroles classes:true — find or create the roles, then post the panel. */
export async function postClassRolePanel(interaction: ChatInputCommandInteraction, guild: Guild, title: string, lang: Lang): Promise<void> {
  const copy = COPY[lang];
  await interaction.deferReply();
  const existing = await guild.roles.fetch(undefined, { force: true });
  const me = await guild.members.fetchMe({ force: true });
  const botTop = me.roles.highest.position;
  const roles = new Map<string, string>();
  const created: string[] = [], used: string[] = [], left: string[] = [];
  for (const slot of offeredSlots()) {
    const names = [slot.en, slot.fr, ...(slot.aliases ?? [])].map(name => name.toLowerCase());
    const found = existing.find(role => names.includes(role.name.toLowerCase()));
    if (found) {
      if (roleSafe(found, guild, botTop)) { roles.set(slot.key, found.id); used.push(found.name); } else left.push(found.name);
      continue;
    }
    const role = await guild.roles.create({ name: slotName(slot, lang), permissions: [], mentionable: false, hoist: false, reason: "Guilded class and raid role panel",
      ...(slot.color ? { colors: { primaryColor: parseInt(slot.color.slice(1), 16) } } : {}) }).catch(() => null);
    if (role) { roles.set(slot.key, role.id); created.push(role.name); } else left.push(slotName(slot, lang));
  }
  if (!roles.size) {
    await interaction.editReply({ content: copy.noRoles });
    return;
  }
  await interaction.editReply({ content: `**${title}**\n${copy.intro}`, components: panelComponents(roles, lang, onboardingAvailable(guild)), allowedMentions: { parse: [] } });
  const summary = [copy.posted, created.length ? `${copy.created} ${created.join(", ")}` : "", used.length ? `${copy.used} ${used.join(", ")}` : "", left.length ? `${copy.left} ${left.join(", ")}` : ""].filter(Boolean);
  await interaction.followUp({ content: summary.join("\n"), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
}

/** A member picked in the class or raid menu: the picked roles are given, the menu's other roles removed. */
export async function handleSelfMenuPick(interaction: StringSelectMenuInteraction, lang: Lang): Promise<void> {
  const guild = interaction.guild;
  if (!guild) return;
  const copy = COPY[lang];
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const menuRoles = panelRoles(interaction.message, interaction.customId);
  const wanted = new Set(interaction.values.map(value => value.split(":")[1]).filter((id): id is string => !!id));
  const [all, me, member] = await Promise.all([
    guild.roles.fetch(undefined, { force: true }),
    guild.members.fetchMe({ force: true }),
    guild.members.fetch({ user: interaction.user.id, force: true }).catch(() => null)
  ]);
  if (!member) return void await interaction.editReply({ content: copy.gone });
  const add: string[] = [], remove: string[] = [], skipped: string[] = [], kept: string[] = [];
  for (const [key, roleId] of menuRoles) {
    const role = all.get(roleId);
    const has = member.roles.cache.has(roleId);
    if (!role || !roleSafe(role, guild, me.roles.highest.position)) {
      if (wanted.has(roleId) || has) skipped.push(role?.name ?? slotName(slotByKey(key)!, lang));
      continue;
    }
    if (wanted.has(roleId)) { kept.push(role.name); if (!has) add.push(roleId); } else if (has) remove.push(roleId);
  }
  if (add.length) await member.roles.add(add, "Guilded class and raid role panel");
  if (remove.length) await member.roles.remove(remove, "Guilded class and raid role panel");
  const lines = [kept.length ? `${copy.now} **${kept.join("**, **")}**` : copy.none, skipped.length ? `${copy.skipped} ${skipped.join(", ")}` : ""].filter(Boolean);
  await interaction.editReply({ content: lines.join("\n"), allowedMentions: { parse: [] } });
}

const isOfficer = (interaction: { member: unknown }) => !!interaction.member && hasPermission(interaction.member as GuildMember, "officer");

/** "Choose roles": officers pick a menu entry, then the Discord role it should give. */
export async function handleSelfMenuEdit(interaction: ButtonInteraction, lang: Lang): Promise<void> {
  const copy = COPY[lang];
  if (!isOfficer(interaction)) return void await interaction.reply({ content: copy.officers, flags: MessageFlags.Ephemeral });
  const roles = panelRoles(interaction.message);
  const select = new StringSelectMenuBuilder().setCustomId(`${SLOT_PICK}${interaction.message.id}`).setPlaceholder(copy.pickSlot)
    .addOptions(offeredSlots(roles).map(slot => ({ label: slotName(slot, lang), value: slot.key, ...(roles.has(slot.key) ? {} : { description: "—" }) })));
  await interaction.reply({ content: copy.pickSlot, components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select)], flags: MessageFlags.Ephemeral });
}

export async function handleSelfMenuSlot(interaction: StringSelectMenuInteraction, lang: Lang): Promise<void> {
  const copy = COPY[lang];
  if (!isOfficer(interaction)) return void await interaction.reply({ content: copy.officers, flags: MessageFlags.Ephemeral });
  const messageId = interaction.customId.slice(SLOT_PICK.length);
  const slot = slotByKey(interaction.values[0] ?? "");
  if (!slot) return void await interaction.update({ content: copy.gone, components: [] });
  const select = new RoleSelectMenuBuilder().setCustomId(`${ROLE_PICK}${messageId}:${slot.key}`).setMinValues(1).setMaxValues(1);
  await interaction.update({ content: `${copy.pickRole} **${slotName(slot, lang)}**`, components: [new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(select)] });
}

export async function handleSelfMenuRole(interaction: RoleSelectMenuInteraction, lang: Lang): Promise<void> {
  const copy = COPY[lang];
  const guild = interaction.guild;
  if (!guild) return;
  if (!isOfficer(interaction)) return void await interaction.reply({ content: copy.officers, flags: MessageFlags.Ephemeral });
  const [messageId, key] = interaction.customId.slice(ROLE_PICK.length).split(":");
  const slot = slotByKey(key ?? "");
  const roleId = interaction.values[0];
  const [role, me] = await Promise.all([roleId ? guild.roles.fetch(roleId, { force: true }) : null, guild.members.fetchMe({ force: true })]);
  if (!role || !roleSafe(role, guild, me.roles.highest.position)) return void await interaction.update({ content: copy.unsafe, components: [] });
  const panel = messageId && interaction.channel && "messages" in interaction.channel ? await interaction.channel.messages.fetch(messageId).catch(() => null) : null;
  if (!panel || !slot) return void await interaction.update({ content: copy.gone, components: [] });
  const roles = panelRoles(panel);
  roles.set(slot.key, role.id);
  await panel.edit({ components: panelComponents(roles, lang, onboardingAvailable(guild)) });
  await interaction.update({ content: `${copy.saved} **${role.name}** (${slotName(slot, lang)}).`, components: [], allowedMentions: { parse: [] } });
}

/** "Discord onboarding": an officer with Manage Server is asked once, then the two questions are added or removed. */
export async function handleSelfMenuOnboard(interaction: ButtonInteraction, lang: Lang): Promise<void> {
  const copy = COPY[lang];
  if (!interaction.guild || !isOfficer(interaction) || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return void await interaction.reply({ content: copy.onboardOfficers, flags: MessageFlags.Ephemeral });
  if (!onboardingAvailable(interaction.guild)) return void await interaction.reply({ content: copy.onboardNone, flags: MessageFlags.Ephemeral });
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`${ONBOARD_ADD}${interaction.message.id}`).setLabel(copy.onboardAdd).setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(ONBOARD_REMOVE).setLabel(copy.onboardRemove).setStyle(ButtonStyle.Secondary));
  await interaction.reply({ content: copy.onboardAsk, components: [row], flags: MessageFlags.Ephemeral });
}

const ONBOARD_REASON = "Guilded class and raid role onboarding";
const ONBOARD_ANSWER = { added: "onboardAdded", removed: "onboardRemoved", refused: "onboardRefused", unavailable: "onboardNone" } as const;

export async function handleSelfMenuOnboardApply(interaction: ButtonInteraction, lang: Lang): Promise<void> {
  const copy = COPY[lang];
  const guild = interaction.guild;
  // Checked again: the confirmation message could be clicked long after, by someone whose roles changed.
  if (!guild || !isOfficer(interaction) || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return void await interaction.reply({ content: copy.onboardOfficers, flags: MessageFlags.Ephemeral });
  await interaction.deferUpdate();
  const finish = (content: string) => interaction.editReply({ content, components: [] });
  if (interaction.customId === ONBOARD_REMOVE) {
    return void await finish(copy[ONBOARD_ANSWER[await applyOnboarding(guild, [], ONBOARD_REASON)]]);
  }
  const messageId = interaction.customId.slice(ONBOARD_ADD.length);
  const panel = messageId && interaction.channel && "messages" in interaction.channel ? await interaction.channel.messages.fetch(messageId).catch(() => null) : null;
  if (!panel) return void await finish(copy.gone);
  const [all, me] = await Promise.all([guild.roles.fetch(undefined, { force: true }), guild.members.fetchMe({ force: true })]);
  const roles = panelRoles(panel);
  const usable = (slots: Slot[]): SlotChoice[] => slots.flatMap(slot => {
    const role = all.get(roles.get(slot.key) ?? "");
    return role && roleSafe(role, guild, me.roles.highest.position) ? [{ key: slot.key, label: slotName(slot, lang), roleId: role.id }] : [];
  });
  const prompts = guildedPrompts(usable(CLASS_SLOTS), usable(RAID_SLOTS), lang);
  if (!prompts.length) return void await finish(copy.onboardNoRoles);
  await finish(copy[ONBOARD_ANSWER[await applyOnboarding(guild, prompts, ONBOARD_REASON)]]);
}

export async function handleSelfMenu(interaction: ButtonInteraction | StringSelectMenuInteraction | RoleSelectMenuInteraction, lang: Lang): Promise<void> {
  if (interaction.isButton() && interaction.customId === EDIT_BUTTON) return handleSelfMenuEdit(interaction, lang);
  if (interaction.isButton() && interaction.customId === ONBOARD_BUTTON) return handleSelfMenuOnboard(interaction, lang);
  if (interaction.isButton() && (interaction.customId === ONBOARD_REMOVE || interaction.customId.startsWith(ONBOARD_ADD))) return handleSelfMenuOnboardApply(interaction, lang);
  if (interaction.isStringSelectMenu() && (interaction.customId === CLASS_MENU || interaction.customId === RAID_MENU)) return handleSelfMenuPick(interaction, lang);
  if (interaction.isStringSelectMenu() && interaction.customId.startsWith(SLOT_PICK)) return handleSelfMenuSlot(interaction, lang);
  if (interaction.isRoleSelectMenu() && interaction.customId.startsWith(ROLE_PICK)) return handleSelfMenuRole(interaction, lang);
}
