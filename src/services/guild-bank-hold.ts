import { createHash } from "node:crypto";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, type Client } from "discord.js";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { asLang, type Lang } from "../i18n.js";
import { applyGuildBank, bankUploadSignature, goldText, mergeBankUploads, unstoredBank, type BankUpload, type GuildBankResult } from "./guild-bank.js";

// 3 December 2026 audit (owner decision): guild bank data from someone who is not an officer is held until an officer
// approves it, so one member's saved file cannot write gold history or fake donors. Only what is not stored yet is held;
// an upload that adds nothing asks nobody. One waiting entry per reporter, grown by their later uploads. Officers see it
// in the log channel and in /officer bank list, with Approve and Refuse buttons.

export const BANK_HOLD_PREFIX = "bankhold:";

type Tx = Pick<Prisma.TransactionClient, "guildBankContents" | "guildBankGold" | "guildBankTransaction" | "guildBankHold">;

/** Holds one non-officer upload inside the caller's transaction. `notify` is true when something newly waits. */
export async function holdBankUpload(tx: Tx, guildId: string, reporterKey: string, reportedById: string | null, raw: unknown, now = new Date()): Promise<{ id: string; notify: boolean } | null> {
  const key = { guildId_reporterKey: { guildId, reporterKey } };
  const row = await tx.guildBankHold.findUnique({ where: key });
  const { upload, sameContentsAt } = await unstoredBank(tx, guildId, raw, now, row?.rejectedBefore ?? null);
  // The bank looks exactly as stored: only "as of" moves, which says nothing new about it.
  if (sameContentsAt) await tx.guildBankContents.updateMany({ where: { guildId, observedAt: { lt: sameContentsAt } }, data: { observedAt: sameContentsAt } });
  if (!upload) return null;
  const waiting = row?.pending ? (await unstoredBank(tx, guildId, row.payload, now)).upload : null;
  const merged = waiting ? mergeBankUploads(waiting, upload) : upload;
  const digest = createHash("sha256").update(bankUploadSignature(merged)).digest("hex");
  const payload = merged as unknown as Prisma.InputJsonValue;
  const unchanged = !!row?.pending && row.digest === digest;
  const data = { reportedById, pending: true, payload, digest, revision: row ? row.revision + (unchanged ? 0 : 1) : 1, receivedAt: row?.pending ? row.receivedAt : now, decidedBy: null };
  const saved = await tx.guildBankHold.upsert({ where: key, create: { guildId, reporterKey, ...data }, update: data });
  return { id: saved.id, notify: !row?.pending };
}

export type BankHoldDecision = { state: "gone" } | { state: "changed" } | { state: "refused" } | { state: "approved"; result: GuildBankResult };

/** An officer's answer. `revision` is the one the officer saw: lines added since are shown again first. */
export async function decideBankHold(db: PrismaClient, guildId: string, id: string, revision: number, approve: boolean, officerId: string, now = new Date()): Promise<BankHoldDecision> {
  return db.$transaction(async (tx): Promise<BankHoldDecision> => {
    const row = await tx.guildBankHold.findFirst({ where: { id, guildId } });
    if (!row?.pending) return { state: "gone" };
    if (row.revision !== revision) return { state: "changed" };
    const claimed = await tx.guildBankHold.updateMany({ where: { id, revision, pending: true }, data: { pending: false, decidedBy: officerId, ...(approve ? {} : { rejectedBefore: now }) } });
    if (claimed.count !== 1) return { state: "gone" };
    if (!approve) return { state: "refused" };
    return { state: "approved", result: await applyGuildBank(tx, guildId, row.reportedById, row.payload, now, row.receivedAt) };
  }, { timeout: 60_000, maxWait: 15_000 });
}

const SHOWN_LINES = 10;
/** Names come from a game file: no markdown, mentions or links. */
const plain = (value: string) => value.replace(/[\\*_~`|<>@[\]()#:/]/g, "").slice(0, 80);

/** What is waiting, in words: who sent it and what it would add. */
export function bankHoldText(upload: BankUpload, reporter: string | null, lang: Lang): string {
  const t = (en: string, fr: string) => lang === "fr" ? fr : en;
  const lines = [
    ...upload.moneyLog.map((l) => ({ at: l.at, text: `• ${plain(l.name)}: ${plain(l.type)} ${goldText(l.amount)}` })),
    ...upload.itemLog.map((l) => ({ at: l.at, text: `• ${plain(l.name)}: ${plain(l.type)} ${l.count} × ${plain(l.itemName || `Item ${l.itemId}`)}` }))
  ].sort((a, b) => b.at - a.at);
  const gold = [...upload.gold].sort((a, b) => b.at - a.at)[0];
  const items = upload.contents?.tabs.reduce((sum, tab) => sum + tab.items.length, 0) ?? 0;
  return [
    `🏦 **${t("Guild bank upload waiting for an officer", "Envoi de la banque de guilde en attente d'un officier")}**`,
    `${t("Sent by", "Envoyé par")}: ${reporter ? plain(reporter) : t("an unlinked companion", "un compagnon non lié")}`,
    ...(upload.contents ? [`${t("New contents", "Nouveau contenu")}: ${items} ${t("item stack(s)", "pile(s) d'objets")}${upload.contents.money !== undefined ? ` · ${goldText(upload.contents.money)}` : ""}`] : []),
    ...(gold ? [`${t("Gold reading", "Relevé d'or")}: ${goldText(gold.money)}${upload.gold.length > 1 ? ` (${upload.gold.length})` : ""}`] : []),
    ...(lines.length ? [`${lines.length} ${t("log line(s)", "ligne(s) de journal")}:`, ...lines.slice(0, SHOWN_LINES).map((l) => l.text), ...(lines.length > SHOWN_LINES ? [`… +${lines.length - SHOWN_LINES}`] : [])] : []),
    t("Nothing is added until an officer approves.", "Rien n'est ajouté avant l'approbation d'un officier.")
  ].join("\n").slice(0, 1990);
}

export function bankHoldButtons(id: string, revision: number, lang: Lang): ActionRowBuilder<ButtonBuilder> {
  const button = (action: string, label: string, style: ButtonStyle) => new ButtonBuilder().setCustomId(`${BANK_HOLD_PREFIX}${id}:${revision}:${action}`).setLabel(label).setStyle(style);
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    button("approve", lang === "fr" ? "Approuver" : "Approve", ButtonStyle.Success),
    button("refuse", lang === "fr" ? "Refuser" : "Refuse", ButtonStyle.Danger));
}

type CardDb = Pick<PrismaClient, "guildBankHold" | "member">;
/** The message for one waiting entry, with its buttons. Null when nothing waits under that id. */
export async function bankHoldMessage(db: CardDb, guildId: string, id: string, lang: Lang) {
  const row = await db.guildBankHold.findFirst({ where: { id, guildId, pending: true } });
  if (!row) return null;
  const member = row.reportedById ? await db.member.findUnique({ where: { id: row.reportedById }, select: { displayName: true } }) : null;
  return { content: bankHoldText(row.payload as unknown as BankUpload, member?.displayName ?? null, lang), components: [bankHoldButtons(row.id, row.revision, lang)], allowedMentions: { parse: [] as never[] } };
}

/** Tells the officers in the log channel. Without one, /officer bank list still shows it. */
export async function postBankHoldNotice(client: Client, db: CardDb & Pick<PrismaClient, "guildSettings">, guildId: string, id: string): Promise<void> {
  const settings = await db.guildSettings.findUnique({ where: { guildId }, select: { logChannelId: true, language: true } });
  if (!settings?.logChannelId) return;
  const message = await bankHoldMessage(db, guildId, id, asLang(settings.language));
  const channel = message ? await client.channels.fetch(settings.logChannelId).catch(() => null) : null;
  if (message && channel?.isTextBased() && "send" in channel) await channel.send(message);
}
