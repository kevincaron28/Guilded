import {
  ActionRowBuilder, LabelBuilder, MessageFlags, ModalBuilder, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle, UserSelectMenuBuilder,
  type ButtonInteraction, type ChatInputCommandInteraction, type ModalSubmitInteraction, type StringSelectMenuInteraction, type User
} from "discord.js";
import { prisma } from "../database.js";
import { asLang, type Lang } from "../i18n.js";
import { epgpEntryChoices, raidChoices } from "../services/autocomplete.js";
import { raidPresetChoices } from "../services/raid-presets.js";
import { guildService } from "./context.js";

// The officer menu's buttons that first have to ask something (ROADMAP OM3, 31 December 2026): a new raid, a warning, a raid's EP, and
// undoing a point entry. Each asks on a form or in a list, then runs the command it stands for with those answers, so the command's own
// role check, wording and log apply and nothing here writes anything itself.
// Ids, all with the menu's prefix: opanel:<guild>:<button> · pick-raidep · pick-undo · send-newraid · send-warn · send-undo-<entry>.

export type MenuInteraction = ButtonInteraction | StringSelectMenuInteraction | ModalSubmitInteraction;
export interface Given { booleans?: Record<string, boolean>; strings?: Record<string, string | null>; users?: Record<string, User> }

/** The same interaction with some properties replaced. */
export function seenAs<T extends object>(target: T, changes: Record<string, unknown>): T {
  return new Proxy(target, {
    get(real, property) {
      if (typeof property === "string" && property in changes) return changes[property];
      const value = Reflect.get(real, property, real) as unknown;
      return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(real) : value;
    }
  });
}

/** The press seen as the command it stands for: that subcommand, with only the given answers filled in. */
export function asCommand(press: MenuInteraction, command: string, sub: string, group: string | null = null, given: Given = {}): ChatInputCommandInteraction {
  const none = () => null;
  const options = {
    getSubcommand: () => sub, getSubcommandGroup: () => group, get: none, getString: (name: string) => given.strings?.[name] ?? null, getInteger: none, getNumber: none,
    getBoolean: (name: string) => given.booleans?.[name] ?? null, getUser: (name: string) => given.users?.[name] ?? null, getMember: none, getChannel: none, getRole: none, getAttachment: none
  };
  return seenAs<object>(press, { commandName: command, options }) as unknown as ChatInputCommandInteraction;
}

const pick = (lang: Lang, en: string, fr: string) => (lang === "fr" ? fr : en);
const formId = (guildId: string, key: string) => `opanel:${guildId}:${key}`;
const textBox = (id: string, max: number, style: TextInputStyle = TextInputStyle.Short, min = 0) =>
  new TextInputBuilder().setCustomId(id).setStyle(style).setMinLength(min).setMaxLength(max).setRequired(true);

export function newRaidForm(guildId: string, cores: readonly { id: string; name: string }[], zone: string, lang: Lang): ModalBuilder {
  const size = new StringSelectMenuBuilder().setCustomId("preset").setRequired(false).setPlaceholder(pick(lang, "Raid and size", "Raid et taille"))
    .addOptions(raidPresetChoices("").map((choice) => ({ label: choice.name, value: choice.value })));
  const core = new StringSelectMenuBuilder().setCustomId("core").setRequired(false).setPlaceholder(pick(lang, "Raid core", "Core de raid"));
  if (cores.length) core.addOptions(cores.slice(0, 25).map((entry) => ({ label: entry.name.slice(0, 100), value: entry.id })));
  return new ModalBuilder().setCustomId(formId(guildId, "send-newraid")).setTitle(pick(lang, "New raid", "Nouveau raid")).addLabelComponents(
    new LabelBuilder().setLabel(pick(lang, "Title", "Titre")).setTextInputComponent(textBox("title", 100, TextInputStyle.Short, 3).setPlaceholder("Hyjal Summit")),
    new LabelBuilder().setLabel(pick(lang, "Day and time", "Jour et heure"))
      .setDescription(pick(lang, `The start, and the end if you know it · ${zone}`, `Le début, et la fin si tu la connais · ${zone}`).slice(0, 100))
      .setTextInputComponent(textBox("time", 60).setPlaceholder(pick(lang, "friday 8pm to 11pm", "vendredi 20h à 23h"))),
    new LabelBuilder().setLabel(pick(lang, "Seats", "Places")).setDescription(pick(lang, "Sets the tank, healer and DPS places. Empty: no limit", "Fixe les places de tank, heal et DPS. Vide : sans limite")).setStringSelectMenuComponent(size),
    ...(cores.length ? [new LabelBuilder().setLabel(pick(lang, "Core", "Core")).setDescription(pick(lang, "Empty: guessed from your other raids; the answer says which one", "Vide : deviné d'après tes autres raids; la réponse dit lequel")).setStringSelectMenuComponent(core)] : []));
}

export function warnForm(guildId: string, lang: Lang): ModalBuilder {
  return new ModalBuilder().setCustomId(formId(guildId, "send-warn")).setTitle(pick(lang, "Warn a member", "Avertir un membre")).addLabelComponents(
    new LabelBuilder().setLabel(pick(lang, "Member", "Membre")).setUserSelectMenuComponent(new UserSelectMenuBuilder().setCustomId("player").setMinValues(1).setMaxValues(1).setRequired(true)),
    new LabelBuilder().setLabel(pick(lang, "Reason", "Raison")).setDescription(pick(lang, "They receive it in a private message, and it stays on record", "Le membre la reçoit en message privé, et elle reste au dossier"))
      .setTextInputComponent(textBox("reason", 500, TextInputStyle.Paragraph)));
}

export function undoForm(guildId: string, entryId: string, lang: Lang): ModalBuilder {
  return new ModalBuilder().setCustomId(formId(guildId, `send-undo-${entryId}`)).setTitle(pick(lang, "Undo a point entry", "Annuler une entrée de points")).addLabelComponents(
    new LabelBuilder().setLabel(pick(lang, "Why?", "Pourquoi ?")).setDescription(pick(lang, "Both entries stay in the history, with this reason", "Les deux entrées restent dans l'historique, avec cette raison"))
      .setTextInputComponent(textBox("reason", 200, TextInputStyle.Short, 3)));
}

/** A private list to pick one thing from, or a line saying there is nothing yet. */
export function pickList(guildId: string, key: string, text: string, empty: string, choices: readonly { name: string; value: string }[]) {
  return {
    content: choices.length ? text : empty, allowedMentions: { parse: [] as never[] },
    components: choices.length ? [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(formId(guildId, key)).setPlaceholder(text.slice(0, 150))
      .addOptions(choices.slice(0, 25).map((choice) => ({ label: choice.name.slice(0, 100) || "?", value: choice.value }))))] : []
  };
}

export interface FormDeps { db: typeof prisma; settings(guildId: string): Promise<{ language?: string | null; timezone?: string | null } | null>; run(command: "raid" | "mod" | "epgp", view: ChatInputCommandInteraction): Promise<void> }
const defaultDeps: FormDeps = {
  db: prisma, settings: (guildId) => guildService.getSettings(guildId),
  // Loaded on the press, like the menu's other buttons: these files are large and import each other.
  run: async (command, view) => command === "raid" ? (await import("./raid.js")).executeRaid(view)
    : command === "mod" ? (await import("./moderation.js")).executeModeration(view) : (await import("./epgp.js")).executeEpgp(view)
};

/** A press, a pick or a sent form of one of these buttons. officer-panel.ts has checked the role. True when it was one of them. */
export async function handleOfficerForm(interaction: MenuInteraction, guildId: string, key: string, deps: FormDeps = defaultDeps): Promise<boolean> {
  if (interaction.isModalSubmit()) {
    const fields = interaction.fields;
    if (key === "send-newraid") {
      // A menu left out of the form (no core yet) has no field to read.
      const chosen = (name: string) => fields.fields.has(name) ? fields.getStringSelectValues(name)[0] ?? null : null;
      await deps.run("raid", asCommand(interaction, "raid", "create", null, { strings: { title: fields.getTextInputValue("title").trim(), time: fields.getTextInputValue("time").trim(), preset: chosen("preset"), core: chosen("core") } }));
    } else if (key === "send-warn") {
      await deps.run("mod", asCommand(interaction, "mod", "warn", null, { strings: { reason: fields.getTextInputValue("reason") }, users: { player: fields.getSelectedUsers("player", true).first()! } }));
    } else if (key.startsWith("send-undo-")) {
      await deps.run("epgp", asCommand(interaction, "epgp", "reverse", null, { strings: { entry: key.slice("send-undo-".length), reason: fields.getTextInputValue("reason") } }));
    } else return false;
    return true;
  }
  if (interaction.isStringSelectMenu()) {
    const value = interaction.values[0];
    if (!value || (key !== "pick-raidep" && key !== "pick-undo")) return false;
    if (key === "pick-raidep") await deps.run("raid", asCommand(interaction, "raid", "award-ep", null, { strings: { raid: value } }));
    else await interaction.showModal(undoForm(guildId, value, asLang((await deps.settings(guildId))?.language)));
    return true;
  }
  if (key !== "newraid" && key !== "warn" && key !== "raidep" && key !== "undo") return false;
  const settings = await deps.settings(guildId), lang = asLang(settings?.language), zone = settings?.timezone ?? "America/Toronto";
  if (key === "newraid") {
    const cores = await deps.db.raidCore.findMany({ where: { guildId, archivedAt: null }, orderBy: { name: "asc" }, take: 25, select: { id: true, name: true } });
    await interaction.showModal(newRaidForm(guildId, cores, zone, lang));
  } else if (key === "warn") await interaction.showModal(warnForm(guildId, lang));
  else {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    await interaction.editReply(key === "raidep"
      ? pickList(guildId, "pick-raidep", pick(lang, "Which raid? Nothing is recorded until you approve.", "Quel raid ? Rien n'est enregistré avant ton approbation."), pick(lang, "No raid has started yet.", "Aucun raid n'a encore commencé."),
        await raidChoices(deps.db, { guildId, query: "", statuses: ["ACTIVE", "COMPLETED"], timeZone: zone, language: lang }))
      : pickList(guildId, "pick-undo", pick(lang, "Which entry do you want to undo?", "Quelle entrée veux-tu annuler ?"), pick(lang, "There is no point entry to undo.", "Il n'y a aucune entrée de points à annuler."), await epgpEntryChoices(deps.db, guildId, "")));
  }
  return true;
}
