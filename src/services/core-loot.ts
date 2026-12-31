import type { Guild as DiscordGuild } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { asLang, type Lang } from "../i18n.js";
import { asLootMode, coreLootText, extraLootRules } from "./core-rules.js";
import { enqueueDiscordJob } from "./discord-jobs.js";
import { lootText } from "./open-raid.js";

// One loot method per raid core (31 December 2026). RaidCore.lootMode (or the guild's default while a core has none) is the
// only place it is kept: the core card, every raid of the core, its recruiting post, the website, the phone app and the
// addon read it from there. The command or button that changes it calls `refreshCoreLoot`, so posts already up follow.

type Db = PrismaClient;
type LootCore = { lootMode: string | null; reservesPerPlayer?: number | null };
const pick = (lang: Lang, en: string, fr: string) => (lang === "fr" ? fr : en);

/** The loot line of a raid's post: a core raid shows its core's method, an open raid the one picked for it, any other raid none. */
export function raidLootLine(lang: Lang, raid: { open: boolean; lootMethod: string | null; lootDefault?: boolean }, core: LootCore | null, guildLootMode?: string | null): string | null {
  if (core) return coreLootText(lang, asLootMode(core.lootMode ?? guildLootMode), core.reservesPerPlayer);
  return raid.open || raid.lootMethod ? lootText(lang, raid.lootMethod, raid.lootDefault, raid.open) : null;
}

const LOOT_LINE: Record<Lang, string> = { en: "💰 **Loot:** ", fr: "💰 **Butin :** " };
/** The recruiting post's loot line: the core's method, then its extra rules when it has some. */
export function recruitLootLine(core: LootCore & { lootRulesNote: string | null }, guildLootMode: string | null | undefined, lang: Lang): string {
  const extra = extraLootRules(core.lootRulesNote)?.replace(/\s+/g, " ").slice(0, 300);
  return `${LOOT_LINE[lang]}${coreLootText(lang, asLootMode(core.lootMode ?? guildLootMode), core.reservesPerPlayer)}.${extra ? ` ${extra}` : ""}`;
}

/** A posted recruiting text with its loot line brought up to date, or null when nothing changes (or an officer removed the line). */
export function withLootLine(content: string, line: string): string | null {
  const lines = content.split("\n");
  const at = lines.findIndex((text) => text.startsWith(LOOT_LINE.en) || text.startsWith(LOOT_LINE.fr));
  if (at < 0 || lines[at] === line) return null;
  lines[at] = line;
  const next = lines.join("\n");
  return next.length > 2000 ? null : next;
}

export interface LootRefresh { card: boolean; raids: number; recruitPost: "updated" | "none" | "failed" }

/** Brings a core's posts in line after its method changed: its card now, its upcoming raids' posts through the job queue, its recruiting post in place. */
export async function refreshCoreLoot(discordGuild: DiscordGuild | null, database: Db, guildId: string, coreId: string): Promise<LootRefresh> {
  const { syncCoreRoster } = await import("./raid-core.js");
  const card = await syncCoreRoster(discordGuild, database, guildId, coreId);
  const raids = await database.raid.findMany({ where: { guildId, coreId, isTest: false, status: { in: ["PLANNED", "ACTIVE"] } }, select: { id: true } });
  for (const raid of raids) await enqueueDiscordJob(database, guildId, `raid:${raid.id}`, "RAID_POST", { raidId: raid.id });
  const recruitPost = await refreshRecruitLoot(discordGuild, database, guildId, coreId);
  if (discordGuild && raids.length) {
    // Not awaited: the queue keeps the posts, and delivers them again when Discord is slow.
    void import("./discord-jobs.js").then(({ runDiscordJobs }) => runDiscordJobs(discordGuild.client)).catch((error: unknown) => console.warn("Raid posts not refreshed yet", error));
  }
  return { card, raids: raids.length, recruitPost };
}

async function refreshRecruitLoot(discordGuild: DiscordGuild | null, database: Db, guildId: string, coreId: string): Promise<LootRefresh["recruitPost"]> {
  const core = await database.raidCore.findFirst({ where: { id: coreId, guildId }, select: { lootMode: true, reservesPerPlayer: true, lootRulesNote: true, recruitPostChannelId: true, recruitPostMessageId: true } });
  if (!discordGuild || !core?.recruitPostChannelId || !core.recruitPostMessageId) return "none";
  try {
    const settings = await database.guildSettings.findUnique({ where: { guildId }, select: { lootMode: true, language: true } });
    const channel = await discordGuild.channels.fetch(core.recruitPostChannelId);
    if (!channel?.isTextBased()) return "failed";
    const message = await channel.messages.fetch(core.recruitPostMessageId);
    const content = withLootLine(message.content, recruitLootLine(core, settings?.lootMode, asLang(settings?.language)));
    if (content) await message.edit({ content, allowedMentions: { parse: [] } });
    return "updated";
  } catch (error) {
    // Deleted by hand: there is nothing left to correct.
    return [10003, 10008].includes(Number((error as { code?: unknown }).code)) ? "none" : "failed";
  }
}

/** The private answer after a change: the method now used, what followed, and what was left alone. */
export function coreLootChangedText(lang: Lang, core: { name: string } & LootCore, guildLootMode: string | null | undefined, done: LootRefresh): string {
  const method = coreLootText(lang, asLootMode(core.lootMode ?? guildLootMode), core.reservesPerPlayer);
  const followed = [
    done.card ? pick(lang, "its core card", "sa carte de core") : "",
    done.raids ? pick(lang, `its ${done.raids} upcoming raid${done.raids === 1 ? "" : "s"}`, `ses ${done.raids} raid${done.raids === 1 ? "" : "s"} à venir`) : "",
    done.recruitPost === "updated" ? pick(lang, "its recruiting post", "son message de recrutement") : ""
  ].filter(Boolean);
  return [
    pick(lang, `✅ **${core.name}** now uses **${method}**.`, `✅ **${core.name}** utilise maintenant **${method}**.`),
    followed.length ? pick(lang, `Updated: ${followed.join(", ")}.`, `Mis à jour : ${followed.join(", ")}.`) : "",
    done.recruitPost === "failed" ? pick(lang, "⚠️ I could not edit its recruiting post: post it again from the Recruit button.", "⚠️ Je n'ai pas pu modifier son message de recrutement : republie-le avec le bouton Recruter.") : "",
    pick(lang, "Not changed: the other cores, open raids (each keeps the method picked for it), and the EP, GP and item prices already saved.",
      "Pas changé : les autres cores, les raids ouverts (chacun garde la méthode choisie pour lui), ni les EP, GP et prix déjà enregistrés.")
  ].filter(Boolean).join("\n");
}

/** After the guild's default changed (/config loot-mode): the cores that follow it are refreshed, and the answer names those that keep their own. */
export async function refreshGuildLoot(discordGuild: DiscordGuild | null, database: Db, guildId: string): Promise<{ followed: string[]; own: string[] }> {
  const settings = await database.guildSettings.findUnique({ where: { guildId }, select: { language: true } });
  const lang = asLang(settings?.language);
  const cores = await database.raidCore.findMany({ where: { guildId, archivedAt: null }, select: { id: true, name: true, lootMode: true, reservesPerPlayer: true }, orderBy: { name: "asc" } });
  const followed = cores.filter((core) => !core.lootMode);
  for (const core of followed) await refreshCoreLoot(discordGuild, database, guildId, core.id);
  return {
    followed: followed.map((core) => core.name),
    own: cores.filter((core) => core.lootMode).map((core) => `${core.name} (${coreLootText(lang, asLootMode(core.lootMode), core.reservesPerPlayer)})`)
  };
}

// ---- The +1 count (MS > OS rolls, +1) ------------------------------------------------------------------------------------------
// Kept by the loot history itself: each main-spec item a player wins in a raid is their +1 for that raid. An off-spec win is
// marked on its award (LootAward.pricingSnapshot, no column of its own) and never counts. The next raid starts from zero.

export const PLUS_ONE = "ms-os-plus1";
export const plusOneSnapshot = (offspec: boolean, via: "discord" | "addon") => ({ preset: PLUS_ONE, response: offspec ? "offspec" : "main", via });
const isOffspec = (snapshot: unknown): boolean => typeof snapshot === "object" && snapshot !== null && (snapshot as { response?: unknown }).response === "offspec";

export interface PlusOneRow { memberId: string; name: string; plus: number; offspec: number }
/** Who won what in one raid, the most main-spec items first. */
export async function plusOneCounts(database: Pick<PrismaClient, "lootAward">, guildId: string, raidId: string): Promise<PlusOneRow[]> {
  const awards = await database.lootAward.findMany({ where: { guildId, raidId }, select: { memberId: true, pricingSnapshot: true, member: { select: { displayName: true } } } });
  const rows = new Map<string, PlusOneRow>();
  for (const award of awards) {
    const row = rows.get(award.memberId) ?? { memberId: award.memberId, name: award.member.displayName, plus: 0, offspec: 0 };
    if (isOffspec(award.pricingSnapshot)) row.offspec++; else row.plus++;
    rows.set(award.memberId, row);
  }
  return [...rows.values()].sort((a, b) => b.plus - a.plus || b.offspec - a.offspec || a.name.localeCompare(b.name));
}

/** `/lead loot priority` on a raid with this method: there is no points order, so it shows the +1 count of the raid. */
export function plusOneText(lang: Lang, title: string, rows: PlusOneRow[]): string {
  const head = pick(lang, `🎲 **${title}**: main spec rolls first, and players without a +1 roll before the others.`, `🎲 **${title}** : la spé principale tire en premier, et les joueurs sans +1 passent avant les autres.`);
  if (!rows.length) return `${head}\n${pick(lang, "Nobody has a +1 yet in this raid.", "Personne n'a encore de +1 dans ce raid.")}`;
  return [head, ...rows.slice(0, 40).map((row) => `• ${row.name}: ${row.plus ? `**+${row.plus}**` : "0"}${row.offspec ? ` · ${pick(lang, `${row.offspec} off-spec (not counted)`, `${row.offspec} hors spé (pas compté)`)}` : ""}`)].join("\n").slice(0, 1990);
}
