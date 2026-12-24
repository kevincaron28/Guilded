import type { PrismaClient } from "../generated/prisma/client.js";
import { displayCharacterName, loadFullNameBook, type FullNameBook } from "./character-display.js";

/**
 * Guild bank donation opt-out (owner request, 30 Nov 2026). It lives on the bot because the bank log is uploaded by whoever reads the
 * bank, usually not the donor. Two ways to be hidden:
 *  - a member's own choice (/character privacy, BankDonationHidden, one row per Discord user): the names of every character linked to
 *    them, also ones linked later. Unlinked and detached characters are not covered;
 *  - an officer's per-server list of bank log names (/officer bank hide-donor, BankDonorHidden), linked or not.
 *
 * A hidden donor's DEPOSITS are never shown by name on Discord or in the phone app: donor cards (live, combined and backfill),
 * the weekly bank post, the weekly WoW report card and the phone guild feed. Their lines are still stamped seen, so showing them again replays nothing. The stored
 * transactions and the officers' web ledger are unchanged, and so are withdrawals.
 */

/** A bank log name as donors are keyed: trimmed, NFC, lower case. */
export const donorKey = (name: string) => name.trim().normalize("NFC").toLowerCase();

/** Whether this bank log actor is hidden. */
export type HiddenDonors = (actor: string) => boolean;
export const NO_HIDDEN_DONORS: HiddenDonors = () => false;

/** The `donationSeenAt` of a deposit made while its donor was hidden: nothing ever thanks for it, also after the donor is shown again. */
export const WITHHELD_AT = new Date(0);

interface OwnCharacter { name: string; displayName?: string | null }

/**
 * Pure. `officerKeys`: the server's hidden names. `characters`: the linked characters of everyone who hid their donations. A name matches
 * as the log wrote it or as the cards would print it (the full Forever name, from `book`). A bare first name nothing resolves to one full
 * name is taken for a hiding member's character with that first name (privacy errs on the hiding side).
 */
export function hiddenDonorMatcher(input: { officerKeys: Iterable<string>; characters: readonly OwnCharacter[]; book: FullNameBook; actors: readonly string[] }): HiddenDonors {
  const officer = new Set(input.officerKeys), names = new Set<string>(), firsts = new Set<string>();
  for (const character of input.characters) {
    // The third spelling completes a character stored under its first name only, when exactly one full name starts with it.
    for (const spelled of [character.name, character.displayName ?? "", displayCharacterName(character, input.book, input.actors)]) {
      const name = donorKey(spelled);
      if (!name) continue;
      names.add(name);
      if (name.includes(" ")) firsts.add(name.split(" ")[0]!);
    }
  }
  return (actor) => {
    const logged = donorKey(actor), shown = donorKey(displayCharacterName(actor.trim(), input.book));
    if ([logged, shown].some((name) => officer.has(name) || names.has(name))) return true;
    return shown === logged && !logged.includes(" ") && firsts.has(logged);
  };
}

export type DonorPrivacyDb = Pick<PrismaClient, "bankDonorHidden" | "bankDonationHidden" | "character"> & Parameters<typeof loadFullNameBook>[0];

/** The matcher for one server and these bank log names. A failed read throws, so nothing is posted on a guess. */
export async function loadHiddenDonors(db: DonorPrivacyDb, guildId: string, actors: readonly string[]): Promise<HiddenDonors> {
  if (!actors.length) return NO_HIDDEN_DONORS;
  const [officer, users] = await Promise.all([
    db.bankDonorHidden.findMany({ where: { guildId }, select: { nameKey: true } }),
    db.bankDonationHidden.findMany({ select: { discordUserId: true } })
  ]);
  // Detached characters are left out by the client's own filter (database.ts), as intended.
  const characters = users.length
    ? await db.character.findMany({ where: { member: { discordUserId: { in: users.map((row) => row.discordUserId) } } }, select: { name: true, displayName: true } })
    : [];
  if (!officer.length && !characters.length) return NO_HIDDEN_DONORS;
  const spelled = [...new Set(actors.map((actor) => actor.trim()))];
  return hiddenDonorMatcher({ officerKeys: officer.map((row) => row.nameKey), characters, book: await loadFullNameBook(db, guildId, spelled), actors: spelled });
}

/** The lines that may be shown by name: everything but hidden donors' deposits. */
export function withoutHiddenDeposits<T extends { type: string; actor: string }>(rows: readonly T[], hidden: HiddenDonors): T[] {
  return rows.filter((row) => row.type.toLowerCase() !== "deposit" || !hidden(row.actor));
}

type RetireDb = DonorPrivacyDb & Pick<PrismaClient, "guildBankTransaction">;

/**
 * Closes hidden donors' waiting lines (new ones and the backfill) for good. Run before someone is shown again, so a deposit made while
 * they were hidden never gets a card later. `onlyGuildId` limits it to one server (the officer list).
 */
export async function retireHiddenDonations(db: RetireDb, onlyGuildId?: string): Promise<void> {
  const scope = onlyGuildId ? { guildId: onlyGuildId } : {};
  const select = { id: true, guildId: true, actor: true } as const;
  const [fresh, backlog] = await Promise.all([
    db.guildBankTransaction.findMany({ where: { ...scope, donationSeenAt: null }, select }),
    db.guildBankTransaction.findMany({ where: { ...scope, donationBackfill: true }, select })
  ]);
  for (const guildId of new Set([...fresh, ...backlog].map((row) => row.guildId))) {
    const mine = [...fresh, ...backlog].filter((row) => row.guildId === guildId);
    const hidden = await loadHiddenDonors(db, guildId, mine.map((row) => row.actor));
    const unseen = fresh.filter((row) => row.guildId === guildId && hidden(row.actor)).map((row) => row.id);
    const past = backlog.filter((row) => row.guildId === guildId && hidden(row.actor)).map((row) => row.id);
    if (unseen.length) await db.guildBankTransaction.updateMany({ where: { id: { in: unseen }, donationSeenAt: null }, data: { donationSeenAt: WITHHELD_AT } });
    if (past.length) await db.guildBankTransaction.updateMany({ where: { id: { in: past } }, data: { donationBackfill: false } });
  }
}

// ---------------------------------------------------------------------------------------------
// The member's choice (/character privacy)
// ---------------------------------------------------------------------------------------------

export async function isBankDonationHidden(db: Pick<PrismaClient, "bankDonationHidden">, discordUserId: string): Promise<boolean> {
  return (await db.bankDonationHidden.findUnique({ where: { discordUserId }, select: { discordUserId: true } })) !== null;
}

export async function setBankDonationHidden(db: RetireDb, discordUserId: string, hidden: boolean): Promise<void> {
  if (!/^\d{5,25}$/.test(discordUserId)) throw new Error("A Discord user id is required.");
  if (hidden) { await db.bankDonationHidden.upsert({ where: { discordUserId }, create: { discordUserId }, update: {} }); return; }
  if (!await isBankDonationHidden(db, discordUserId)) return;
  await retireHiddenDonations(db);
  await db.bankDonationHidden.deleteMany({ where: { discordUserId } });
}

/** The ephemeral reply about bank donations. `linked`: how many characters are linked to this user (the choice covers only those). */
export function bankPrivacyReply(lang: string, action: "hide" | "show" | "status", hiddenNow: boolean, linked: number): string {
  const fr = lang === "fr";
  const none = linked ? "" : fr
    ? "\nAucun personnage n'est lié à ton compte : lie-le avec `/character link`, ou demande à un officier de masquer ton nom."
    : "\nNo character is linked to you yet: link it with `/character link`, or ask an officer to hide your name.";
  if (action === "status") {
    if (!hiddenNow) return fr
      ? "Tes dons à la banque de guilde sont **affichés** (valeur par défaut). `/character privacy` → « masquer mes dons à la banque » les rend anonymes."
      : "Your guild bank donations are **shown** (the default). `/character privacy` → “hide my bank donations” makes them anonymous.";
    return (fr
      ? "Tes dons à la banque de guilde sont **masqués** : ni carte de remerciement, ni mention parmi les donateurs (Discord et application)."
      : "Your guild bank donations are **hidden**: no thank-you card and no donor mention (Discord and the phone app).") + none;
  }
  if (action === "hide") return (fr
    ? "Tes dons à la banque de guilde sont masqués pour tous tes personnages liés (aussi ceux liés plus tard), sur tous les serveurs : ni carte de remerciement, ni mention parmi les donateurs, ni ligne dans le fil de l'application. Le registre de la banque des officiers garde chaque ligne, et les cartes déjà publiées restent."
    : "Your guild bank donations are hidden for all your linked characters (including ones linked later), in every server: no thank-you card, no donor mention, nothing in the phone app's feed. The officers' bank ledger keeps every line, and cards already posted stay.") + none;
  return fr
    ? "Tes prochains dons à la banque de guilde sont de nouveau affichés. Ceux faits pendant qu'ils étaient masqués ne seront pas annoncés. Un nom masqué par un officier le reste."
    : "Your next guild bank donations are shown again. Ones made while hidden get no card. A name an officer hid stays hidden.";
}

// ---------------------------------------------------------------------------------------------
// The officers' per-server list (/officer bank hide-donor, show-donor, hidden-donors)
// ---------------------------------------------------------------------------------------------

type OfficerDb = Pick<PrismaClient, "bankDonorHidden">;
const tidy = (name: string) => name.trim().replace(/\s+/g, " ");

/** Hides a bank log name in one server. Returns the name as saved. */
export async function hideBankDonor(db: OfficerDb, guildId: string, typed: string): Promise<string> {
  const name = tidy(typed);
  if (!name) throw new Error("A character name is required.");
  const nameKey = donorKey(name);
  await db.bankDonorHidden.upsert({ where: { guildId_nameKey: { guildId, nameKey } }, create: { guildId, nameKey, name }, update: { name } });
  return name;
}

/** Takes a name off the server's list; false when it was not on it. */
export async function showBankDonor(db: RetireDb, guildId: string, typed: string): Promise<boolean> {
  const where = { guildId, nameKey: donorKey(tidy(typed)) };
  if (!(await db.bankDonorHidden.findMany({ where: { guildId }, select: { nameKey: true } })).some((row) => row.nameKey === where.nameKey)) return false;
  await retireHiddenDonations(db, guildId);
  return (await db.bankDonorHidden.deleteMany({ where })).count > 0;
}

export async function listHiddenBankDonors(db: OfficerDb, guildId: string): Promise<string[]> {
  return (await db.bankDonorHidden.findMany({ where: { guildId }, select: { name: true }, orderBy: { name: "asc" } })).map((row) => row.name);
}

/** Autocomplete: for `show`, the hidden names; for hiding, the names that deposited and are not on the list yet. */
export async function bankDonorChoices(db: OfficerDb & Pick<PrismaClient, "guildBankTransaction">, guildId: string, query: string, show: boolean): Promise<{ name: string; value: string }[]> {
  const wanted = donorKey(query), hidden = await listHiddenBankDonors(db, guildId);
  let names = hidden;
  if (!show) {
    const taken = new Set(hidden.map(donorKey));
    names = (await db.guildBankTransaction.findMany({ where: { guildId, type: { equals: "deposit", mode: "insensitive" }, actor: { contains: query.trim(), mode: "insensitive" } },
      distinct: ["actor"], orderBy: { actor: "asc" }, take: 200, select: { actor: true } })).map((row) => row.actor).filter((actor) => !taken.has(donorKey(actor)));
  }
  return names.filter((name) => donorKey(name).includes(wanted)).slice(0, 25).map((name) => ({ name: name.slice(0, 100), value: name.slice(0, 100) }));
}
