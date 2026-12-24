import type { PrismaClient } from "../generated/prisma/client.js";
import { DONATION_MAX_AGE_MS, DONATION_MIN_COPPER, DONATION_SAME_LINE_MS, donationGold, donorGroup, sameDonation, type DonationRow } from "./bank-donations.js";
import { donorKey, loadHiddenDonors, WITHHELD_AT, type DonorPrivacyDb } from "./bank-donor-privacy.js";
import { displayCharacterName, loadFullNameBook } from "./character-display.js";
import type { WeekDonor } from "./weekly-recap-data.js";

/**
 * The week's guild bank donors for the weekly WoW report card (owner, 24 Dec 2026: "combine with the bilan hebdo wow card"). Where that
 * report posts, it replaces the separate donor cards (bank-donations.ts, donorsThankedWeekly) and thanks for the same deposits:
 *  - deposits only, received between the two resets. The date received decides, not the game's date: a deposit made just before the reset
 *    and uploaded after it is thanked the week after instead of never;
 *  - never an old log (more than DONATION_MAX_AGE_MS between the deposit and its upload), never a second upload of a stored line;
 *  - gold-only donors under DONATION_MIN_COPPER over the week are passed over;
 *  - never a hidden donor (bank-donor-privacy.ts), nor what someone gave while they were hidden. A failed privacy read throws: no names then.
 * `/officer bank settings donation_cards:false` switches it off.
 */
export interface StoredDonation extends DonationRow { donationSeenAt: Date | null }

/** Lines of one upload are stored within a moment of each other; a longer gap means another upload. */
const ONE_UPLOAD_MS = 60_000;

/** Pure: the donors of [start, end), biggest gold first, then most items. `nameOf` gives the name to print; its spelling variants share a row. */
export function weekDonors(stored: readonly StoredDonation[], start: Date, end: Date, hidden: (actor: string) => boolean, nameOf: (actor: string) => string): WeekDonor[] {
  const deposits = stored.filter((row) => row.type.toLowerCase() === "deposit" && (row.kind === "item" || row.kind === "money"));
  const byDonor = new Map<string, { name: string; rows: DonationRow[] }>();
  for (const row of deposits) {
    if (row.createdAt < start || row.createdAt >= end || row.createdAt.getTime() - row.at.getTime() > DONATION_MAX_AGE_MS) continue;
    if (row.donationSeenAt?.getTime() === WITHHELD_AT.getTime() || hidden(row.actor)) continue;
    if (deposits.some((old) => row.createdAt.getTime() - old.createdAt.getTime() > ONE_UPLOAD_MS && sameDonation(old, row))) continue;
    const name = nameOf(row.actor.trim()), entry = byDonor.get(donorKey(name)) ?? { name, rows: [] };
    entry.rows.push(row);
    byDonor.set(donorKey(name), entry);
  }
  return [...byDonor.values()].map(({ name, rows }) => ({ name, group: donorGroup(rows) }))
    .filter(({ group }) => group.items.length || group.copper >= BigInt(DONATION_MIN_COPPER))
    .map(({ name, group }) => ({ name, copper: group.copper, units: group.items.reduce((sum, item) => sum + item.count, 0),
      items: group.items.map((item) => ({ name: item.name, count: item.count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)) }))
    .sort((a, b) => (a.copper === b.copper ? 0 : a.copper > b.copper ? -1 : 1) || b.units - a.units || a.name.localeCompare(b.name))
    .map(({ name, copper, items }) => ({ name, gold: copper > 0n ? donationGold(copper) : null, items }));
}

type Db = Pick<PrismaClient, "guildBankTransaction" | "guildSettings"> & DonorPrivacyDb;

export async function loadWeekDonors(db: Db, guildId: string, start: Date, end: Date): Promise<WeekDonor[]> {
  const settings = await db.guildSettings.findUnique({ where: { guildId }, select: { guildBankDonationCards: true } });
  if (settings?.guildBankDonationCards === false) return [];
  // From a little before the week, so a line uploaded again is recognised.
  const stored: StoredDonation[] = await db.guildBankTransaction.findMany({
    where: { guildId, type: { in: ["deposit", "Deposit", "DEPOSIT"] }, at: { gte: new Date(start.getTime() - DONATION_MAX_AGE_MS - DONATION_SAME_LINE_MS) }, createdAt: { lt: end } },
    select: { id: true, kind: true, type: true, actor: true, itemId: true, itemName: true, count: true, amount: true, at: true, createdAt: true, donationSeenAt: true }, orderBy: { at: "asc" }, take: 10_000 });
  if (!stored.length) return [];
  const actors = [...new Set(stored.map((row) => row.actor.trim()))];
  const [hidden, book] = await Promise.all([loadHiddenDonors(db, guildId, actors), loadFullNameBook(db, guildId, actors)]);
  return weekDonors(stored, start, end, hidden, (actor) => displayCharacterName(actor, book));
}
