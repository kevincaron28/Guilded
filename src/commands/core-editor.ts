import { bindGuildScope } from "../services/guild-scope.js";
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle, UserSelectMenuBuilder,
  type ButtonInteraction, type ChatInputCommandInteraction, type Message, type MessageComponentInteraction,
  MessageFlags,
} from "discord.js";
import type { RaidRole } from "../generated/prisma/client.js";
import { prisma } from "../database.js";
import { coreRosterEmbed, createRaidCoreService, removeCoreRosterMessage, syncCoreRoster } from "../services/raid-core.js";
import { createItemValueService, parseItemValues, priceDraft } from "../services/item-values.js";
import { coreChannelLanguage, createCoreChannels, renameCoreDiscord, setCoreMembersOnly } from "../services/core-channels.js";
import { syncCoreStrategies } from "../services/core-strategies.js";
import { pricesModal } from "./core-wizard.js";
import { guildService } from "./context.js";
import { editCoreSchedule, editCoreComposition } from "./core-planning.js";
import { asLootMode, effectiveRules, LOOT_MODE_LABEL_FR, LOOT_MODES } from "../services/core-rules.js";
import { pickSignupCharacter } from "./signup-character-picker.js";
import { checkCoreAccess } from "./core-access.js";
import { characterName } from "../services/character-display.js";
import { runCorePlayerEditor } from "./core-players.js";

export const CORE_LOOT_LABEL = LOOT_MODE_LABEL_FR;

// /core edit: change a raid core by clicking.
//   • pick how to add (Tank / Healer / DPS, on the main roster or the bench), then pick the players:
//     new players are added, players already in the core get that role or bench spot
//   • pick players to remove
//   • rename the core
//   • Members only: hide the core's signups and roster channel from the rest of the guild, or show it again
//   • Characters: pick a player, then the character they bring to this core and their backups
//   • Players: role & spec: pick a player, then their role, main roster or bench, and the spec they play here (core-players.ts)
// Every change is saved at once and the roster message in the roster channel is refreshed.

const coreService = createRaidCoreService(prisma);
const ROLE_LABEL: Record<RaidRole, string> = { TANK: "Tank", HEALER: "Healer", DPS: "DPS" };

// Shared with core-wizard.ts, whose roster step reuses this same role+bench picker.
export type EditMode = { role: RaidRole; bench: boolean };
export const modeKey = (mode: EditMode) => `${mode.role}${mode.bench ? "-bench" : ""}`;
export const parseMode = (value: string): EditMode => {
  const [role, bench] = value.split("-");
  return { role: (role === "TANK" || role === "HEALER" ? role : "DPS") as RaidRole, bench: bench === "bench" };
};

async function screen(guildId: string, coreId: string, mode: EditMode, note: string) {
  const core = await coreService.byIdOrName(guildId, coreId);
  const settings = await guildService.getSettings(guildId);
  const embed = coreRosterEmbed(core, settings?.lootMode).setTitle(`⚜️ Editing ${core.name}`).setDescription([
    core.description ?? "",
    "**1.** Choose how to add (role, main roster or bench). **2.** Pick the players. Players already in the core are moved to that role or spot.",
    "Use the red menu to remove players. Changes are saved at once.",
    note ? `\n**Last action:** ${note}` : ""
  ].filter(Boolean).join("\n"));
  const modeMenu = new StringSelectMenuBuilder().setCustomId("coreedit:mode").setPlaceholder("Adding as…").addOptions(
    (["TANK", "HEALER", "DPS"] as const).flatMap((role) => [
      { label: `${ROLE_LABEL[role]} (main roster)`, value: modeKey({ role, bench: false }), default: mode.role === role && !mode.bench },
      { label: `${ROLE_LABEL[role]} (bench, replacement)`, value: modeKey({ role, bench: true }), default: mode.role === role && mode.bench }
    ]));
  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(modeMenu),
      new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(
        new UserSelectMenuBuilder().setCustomId("coreedit:add").setPlaceholder(`➕ Add or move players as ${ROLE_LABEL[mode.role]}${mode.bench ? " (bench)" : ""}`).setMinValues(1).setMaxValues(25)),
      new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(
        new UserSelectMenuBuilder().setCustomId("coreedit:remove").setPlaceholder("➖ Remove players from this core").setMinValues(1).setMaxValues(25)),
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId("coreedit:characters").setLabel("Characters").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId("coreedit:rename").setLabel("Rename").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId("coreedit:prices").setLabel("Item prices").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId("coreedit:channels").setLabel("Create channels & role").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId("coreedit:done").setLabel("Done ✔").setStyle(ButtonStyle.Success)),
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId("coreedit:players").setLabel("🎯 Joueurs : rôle et spé / Players: role & spec").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId("coreedit:composition").setLabel("Taille et roles / Size & roles").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId("coreedit:schedule").setLabel("📅 Horaire hebdomadaire").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId("coreedit:lootmode").setLabel("🎲 Méthode de butin").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId("coreedit:membersonly").setLabel(`🔒 Membres seulement / Members only: ${core.membersOnly ? "ON" : "OFF"}`)
          .setStyle(core.membersOnly ? ButtonStyle.Success : ButtonStyle.Secondary))
    ]
  };
}

// Also opened from the core card (Officer > Roster), with the button click in place of the command.
export async function runCoreEditor(interaction: ChatInputCommandInteraction | ButtonInteraction, guildId: string, coreValue: string): Promise<void> {
  if (!await checkCoreAccess(interaction, async () => (await coreService.byIdOrName(guildId, coreValue)).id)) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const core = await coreService.byIdOrName(guildId, coreValue);
  let mode: EditMode = { role: "DPS", bench: false };
  await interaction.editReply(await screen(guildId, core.id, mode, ""));
  const message: Message = await interaction.fetchReply();
  const collector = message.createMessageComponentCollector({ time: 20 * 60_000, filter: (i) => i.user.id === interaction.user.id });

  const refresh = async (note: string) => {
    await syncCoreRoster(interaction.guild, prisma, guildId, core.id);
    await interaction.editReply(await screen(guildId, core.id, mode, note));
  };

  collector.on("collect", bindGuildScope(async (i: MessageComponentInteraction) => {
    try {
      if (!await checkCoreAccess(i, core.id)) return;
      if (i.customId === "coreedit:lootmode" && i.isButton()) {
        const current = await prisma.raidCore.findUniqueOrThrow({ where: { id: core.id } });
        const settings = await guildService.getSettings(guildId);
        const selected = effectiveRules(settings, current).lootMode;
        const picker = new StringSelectMenuBuilder().setCustomId(`coreloot:${core.id}`).setPlaceholder("Le butin de ce core")
          .addOptions(LOOT_MODES.map(value => ({ value, label: CORE_LOOT_LABEL[value], default: value === selected })));
        await i.reply({ content: `**${current.name}** : choisis sa méthode de butin. Les autres cores gardent leurs propres règles.`,
          components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(picker)], flags: MessageFlags.Ephemeral });
        const message = await i.fetchReply();
        const choice = await message.awaitMessageComponent({ time: 5 * 60_000,
          filter: value => value.user.id === i.user.id && value.customId === `coreloot:${core.id}` }).catch(() => null);
        if (!choice?.isStringSelectMenu()) {
          await i.editReply({ content: "Choix expiré; la méthode actuelle est conservée.", components: [] });
          return;
        }
        const lootMode = asLootMode(choice.values[0]);
        if (!await checkCoreAccess(choice, core.id)) return;
        await choice.deferUpdate();
        await prisma.raidCore.update({ where: { id: core.id }, data: { lootMode, ...(settings?.coreLootOnly ? { separatePool: true } : {}) } });
        await i.editReply({ content: `✅ ${current.name} : ${CORE_LOOT_LABEL[lootMode]}.`, components: [] });
        await refresh(`Butin : ${CORE_LOOT_LABEL[lootMode]}.`);
        return;
      }
      if (i.isButton() && ["coreedit:schedule", "coreedit:composition"].includes(i.customId)) {
        const note = await (i.customId === "coreedit:schedule" ? editCoreSchedule : editCoreComposition)(i, guildId, core.id);
        if (note) await refresh(note);
        return;
      }
      if (i.customId === "coreedit:mode" && i.isStringSelectMenu()) {
        await i.deferUpdate();
        mode = parseMode(i.values[0] ?? "DPS");
        await interaction.editReply(await screen(guildId, core.id, mode, ""));
        return;
      }
      if (i.customId === "coreedit:add" && i.isUserSelectMenu()) {
        await i.deferUpdate();
        const addingMode = { ...mode };
        const names: string[] = [];
        for (const userId of i.values) {
          const person = await interaction.guild?.members.fetch(userId).catch(() => null);
          if (!person || person.user.bot) continue;
          const member = await guildService.ensureMember(guildId, userId, person.displayName);
          const settings = await guildService.getSettings(guildId);
          let authorized = true;
          const character = settings?.characterSignups ? await pickSignupCharacter(i, guildId, member.id, async choice => {
            authorized = await checkCoreAccess(choice, core.id); return authorized;
          }, false, { guildId, core, memberId: member.id, player: person.displayName }) : null;
          if (!authorized) return;
          if (settings?.characterSignups && !character) continue;
          await coreService.addMember(guildId, core.id, member.id, addingMode.role, addingMode.bench, character?.id);
          names.push(person.displayName);
        }
        await refresh(names.length ? `${names.join(", ")} → ${ROLE_LABEL[addingMode.role]}${addingMode.bench ? " (bench)" : ""}.` : "Nobody added (bots are skipped).");
        return;
      }
      if (i.customId === "coreedit:remove" && i.isUserSelectMenu()) {
        await i.deferUpdate();
        const removed: string[] = [];
        for (const userId of i.values) {
          const person = await interaction.guild?.members.fetch(userId).catch(() => null);
          const member = await prisma.member.findFirst({ where: { guildId, discordUserId: userId } });
          if (!member) continue;
          const result = await prisma.raidCoreMember.deleteMany({ where: { coreId: core.id, memberId: member.id } });
          if (result.count > 0) removed.push(person?.displayName ?? member.displayName);
        }
        await refresh(removed.length ? `Removed ${removed.join(", ")}.` : "None of them were in this core.");
        return;
      }
      if (i.customId === "coreedit:players" && i.isButton()) {
        const lang = (await guildService.getSettings(guildId))?.language === "fr" ? "fr" : "en";
        await runCorePlayerEditor(i, guildId, core.id, lang, () => syncCoreRoster(interaction.guild, prisma, guildId, core.id).then(() => undefined));
        return;
      }
      if (i.customId === "coreedit:characters" && i.isButton()) {
        await runCharacterPicker(i, guildId, core.id, mode.role, () => syncCoreRoster(interaction.guild, prisma, guildId, core.id).then(() => undefined));
        return;
      }
      if (i.customId === "coreedit:channels" && i.isButton()) {
        // The core's role, category and channels (safe to press again: only what is missing).
        await i.deferUpdate();
        if (!interaction.guild) return;
        try {
          const before = await prisma.raidCore.findUniqueOrThrow({ where: { id: core.id } });
          const created = await createCoreChannels(interaction.guild, prisma, core.id, { strategies: true });
          // The boss cards follow on their own: Discord takes a few seconds for a dozen messages.
          void syncCoreStrategies(interaction.guild, prisma, core.id).then(async (shown) => {
            if (shown) return;
            const fr = (await guildService.getSettings(guildId))?.language === "fr";
            await i.followUp({ flags: MessageFlags.Ephemeral, content: fr ? "⚠️ Je n'ai pas pu mettre à jour les fiches de stratégie. Vérifie que je peux voir le salon de stratégies de ce core et y écrire, puis réessaie."
              : "⚠️ I could not update the strategy cards. Check that I can see this core's strategies channel and post in it, then try again." });
          }).catch(() => undefined);
          const old = await prisma.raidCore.findUnique({ where: { id: core.id } });
          // The roster message moved: the one left in the shared roster channel is removed.
          if (old && before.rosterChannelId !== old.rosterChannelId) {
            await removeCoreRosterMessage(interaction.guild, prisma, guildId, before.rosterMessageId, before.rosterChannelId);
          }
          await refresh(created.length ? `Created ${created.join(", ")}.${before.rosterChannelId !== old?.rosterChannelId ? " The roster moved to the core's own channel; its raids post in its signups channel." : ""}` : `Everything already exists${old?.rosterChannelId ? ` (<#${old.rosterChannelId}>)` : ""}.`);
        } catch (error) {
          await refresh(error instanceof Error ? error.message : "Could not create the channels.");
        }
        return;
      }
      if (i.customId === "coreedit:membersonly" && i.isButton()) {
        await i.deferUpdate();
        if (!interaction.guild) return;
        const before = await prisma.raidCore.findUniqueOrThrow({ where: { id: core.id } });
        const membersOnly = !before.membersOnly;
        const { failed, shared } = await setCoreMembersOnly(interaction.guild, prisma, core.id, membersOnly);
        await prisma.auditLog.create({ data: { guildId, actorId: i.user.id, action: "CONFIG_UPDATED", metadata: { area: "core-members-only", coreId: core.id, membersOnly } } });
        const list = (ids: string[]) => ids.map((id) => `<#${id}>`).join(", ");
        await refresh([
          membersOnly
            ? "🔒 Members only: the signups and roster channel shows only to the core, its officers and leadership. Its raids stay there too, until an officer presses Recruit on one."
            : "Members only is off: the guild can read the signups and roster channel again, so it can see this core's raids there. They still stay out of the guild's own signup channel until an officer presses Recruit.",
          failed.length ? `⚠️ I could not change ${list(failed)}: give my role "Manage Channels" and "Manage Roles", then press the button twice.` : "",
          shared.length ? `⚠️ ${list(shared)} stays visible: the guild or another core uses it too.` : ""
        ].filter(Boolean).join("\n"));
        return;
      }
      if (i.customId === "coreedit:prices" && i.isButton()) {
        // The same prefilled list as /core setup: current prices, then missing ones with suggestions.
        const modalId = `coreedit:prices:${i.id}`;
        await i.showModal(pricesModal(core, (await priceDraft(prisma, guildId, core.id)).text).setCustomId(modalId));
        const submitted = await i.awaitModalSubmit({ time: 10 * 60_000, filter: (m) => m.user.id === i.user.id && m.customId === modalId }).catch(() => null);
        if (!submitted) return;
        try {
          if (!await checkCoreAccess(submitted, core.id)) return;
          await submitted.deferUpdate();
          const parsed = parseItemValues(submitted.fields.getTextInputValue("prices"));
          if (parsed.values.length === 0) throw new Error(parsed.problems[0] ?? "No prices found. Use one line per item: Sulfuras = 250");
          const saved = await createItemValueService(prisma).setMany(guildId, core.id, parsed.values);
          await refresh(`Saved ${saved} price(s).${parsed.problems.length ? ` Skipped: ${parsed.problems.slice(0, 2).join("; ")}` : ""}`);
        } catch (error) {
          const response = { content: error instanceof Error ? error.message : "Could not save the prices.", flags: MessageFlags.Ephemeral as const };
          if (submitted.deferred || submitted.replied) await submitted.followUp(response);
          else await submitted.reply(response);
        }
        return;
      }
      if (i.customId === "coreedit:rename" && i.isButton()) {
        const current = await prisma.raidCore.findUniqueOrThrow({ where: { id: core.id } });
        const modalId = `coreedit:rename:${i.id}`;
        await i.showModal(new ModalBuilder().setCustomId(modalId).setTitle("Rename raid core").addComponents(
          new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("name").setLabel("Name").setStyle(TextInputStyle.Short).setMinLength(2).setMaxLength(50).setRequired(true).setValue(current.name)),
          new ActionRowBuilder<TextInputBuilder>().addComponents((() => {
            const field = new TextInputBuilder().setCustomId("description").setLabel("Description (optional)").setStyle(TextInputStyle.Short).setMaxLength(300).setRequired(false);
            if (current.description) field.setValue(current.description);
            return field;
          })())));
        const submitted = await i.awaitModalSubmit({ time: 5 * 60_000, filter: (m) => m.user.id === i.user.id && m.customId === modalId }).catch(() => null);
        if (!submitted) return;
        try {
          if (!await checkCoreAccess(submitted, core.id)) return;
          await submitted.deferUpdate();
          const renamed = await coreService.rename(guildId, core.id, submitted.fields.getTextInputValue("name"), submitted.fields.getTextInputValue("description"));
          const name = renamed.name;
          if (interaction.guild) await renameCoreDiscord(interaction.guild, renamed, await coreChannelLanguage(prisma, guildId), current.name);
          await refresh(`Renamed to ${name}.`);
        } catch (error) {
          const response = { content: error instanceof Error ? error.message : "Could not rename.", flags: MessageFlags.Ephemeral as const };
          if (submitted.deferred || submitted.replied) await submitted.followUp(response);
          else await submitted.reply(response);
        }
        return;
      }
      if (i.customId === "coreedit:done") {
        await i.update({ content: "✅ Saved. The roster message is up to date.", embeds: [], components: [] });
        collector.stop("closed");
      }
    } catch (error) {
      console.error("Core editor step failed", error);
      const text = error instanceof Error ? error.message : String(error);
      if (!i.replied && !i.deferred) await i.reply({ content: `That didn't work: ${text}`, flags: MessageFlags.Ephemeral }).catch(() => undefined);
      else await i.followUp({ content: `That didn't work: ${text}`, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
  }));
  collector.on("end", bindGuildScope(async (_c, reason) => {
    if (reason !== "closed") await interaction.editReply({ content: "The editor timed out. Everything you changed was saved; run /core edit again to continue.", embeds: [], components: [] }).catch(() => undefined);
  }));
}

// The Characters step of /core edit, in its own ephemeral message: pick a core player, then the
// character they bring to this core and the backup characters they can bring instead (new
// backups get the role picked in the editor's "Adding as" menu).
const NO_CHARACTER = "__none__";

async function characterScreen(guildId: string, coreId: string, memberId: string | null, backupRole: RaidRole, note: string, page = 0, onVisible?: (ids: string[]) => void) {
  const playerRow = new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(
    new UserSelectMenuBuilder().setCustomId("corechar:player").setPlaceholder("Pick a player of this core").setMinValues(1).setMaxValues(1));
  if (!memberId) return { content: note || "Pick a player of this core.", components: [playerRow] };
  const core = await coreService.byIdOrName(guildId, coreId);
  const spot = core.members.find((entry) => entry.memberId === memberId);
  if (!spot) return { content: "That player is not in this core. Add them first.", components: [playerRow] };
  const found = await prisma.character.findMany({ where: { memberId, member: { guildId } }, orderBy: [{ isMain: "desc" }, { name: "asc" }, { realm: "asc" }, { id: "asc" }], skip: page * 24, take: 25 });
  const characters = found.slice(0, 24);
  onVisible?.(characters.map(character => character.id));
  if (characters.length === 0) return { content: `${spot.member.displayName}: no characters on this page (/character).`, components: [playerRow,
    ...(page > 0 ? [new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(`corechar:previous:${memberId}:${page}`).setLabel("Previous / Précédents").setStyle(ButtonStyle.Secondary))] : [])] };
  const label = (c: { name: string; displayName?: string | null; realm: string; className: string; isMain: boolean }) => `${characterName(c)} — ${c.realm} · ${c.className}`.slice(0, 100);
  const main = new StringSelectMenuBuilder().setCustomId(`corechar:main:${memberId}:${page}`).setPlaceholder("Character they bring to this core").addOptions(
    ...((await guildService.getSettings(guildId))?.characterSignups ? [] : [{ label: "No character (show only their name)", value: NO_CHARACTER, default: !spot.characterId }]),
    ...characters.map((c) => ({ label: label(c), value: c.id, default: spot.characterId === c.id })));
  const backupIds = new Set(spot.backups.map((backup) => backup.characterId));
  const backups = new StringSelectMenuBuilder().setCustomId(`corechar:backups:${memberId}:${page}`).setPlaceholder(`Backup characters (new ones as ${ROLE_LABEL[backupRole]})`)
    .setMinValues(0).setMaxValues(characters.length).addOptions(characters.map((c) => ({ label: label(c), value: c.id, default: backupIds.has(c.id) })));
  const current = [
    `**${spot.member.displayName}** in ${core.name}: ${spot.character ? characterName(spot.character) : "no character set"}`,
    spot.backups.length ? `Backups: ${spot.backups.map((b) => `${characterName(b.character)} (${ROLE_LABEL[b.role]})`).join(", ")}` : "No backup characters.",
    note ? `**Last action:** ${note}` : "",
    `Page ${page + 1}. Backup choices change this page only; other pages are kept. / Les autres pages sont conservées.`
  ].filter(Boolean).join("\n");
  return {
    content: current,
    components: [
      playerRow,
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(main),
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(backups),
      ...(page > 0 || found.length > 24 ? [new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(`corechar:previous:${memberId}:${page}`).setLabel("Previous / Précédents").setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
        new ButtonBuilder().setCustomId(`corechar:next:${memberId}:${page}`).setLabel("Next / Suivants").setStyle(ButtonStyle.Secondary).setDisabled(found.length <= 24)
      )] : [])
    ]
  };
}

async function runCharacterPicker(button: MessageComponentInteraction, guildId: string, coreId: string, backupRole: RaidRole, refresh: () => Promise<void>): Promise<void> {
  let memberId: string | null = null;
  let page = 0, busy = false;
  let visible = new Set<string>();
  const render = (note: string) => characterScreen(guildId, coreId, memberId, backupRole, note, page, ids => { visible = new Set(ids); });
  await button.reply({ ...(await render("")), flags: MessageFlags.Ephemeral });
  const message = await button.fetchReply();
  const collector = message.createMessageComponentCollector({ time: 10 * 60_000, filter: (i) => i.user.id === button.user.id });
  collector.on("collect", bindGuildScope(async (i: MessageComponentInteraction) => {
    if (busy) { await i.reply({ content: "Wait for the current change. / Attends la fin du changement.", flags: MessageFlags.Ephemeral }); return; }
    busy = true;
    try {
      if (!await checkCoreAccess(i, coreId)) return;
      await i.deferUpdate();
      let note = "";
      let changed = false;
      if (i.customId === "corechar:player" && i.isUserSelectMenu()) {
        const member = await prisma.member.findFirst({ where: { guildId, discordUserId: i.values[0] ?? "" } });
        memberId = member?.id ?? null;
        page = 0; visible = new Set();
        if (!memberId) note = "That player is not in this core.";
      } else if (memberId && i.customId === `corechar:main:${memberId}:${page}` && i.isStringSelectMenu()) {
        const pick = i.values[0] ?? NO_CHARACTER;
        if (pick !== NO_CHARACTER && !visible.has(pick)) throw new Error("Reopen the character picker before changing this selection.");
        const character = pick === NO_CHARACTER ? null : await prisma.character.findFirst({ where: { id: pick, memberId } });
        if (pick !== NO_CHARACTER && !character) throw new Error("That character is no longer linked. Reopen the character picker.");
        await coreService.setCharacter(guildId, coreId, memberId, character?.id ?? null);
        changed = true;
        note = character ? `Brings ${characterName(character)}.` : "Character cleared.";
      } else if (memberId && i.customId === `corechar:backups:${memberId}:${page}` && i.isStringSelectMenu()) {
        const count = await coreService.replaceBackupPage(guildId, coreId, memberId, [...visible], i.values, backupRole);
        changed = true;
        note = `${count} backup character(s) on this page.`;
      } else if (memberId && i.isButton() && i.customId === `corechar:next:${memberId}:${page}`) {
        page++;
      } else if (memberId && i.isButton() && i.customId === `corechar:previous:${memberId}:${page}`) {
        page = Math.max(0, page - 1);
      } else {
        note = "This selection is outdated. Review the current page. / Ce choix est périmé; vérifie la page actuelle.";
      }
      if (changed) await refresh();
      await i.editReply(await render(note));
    } catch (error) {
      await i.followUp({ content: `That didn't work: ${error instanceof Error ? error.message : String(error)}`, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    } finally { busy = false; }
  }));
}
