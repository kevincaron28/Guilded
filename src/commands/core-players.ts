import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, StringSelectMenuBuilder,
  type MessageComponentInteraction
} from "discord.js";
import type { RaidRole } from "../generated/prisma/client.js";
import { prisma } from "../database.js";
import { bindGuildScope } from "../services/guild-scope.js";
import { createRaidCoreService } from "../services/raid-core.js";
import { createAuditService } from "../services/audit.js";
import { classSpecs, findClassSpec, withCoreSpec } from "../services/core-spec.js";
import { SPEC_ROLE_EMOJI, specRole } from "../services/dps-kind.js";
import { specDisplayName } from "../wow-specializations.js";
import { t } from "../i18n.js";
import { characterName } from "../services/character-display.js";
import { currentEdition } from "../services/edition-context.js";
import { checkCoreAccess } from "./core-access.js";

// "Players: role & spec" (owner, 21 December 2026: "the officer or raid leader is the final boss that
// decides what goes where in a core"). One private message: pick a player of the core, then change their
// role, their place (main roster or bench) and the spec they play in this core, each with one menu.
// Opened from /core edit and from the Officer button on the core's roster post. Every pick re-checks
// the clicker's access, is saved at once, refreshes the roster post and is written to the audit log.

type Lang = "en" | "fr";
const pick = (lang: Lang, en: string, fr: string) => (lang === "fr" ? fr : en);
const PAGE = 25;
const OWN_SPEC = "__own__";
const ROLE: Record<RaidRole, { en: string; fr: string; emoji: string }> = {
  TANK: { en: "Tank", fr: "Tank", emoji: "🛡️" },
  HEALER: { en: "Healer", fr: "Heal", emoji: "💚" },
  DPS: { en: "DPS", fr: "DPS", emoji: "⚔️" }
};
type Place = "main" | "bench" | "trial";

const coreService = createRaidCoreService(prisma);

type Spot = Awaited<ReturnType<typeof coreService.byIdOrName>>["members"][number];
const placeOf = (spot: Pick<Spot, "bench" | "trial">): Place => spot.bench ? "bench" : spot.trial ? "trial" : "main";
const placeWord = (lang: Lang, place: Place) => ({
  main: pick(lang, "Main roster", "Roster principal"),
  bench: pick(lang, "Bench (replacement)", "Banc (remplaçant)"),
  trial: pick(lang, "On trial", "À l'essai")
}[place]);

function specLabel(lang: Lang, className: string, spec: string | null | undefined): string {
  const known = findClassSpec(className, spec);
  return known ? specDisplayName(known, lang, true, currentEdition()) : (spec ?? "");
}

function spotLine(lang: Lang, spot: Spot): string {
  const character = spot.character ? withCoreSpec(spot.character, spot.spec) : null;
  const spec = character?.spec ? specLabel(lang, character.className, character.spec) : "";
  return [
    `**${spot.member.displayName}**${spot.character ? ` · ${characterName(spot.character)} (${spot.character.className})` : ""}`,
    `${ROLE[spot.role].emoji} ${ROLE[spot.role][lang]} · ${placeWord(lang, placeOf(spot))}`,
    spec ? `${pick(lang, "Spec", "Spé")}: ${spec}${spot.spec ? ` (${pick(lang, "set by an officer", "choisie par un officier")})` : ` (${pick(lang, "from the game", "du jeu")})`}` : pick(lang, "Spec: not known yet", "Spé : pas encore connue")
  ].join("\n");
}

export async function playersScreen(guildId: string, coreId: string, memberId: string | null, page: number, lang: Lang, note: string) {
  const core = await coreService.byIdOrName(guildId, coreId);
  const spots = [...core.members].sort((a, b) => a.member.displayName.localeCompare(b.member.displayName));
  if (!spots.length) return { content: pick(lang, `${core.name} has no players yet. Add them first.`, `${core.name} n'a pas encore de joueurs. Ajoute-les d'abord.`), components: [] };
  const pages = Math.ceil(spots.length / PAGE);
  page = Math.min(Math.max(0, page), pages - 1);
  const shown = spots.slice(page * PAGE, page * PAGE + PAGE);
  const spot = memberId ? spots.find((entry) => entry.memberId === memberId) ?? null : null;

  const playerMenu = new StringSelectMenuBuilder().setCustomId(`corepl:player:${page}`)
    .setPlaceholder(pick(lang, "Pick a player of this core", "Choisis un joueur du core"))
    .addOptions(shown.map((entry) => {
      const character = entry.character ? withCoreSpec(entry.character, entry.spec) : null;
      const details = [ROLE[entry.role][lang], placeOf(entry) === "main" ? "" : placeWord(lang, placeOf(entry)),
        character?.spec ? specLabel(lang, character.className, character.spec) : ""].filter(Boolean).join(" · ");
      return {
        label: `${entry.member.displayName}${entry.character ? ` · ${characterName(entry.character)}` : ""}`.slice(0, 100),
        description: details.slice(0, 100), value: entry.memberId, emoji: ROLE[entry.role].emoji, default: entry.memberId === spot?.memberId
      };
    }));
  const rows: ActionRowBuilder<StringSelectMenuBuilder | ButtonBuilder>[] = [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(playerMenu)];

  if (spot) {
    rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(`corepl:role:${spot.memberId}`)
      .setPlaceholder(pick(lang, "Role in this core", "Rôle dans ce core"))
      .addOptions((["TANK", "HEALER", "DPS"] as const).map((role) => ({ label: ROLE[role][lang], value: role, emoji: ROLE[role].emoji, default: spot.role === role })))));
    const places: Place[] = spot.trial && !spot.bench ? ["trial", "main", "bench"] : ["main", "bench"];
    rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(`corepl:place:${spot.memberId}`)
      .setPlaceholder(pick(lang, "Main roster or bench", "Roster principal ou banc"))
      .addOptions(places.map((place) => ({
        label: place === "main" && spot.trial && !spot.bench ? pick(lang, "Main roster (ends the trial)", "Roster principal (fin de l'essai)") : placeWord(lang, place),
        value: place, default: placeOf(spot) === place
      })))));
    if (spot.character) {
      const reported = spot.character.spec ? specLabel(lang, spot.character.className, spot.character.spec) : "";
      rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(`corepl:spec:${spot.memberId}`)
        .setPlaceholder(pick(lang, "Spec they play in this core", "Spé jouée dans ce core"))
        .addOptions(
          { label: (reported ? pick(lang, `Their own spec (now ${reported})`, `Leur propre spé (en ce moment ${reported})`) : pick(lang, "Their own spec (from the game)", "Leur propre spé (du jeu)")).slice(0, 100), value: OWN_SPEC, default: !spot.spec },
          ...classSpecs(spot.character.className).map((spec) => ({ label: specDisplayName(spec, lang, true, currentEdition()), description: t(lang, `role.${specRole(spec)}` as const),
            emoji: SPEC_ROLE_EMOJI[specRole(spec)], value: spec.name, default: spot.spec === spec.name }))
        )));
    }
  }
  if (pages > 1) {
    rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`corepl:page:${page - 1}`).setLabel(pick(lang, "Previous", "Précédents")).setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
      new ButtonBuilder().setCustomId(`corepl:page:${page + 1}`).setLabel(pick(lang, "Next", "Suivants")).setStyle(ButtonStyle.Secondary).setDisabled(page >= pages - 1)));
  }
  const content = [
    `⚜️ **${core.name}** · ${pick(lang, "players: role, place and spec", "joueurs : rôle, place et spé")}`,
    spot ? spotLine(lang, spot) : pick(lang, "Pick a player, then change their role, their place or the spec they play here. Your choice wins over the game's spec on the roster and on this core's raid sign-ups.",
      "Choisis un joueur, puis change son rôle, sa place ou la spé jouée ici. Ton choix passe avant la spé du jeu sur le roster et aux inscriptions des raids de ce core."),
    spot && !spot.character ? pick(lang, "-# Set the character they bring (Characters button in /core edit) to choose a spec.", "-# Choisis d'abord leur personnage (bouton Characters de /core edit) pour choisir une spé.") : "",
    pages > 1 ? `-# ${pick(lang, "Page", "Page")} ${page + 1}/${pages}` : "",
    note ? `**${pick(lang, "Last change", "Dernier changement")}:** ${note}` : ""
  ].filter(Boolean).join("\n");
  return { content, components: rows };
}

export interface PlayerChange { role?: RaidRole; bench?: boolean; spec?: string | null }

// Turns a menu pick into the change to save; null when the pick is not a change for this player.
export function playerChange(customId: string, value: string, memberId: string | null): PlayerChange | null {
  if (!memberId) return null;
  if (customId === `corepl:role:${memberId}` && (value === "TANK" || value === "HEALER" || value === "DPS")) return { role: value };
  if (customId === `corepl:place:${memberId}`) return value === "bench" ? { bench: true } : value === "main" ? { bench: false } : {};
  if (customId === `corepl:spec:${memberId}`) return { spec: value === OWN_SPEC ? null : value };
  return null;
}

export async function runCorePlayerEditor(button: MessageComponentInteraction, guildId: string, coreId: string, lang: Lang, refresh: () => Promise<void>): Promise<void> {
  let memberId: string | null = null;
  let page = 0, busy = false;
  await button.reply({ ...(await playersScreen(guildId, coreId, null, page, lang, "")), flags: MessageFlags.Ephemeral });
  const message = await button.fetchReply();
  const collector = message.createMessageComponentCollector({ time: 15 * 60_000, filter: (i) => i.user.id === button.user.id });
  collector.on("collect", bindGuildScope(async (i: MessageComponentInteraction) => {
    if (busy) { await i.reply({ content: pick(lang, "Wait for the current change.", "Attends la fin du changement."), flags: MessageFlags.Ephemeral }); return; }
    busy = true;
    try {
      if (!await checkCoreAccess(i, coreId)) return;
      await i.deferUpdate();
      let note = "";
      if (i.isButton() && i.customId.startsWith("corepl:page:")) {
        page = Number(i.customId.split(":")[2]) || 0;
      } else if (i.isStringSelectMenu() && i.customId.startsWith("corepl:player:")) {
        memberId = i.values[0] ?? null;
      } else if (i.isStringSelectMenu()) {
        const change = playerChange(i.customId, i.values[0] ?? "", memberId);
        if (!change) note = pick(lang, "That menu is out of date; pick the player again.", "Ce menu est périmé; choisis le joueur de nouveau.");
        else if (Object.keys(change).length) {
          const { spot, roleChanged, specCleared } = await coreService.setSpot(guildId, coreId, memberId!, change);
          await createAuditService(prisma).record({ guildId, actorId: i.user.id, action: "CORE_OFFICER", entityId: coreId,
            metadata: { change: "player", memberId: spot.memberId, role: spot.role, bench: spot.bench, spec: spot.spec ?? null } });
          note = [
            `${spot.member.displayName}: ${ROLE[spot.role][lang]} · ${placeWord(lang, placeOf(spot))}${spot.spec ? ` · ${specLabel(lang, spot.character?.className ?? "", spot.spec)}` : ""}`,
            change.spec !== undefined && roleChanged ? pick(lang, `(role follows the spec: ${ROLE[spot.role][lang]})`, `(le rôle suit la spé : ${ROLE[spot.role][lang]})`) : "",
            specCleared ? pick(lang, "(their core spec did not fit the new role and was cleared)", "(leur spé du core ne convenait plus au rôle et a été retirée)") : ""
          ].filter(Boolean).join(" ");
          await refresh();
        }
      }
      await i.editReply(await playersScreen(guildId, coreId, memberId, page, lang, note));
    } catch (error) {
      await i.followUp({ content: `${pick(lang, "That didn't work", "Ça n'a pas marché")}: ${error instanceof Error ? error.message : String(error)}`, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    } finally { busy = false; }
  }));
}
