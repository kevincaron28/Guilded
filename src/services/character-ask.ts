import { ActionRowBuilder, ButtonBuilder, ButtonStyle, escapeMarkdown, type Client } from "discord.js";
import type { PrismaClient, UnclaimedCharacter } from "../generated/prisma/client.js";
import { asLang, t, type Lang } from "../i18n.js";
import { characterKey } from "../../companion/character-identity.mjs";
import { linkedCharactersRow, notMineRow } from "./companion-link-dm.js";

// "Is this your character?" (owner, 21 Dec 2026): a name match is never proof. The one exception is a full name, first and
// last, that is exactly one member's Discord name: it links, and tellNameLinked below says so. Players reuse a first name across
// characters ("Lebowski" and "Lebowski Holyroller"), so a Discord name that fits a character only asks its player, and
// nothing links unless they press Yes. Proof still links without asking (the addon reporting the characters of the
// player's own WoW account, a paired companion, an officer). Each character is asked once per member (an ASKED claim);
// "Not mine" is the member's own BLOCKED claim, which automation already respects.

export const ASK_YES = "linked:askyes:"; // + unclaimed character id
export const ASK_NO = "linked:askno:"; // + unclaimed character id
const PER_DM = 5;
const MEMBERS_PER_RUN = 15;

export interface CharacterAsk { memberId: string; discordUserId: string; row: UnclaimedCharacter }
type Db = Pick<PrismaClient, "characterVerifyClaim" | "guildSettings">;

const keyOf = (row: Pick<UnclaimedCharacter, "name" | "realm" | "gameEdition">) => characterKey(row.name, row.realm, row.gameEdition ?? "forever");
const label = (row: Pick<UnclaimedCharacter, "name" | "displayName">) => (row.displayName?.trim() || row.name).slice(0, 60);

/** Whether this member was ever asked about, linked, or declined this character: then nobody asks again. */
export async function everAsked(database: Pick<PrismaClient, "characterVerifyClaim">, guildId: string, memberId: string, row: Pick<UnclaimedCharacter, "name" | "realm" | "gameEdition">): Promise<boolean> {
  return Boolean(await database.characterVerifyClaim.findFirst({ where: { guildId, memberId, nameKey: keyOf(row) }, select: { id: true } }));
}

export function askRows(lang: Lang, rows: readonly Pick<UnclaimedCharacter, "id" | "name" | "displayName">[]): ActionRowBuilder<ButtonBuilder>[] {
  return rows.slice(0, PER_DM).map((row) => new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`${ASK_YES}${row.id}`).setLabel(t(lang, "ask.yes", { name: label(row) }).slice(0, 80)).setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`${ASK_NO}${row.id}`).setLabel(t(lang, "ask.no")).setStyle(ButtonStyle.Secondary)));
}

/**
 * One DM per member with a Yes / Not mine pair for each character (five at most; the rest are asked on a later run).
 * Marked ASKED before sending, so a closed DM or a crash never repeats it. Never throws. Returns how many were asked.
 */
export async function askOwners(client: Pick<Client, "users"> | null | undefined, database: Db, guildId: string, asks: readonly CharacterAsk[]): Promise<number> {
  if (!client || !asks.length) return 0;
  try {
    const settings = await database.guildSettings.findUnique({ where: { guildId }, select: { language: true } });
    const lang = asLang(settings?.language);
    const byMember = new Map<string, CharacterAsk[]>();
    for (const ask of asks) if (!byMember.get(ask.memberId)?.some((other) => other.row.id === ask.row.id)) byMember.set(ask.memberId, [...(byMember.get(ask.memberId) ?? []), ask]);
    let asked = 0;
    for (const list of [...byMember.values()].slice(0, MEMBERS_PER_RUN)) {
      const shown = list.slice(0, PER_DM);
      for (const ask of shown) {
        await database.characterVerifyClaim.upsert({
          where: { guildId_memberId_nameKey: { guildId, memberId: ask.memberId, nameKey: keyOf(ask.row) } },
          create: { guildId, memberId: ask.memberId, nameKey: keyOf(ask.row), status: "ASKED" }, update: {}
        });
      }
      const names = shown.map((ask) => `• **${escapeMarkdown(label(ask.row))}**${ask.row.level ? ` (${ask.row.className} ${ask.row.level})` : ""}`).join("\n");
      await client.users.send(shown[0]!.discordUserId, { content: `${t(lang, "ask.intro")}\n${names}\n${t(lang, "ask.how")}`, components: askRows(lang, shown.map((ask) => ask.row)), allowedMentions: { parse: [] } })
        .catch(() => undefined);
      asked += shown.length;
    }
    return asked;
  } catch (error) {
    console.warn("Asking character owners failed", error);
    return 0;
  }
}

type TellDb = Pick<PrismaClient, "guildSettings" | "character" | "memberLinkNotice">;

/**
 * A full Discord name linked characters without asking (character-autolink.ts): one private message per member names them, with
 * a "Not mine" button each. It unlinks after a private confirm step and records the same refusal as the question's "Not mine"
 * (companion-link-dm.ts), so no automation links it back. No answer keeps the link, and so do closed private messages.
 * It says what was already done and carries the only undo, so the switches for the "Link these characters?" offers
 * (GuildSettings.claimDmEnabled, Member.claimDmOff) don't hold it back, the same as the companion's link message. Never throws.
 */
export async function tellNameLinked(client: Pick<Client, "users"> | null | undefined, database: TellDb, place: { guildId: string; server: string },
  links: readonly { memberId: string; discordUserId: string; character: { id: string; name: string; displayName: string | null } }[]): Promise<void> {
  if (!client || !links.length) return;
  try {
    const lang = asLang((await database.guildSettings.findUnique({ where: { guildId: place.guildId }, select: { language: true } }))?.language);
    const byMember = new Map<string, (typeof links)[number][]>();
    for (const link of links) byMember.set(link.memberId, [...(byMember.get(link.memberId) ?? []), link]);
    for (const [memberId, list] of byMember) {
      // Told here: the companion's "newly linked" message (MemberLinkNotice) must not announce the same characters again.
      const notice = await database.memberLinkNotice.findUnique({ where: { memberId } });
      const known = notice ? notice.characterIds.split(",") : (await database.character.findMany({ where: { memberId }, select: { id: true } })).map((row) => row.id);
      const characterIds = [...new Set([...known, ...list.map((link) => link.character.id)])].filter(Boolean).join(",");
      await database.memberLinkNotice.upsert({ where: { memberId }, create: { memberId, characterIds }, update: { characterIds, notifiedAt: new Date() } });
      const names = list.map((link) => `**${escapeMarkdown(label(link.character))}**`).join(", ");
      await client.users.send(list[0]!.discordUserId, {
        content: t(lang, "namelink.dm", { names, server: escapeMarkdown(place.server) }).slice(0, 1990),
        components: [notMineRow(lang, list.map((link) => link.character)), linkedCharactersRow(lang)], allowedMentions: { parse: [] }
      }).catch(() => undefined);
    }
  } catch (error) {
    console.warn("Telling members about a name link failed", error);
  }
}

type AnswerDb = Pick<PrismaClient, "unclaimedCharacter" | "member" | "characterVerifyClaim" | "guildSettings">;

/** Yes links the character to the member who pressed it (as /character link would); Not mine records their "no". */
export async function answerAsk(database: AnswerDb, discordUserId: string, customId: string): Promise<string> {
  const yes = customId.startsWith(ASK_YES);
  const id = customId.slice((yes ? ASK_YES : ASK_NO).length);
  const row = await database.unclaimedCharacter.findUnique({ where: { id } });
  if (!row) return `${t("en", "ask.gone")}\n${t("fr", "ask.gone")}`;
  const settings = await database.guildSettings.findUnique({ where: { guildId: row.guildId }, select: { language: true } });
  const lang = asLang(settings?.language);
  const member = await database.member.findFirst({ where: { guildId: row.guildId, discordUserId }, select: { id: true } });
  if (!member) return t(lang, "ask.gone");
  const name = escapeMarkdown(label(row));
  if (!yes) {
    await database.characterVerifyClaim.upsert({
      where: { guildId_memberId_nameKey: { guildId: row.guildId, memberId: member.id, nameKey: keyOf(row) } },
      create: { guildId: row.guildId, memberId: member.id, nameKey: keyOf(row), status: "BLOCKED" }, update: { status: "BLOCKED" }
    });
    return t(lang, "ask.declined", { name });
  }
  // Loaded here: character-autolink imports this file.
  const { claimCharacter } = await import("./character-autolink.js");
  const { refreshDefaultMain } = await import("./character-main.js");
  try {
    await claimCharacter(database as never, row.guildId, member.id, row.id);
  } catch (error) {
    return error instanceof Error ? error.message : t(lang, "ask.gone");
  }
  await refreshDefaultMain(database as never, row.guildId, member.id).catch(() => false);
  return t(lang, "ask.linked", { name });
}
