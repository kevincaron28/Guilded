import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, escapeMarkdown, MessageFlags, ModalBuilder, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle,
  type ChatInputCommandInteraction, type MessageComponentInteraction, type ModalSubmitInteraction
} from "discord.js";
import { prisma } from "../database.js";
import type { Character, RaidRole, UnclaimedCharacter } from "../generated/prisma/client.js";
import { asLang, type Lang } from "../i18n.js";
import { characterName } from "../services/character-display.js";
import { findTypedCharacter, linkForPlayer } from "../services/officer-link.js";
import { CharacterNeededError } from "../services/signup-character.js";
import { checkCoreAccess, hasCurrentPermission } from "./core-access.js";

// An officer changes someone else's core spot (/core add, /core character, "add players" in /core edit and /core setup) and
// that player has no fitting linked character (Kevin, 27 Dec 2026: the reply spoke as if HE had no character). One private
// message names the player, says which case it is, and finishes the job there:
//   • one of the player's own linked characters, from a menu;
//   • "Link a character": the officer types its name, the reported character is linked (as /officer character link does)
//     and the change goes through with the role and bench already chosen.
// Linking stays with Officers and Guild Masters, checked on every press; a Raid Leader or core officer without that right
// sees who to ask. A character another member holds is never taken: the message points to /officer character move.

type Interaction = ChatInputCommandInteraction | MessageComponentInteraction;
type Press = MessageComponentInteraction | ModalSubmitInteraction;

export interface PlayerPrompt {
  guildId: string;
  /** The core being changed: its own officers may answer too. */
  core: { id: string; name: string };
  memberId: string;
  /** The player's Discord name, as people see it. */
  player: string;
}

export interface PickedCharacter {
  character: Character;
  /** Linked just now, by the button. */
  linked: boolean;
  /** The player's Discord name (PlayerPrompt.player). */
  player: string;
  lang: Lang;
  /** Replaces the private message with the result (its buttons go away). */
  done(content: string): Promise<void>;
}

const WAIT_MS = 10 * 60_000;
const MENU = 25;
const pick = (lang: Lang, en: string, fr: string) => (lang === "fr" ? fr : en);
const bold = (text: string) => `**${escapeMarkdown(text)}**`;
const describe = (row: Pick<UnclaimedCharacter, "realm" | "className" | "level">) => `${row.className}${row.level ? ` ${row.level}` : ""} · ${row.realm}`.slice(0, 100);

interface Screen { note: string; found: UnclaimedCharacter[] }

/** What the officer reads first: which of the situations this is. */
export function situation(lang: Lang, prompt: Pick<PlayerPrompt, "player" | "core">, own: number, asked: { name: string; holder: string | null } | null): string {
  const player = bold(prompt.player), core = bold(prompt.core.name);
  const typed = !asked ? "" : asked.holder
    ? pick(lang, `${bold(asked.name)} is linked to ${bold(asked.holder)}, not to ${player}.`, `${bold(asked.name)} est lié à ${bold(asked.holder)}, pas à ${player}.`)
    : own ? pick(lang, `${bold(asked.name)} isn't one of ${player}'s linked characters.`, `${bold(asked.name)} n'est pas un des personnages liés de ${player}.`) : "";
  const need = own
    ? pick(lang, `Which character does ${player} bring to ${core}?`, `Quel personnage ${player} amène-t-il dans ${core} ?`)
    : pick(lang, `${player} has no linked character to bring to ${core} yet.`, `${player} n'a pas encore de personnage lié à amener dans ${core}.`);
  return [typed, need].filter(Boolean).join("\n");
}

/** The next step under it: the button for an officer, who to ask for anyone else. */
export function linkHelp(lang: Lang, player: string, officer: boolean): string {
  return officer
    ? pick(lang, "Press **Link a character** and type its name. I'll finish the rest with what you already chose.", "Appuie sur **Lier un personnage** et écris son nom. Je termine le reste avec ce que tu as déjà choisi.")
    : pick(lang, `Only Officers and Guild Masters can link someone else's character: ask one to use \`/officer character link\`. ${bold(player)} can also send me the character's full name in a private message.`,
      `Seuls les officiers et le maître de guilde peuvent lier le personnage d'un autre : demande-leur d'utiliser \`/officer character link\`. ${bold(player)} peut aussi m'envoyer le nom complet du personnage en message privé.`);
}

export const unknownText = (lang: Lang, typed: string, player: string) => pick(lang,
  `I don't know ${bold(typed)} yet: no addon or companion has reported it. Check the spelling (first and last name). If it's right, ${bold(player)} can add it with \`/character add\`, or send me its full name in a private message.`,
  `Je ne connais pas encore ${bold(typed)} : aucun addon ni compagnon ne l'a signalé. Vérifie l'orthographe (prénom et nom). Si c'est bon, ${bold(player)} peut l'ajouter avec \`/character add\`, ou m'envoyer son nom complet en message privé.`);
export const otherText = (lang: Lang, name: string, holder: string, player: string) => pick(lang,
  `${bold(name)} is linked to ${bold(holder)}, so I left it there. If it's really ${bold(player)}'s, move it with \`/officer character move\`.`,
  `${bold(name)} est lié à ${bold(holder)}, je l'ai donc laissé là. S'il est vraiment à ${bold(player)}, déplace-le avec \`/officer character move\`.`);
const unlinkedText = (lang: Lang, name: string) => pick(lang,
  `${bold(name)} was unlinked before and kept its history. Bring it back with \`/officer character move\`.`,
  `${bold(name)} a déjà été délié et a gardé son historique. Ramène-le avec \`/officer character move\`.`);

// The command's `character` option carries a character's id when it was picked from the list, and the list shows the
// officer's own characters until a player is chosen: say its name, and whose it is.
async function askedCharacter(guildId: string, memberId: string, typed: string | null | undefined): Promise<{ name: string; holder: string | null } | null> {
  const value = typed?.trim();
  if (!value) return null;
  const byId = await prisma.character.findFirst({ where: { id: value, member: { guildId } }, include: { member: { select: { displayName: true } } } });
  if (byId) return { name: characterName(byId), holder: byId.memberId === memberId ? null : byId.member.displayName };
  const found = await findTypedCharacter(prisma, guildId, memberId, value);
  return { name: value, holder: found.kind === "other" ? found.character.member.displayName : null };
}

/** Asks the officer which character the player brings, or links one. Null: nothing was picked, and the message says so. */
export async function askPlayerCharacter(interaction: Interaction, prompt: PlayerPrompt, typed?: string | null): Promise<PickedCharacter | null> {
  const acknowledged = interaction.replied || interaction.deferred;
  if (!acknowledged) await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const { guildId, memberId, player } = prompt;
  const [settings, own, asked] = await Promise.all([
    prisma.guildSettings.findUnique({ where: { guildId }, select: { language: true } }),
    prisma.character.findMany({ where: { memberId, member: { guildId } }, orderBy: [{ isMain: "desc" }, { name: "asc" }, { realm: "asc" }], take: MENU }),
    askedCharacter(guildId, memberId, typed)
  ]);
  const lang = asLang(settings?.language);
  const officer = hasCurrentPermission(interaction, "officer");
  const text = (en: string, fr: string) => pick(lang, en, fr);
  let screen: Screen = { note: "", found: [] };

  const render = () => {
    const rows: ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[] = [];
    const menu = (id: string, placeholder: string, options: { label: string; description: string; value: string }[]) =>
      rows.push(new ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(id).setPlaceholder(placeholder.slice(0, 150)).addOptions(options)));
    if (screen.found.length) menu("corelink:found", text("Reported characters: pick the right one", "Personnages signalés : choisis le bon"),
      screen.found.slice(0, MENU).map((row) => ({ label: characterName(row).slice(0, 100), description: describe(row), value: row.id })));
    if (own.length) menu("corelink:own", text(`${player}'s linked characters`, `Personnages liés de ${player}`),
      own.map((row) => ({ label: characterName(row).slice(0, 100), description: describe(row), value: row.id })));
    const buttons: ButtonBuilder[] = [];
    if (officer) buttons.push(new ButtonBuilder().setCustomId("corelink:link").setLabel(text("Link a character", "Lier un personnage")).setStyle(ButtonStyle.Primary));
    if (officer || own.length) buttons.push(new ButtonBuilder().setCustomId("corelink:skip").setLabel(text("Not now", "Pas maintenant")).setStyle(ButtonStyle.Secondary));
    if (buttons.length) rows.push(new ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>().addComponents(...buttons));
    return {
      content: [situation(lang, prompt, own.length, asked), linkHelp(lang, player, officer), screen.note ? `\n⚠️ ${screen.note}` : ""].filter(Boolean).join("\n").slice(0, 2000),
      components: rows, allowedMentions: { parse: [] as never[] }
    };
  };

  const message = acknowledged ? await interaction.followUp({ ...render(), flags: MessageFlags.Ephemeral, fetchReply: true }) : await interaction.editReply(render());
  // Nothing to press: this member can't link, and the player has nothing to pick from.
  if (!officer && !own.length) return null;

  const show = async () => { await interaction.webhook.editMessage(message.id, render()); };
  const finish = async (content: string) => { await interaction.webhook.editMessage(message.id, { content: content.slice(0, 2000), components: [], allowedMentions: { parse: [] } }); };
  const picked = (character: Character, linked: boolean): PickedCharacter => ({ character, linked, player, lang, done: finish });
  const formId = `corelink:form:${message.id}`;
  const deadline = Date.now() + WAIT_MS;
  const left = () => Math.max(1, deadline - Date.now());
  // A dismissed form tells nobody: the buttons stay live while one is open, and one waiter takes whichever form is sent.
  let press: Promise<Press | null> | null = null;
  let form: Promise<Press | null> | null = null;

  while (Date.now() < deadline) {
    press ??= message.awaitMessageComponent({ time: left(), filter: (value) => value.user.id === interaction.user.id && value.customId.startsWith("corelink:") }).catch(() => null);
    const event: Press | null = await Promise.race(form ? [press, form] : [press]);
    if (!event) break;
    if (event.isModalSubmit()) form = null;
    else press = null;

    if (!await checkCoreAccess(event, prompt.core.id)) { await finish(text("Nothing was changed.", "Rien n'a changé.")); return null; }
    if (event.customId === "corelink:skip") {
      await event.deferUpdate();
      await finish(text(`Nothing was changed for ${bold(player)}.`, `Rien n'a changé pour ${bold(player)}.`));
      return null;
    }
    if (event.customId === "corelink:own" && event.isStringSelectMenu()) {
      await event.deferUpdate();
      const character = await prisma.character.findFirst({ where: { id: event.values[0] ?? "", memberId, member: { guildId } } });
      if (character) return picked(character, false);
      screen = { note: text("That character isn't linked to them any more.", "Ce personnage n'est plus lié à ce joueur."), found: [] };
      await show();
      continue;
    }
    // Everything below links: Officers and Guild Masters only, with the roles they have at this moment.
    if (!hasCurrentPermission(event, "officer")) {
      await event.reply({ content: linkHelp(lang, player, false), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
      continue;
    }
    if (event.customId === "corelink:link" && event.isButton()) {
      const field = new TextInputBuilder().setCustomId("name").setLabel(text("Character's full name", "Nom complet du personnage")).setPlaceholder(text("First Last", "Prénom Nom"))
        .setStyle(TextInputStyle.Short).setMinLength(2).setMaxLength(64).setRequired(true);
      if (asked && !asked.holder && asked.name.length >= 2) field.setValue(asked.name.slice(0, 64));
      await event.showModal(new ModalBuilder().setCustomId(formId).setTitle(text(`Link to ${player}`, `Lier à ${player}`).slice(0, 45))
        .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(field)));
      form ??= event.awaitModalSubmit({ time: left(), filter: (value) => value.user.id === interaction.user.id && value.customId === formId }).catch(() => null);
      continue;
    }

    let rowId: string | null = null;
    if (event.isModalSubmit()) {
      await event.deferUpdate();
      const name = event.fields.getTextInputValue("name").trim();
      const found = await findTypedCharacter(prisma, guildId, memberId, name);
      if (found.kind === "own") return picked(found.character, false);
      if (found.kind === "exact") rowId = found.row.id;
      else {
        const note = found.kind === "choose" ? text(`These reported characters look like ${bold(name)}: pick the right one below.`, `Ces personnages signalés ressemblent à ${bold(name)} : choisis le bon ci-dessous.`)
          : found.kind === "other" ? otherText(lang, characterName(found.character), found.character.member.displayName, player)
            : found.kind === "unlinked" ? unlinkedText(lang, characterName(found.character)) : unknownText(lang, name, player);
        screen = { note, found: found.kind === "choose" ? found.rows : [] };
        await show();
        continue;
      }
    } else if (event.customId === "corelink:found" && event.isStringSelectMenu()) {
      await event.deferUpdate();
      rowId = event.values[0] ?? null;
    }
    if (!rowId) continue;
    const outcome = await linkForPlayer(prisma, guildId, memberId, rowId);
    if (outcome.kind === "linked") return picked(outcome.character, true);
    screen = { found: [], note: outcome.kind === "other" ? otherText(lang, characterName(outcome.character), outcome.character.member.displayName, player)
      : text("That character isn't waiting to be linked any more. Type its name again.", "Ce personnage n'attend plus d'être lié. Écris son nom de nouveau.") };
    await show();
  }
  await finish(text(`Time's up: nothing was changed for ${bold(player)}.`, `Temps écoulé : rien n'a changé pour ${bold(player)}.`));
  return null;
}

/**
 * Runs an officer's change for a player. When it needs a character the player doesn't have, asks for one (or links it) and
 * runs the same change again with it. Null: nothing was changed and the officer was told why. `picked` is set when the
 * officer was asked: the result then goes to `picked.done`, not to a new reply.
 */
export async function withPlayerCharacter<T>(interaction: Interaction, prompt: () => Promise<PlayerPrompt>, typed: string | null | undefined,
  run: (character: string | null) => Promise<T>): Promise<{ result: T; picked: PickedCharacter | null } | null> {
  let wanted = typed;
  try {
    return { result: await run(typed ?? null), picked: null };
  } catch (error) {
    if (!(error instanceof CharacterNeededError)) throw error;
    if (error.reason === "ambiguous") wanted = null; // the name is theirs, on several realms: the menu settles it
  }
  const asked = await prompt();
  const picked = await askPlayerCharacter(interaction, asked, wanted);
  if (!picked) return null;
  try {
    return { result: await run(picked.character.id), picked };
  } catch (error) {
    // Linked, but refused for another reason (its realm, a deleted core): say both.
    const reason = error instanceof Error ? error.message : String(error);
    const name = bold(characterName(picked.character)), player = bold(asked.player);
    await picked.done(`${picked.linked ? pick(picked.lang, `Linked ${name} to ${player}, but the change did not go through:`, `${name} est maintenant lié à ${player}, mais le changement n'a pas passé :`)
      : pick(picked.lang, "The change did not go through:", "Le changement n'a pas passé :")} ${reason}`);
    return null;
  }
}

/** "Linked **X** to **Player**.", said before the result when the button linked it. */
export const linkedLine = (picked: PickedCharacter): string => picked.linked
  ? pick(picked.lang, `🔗 Linked ${bold(characterName(picked.character))} to ${bold(picked.player)}.\n`, `🔗 ${bold(characterName(picked.character))} est maintenant lié à ${bold(picked.player)}.\n`) : "";

const ROLE: Record<RaidRole, { en: string; fr: string }> = { TANK: { en: "Tank", fr: "Tank" }, HEALER: { en: "Healer", fr: "Heal" }, DPS: { en: "DPS", fr: "DPS" } };

/** The result of an add that went through this message: the link, then the spot, in the server's language. */
export function addedText(picked: PickedCharacter, core: string, role: RaidRole, bench: boolean, elsewhere: string): string {
  const { lang, player } = picked, name = bold(characterName(picked.character));
  const place = `${ROLE[role][lang]}${bench ? pick(lang, ", bench", ", banc") : ""}`;
  return linkedLine(picked) + pick(lang,
    `✅ ${bold(player)} is in ${bold(core)} with ${name} (${place}).${elsewhere ? ` Also in: ${elsewhere}.` : ""}`,
    `✅ ${bold(player)} est dans ${bold(core)} avec ${name} (${place}).${elsewhere ? ` Aussi dans : ${elsewhere}.` : ""}`);
}
