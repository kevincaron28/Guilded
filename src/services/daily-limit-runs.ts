// Runs over a PC's daily limit (28 December 2026). A companion that is not signed in has at most 20 runs a day counted on its own word; the
// rest answer "counted tomorrow" (LIMIT_REASON, run-trust.ts) and wait with their data kept. Nothing looked at them again: they counted
// only when that PC happened to send the same runs once more, and one that had moved on left them waiting until they were too old.
// This pass judges them again as if they had just been sent, oldest first, as many as the PC's day has room for.
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { storeDeviceRuns, type DeviceRunResult } from "./companion-device.js";
import { INBOX_PREFIX } from "./cross-guild-runs.js";
import { gameEditionOf } from "./game-edition.js";
import { withEdition } from "./edition-context.js";
import { LIMIT_REASON, RUN_TRUST, voucherOf } from "./run-trust.js";

export interface CountedLimitRuns { guildId: string; discordId: string; deviceId: string; characterKeys: string[]; result: DeviceRunResult }

export async function countDailyLimitRuns(database: PrismaClient, options: {
  now?: Date;
  /** The bot still serves this server. */
  eligible?: (discordId: string) => boolean;
  /** After a server's runs are saved (board, other servers with a member in them, cards). */
  onStored?: (counted: CountedLimitRuns) => Promise<void> | void;
  failed?: (error: unknown, guildId: string) => void;
  /** Also runs that were left waiting before this pass existed: the signature check of their upload was not written down. Off unless asked. */
  unchecked?: boolean;
} = {}): Promise<number> {
  const now = options.now ?? new Date(), failed = options.failed ?? ((error, guildId) => console.error(`Runs over the daily limit failed (guild ${guildId})`, error));
  const waiting = { status: "pending", reason: LIMIT_REASON, payload: { not: Prisma.DbNull }, ...(options.unchecked ? {} : { flags: { not: Prisma.DbNull } }) };
  const devices = await database.dungeonRunWitness.findMany({ where: waiting, distinct: ["deviceId"], select: { deviceId: true }, take: 500 });
  let stored = 0;
  for (const { deviceId } of devices) {
    const device = await database.companionDevice.findUnique({ where: { id: deviceId }, select: { tokenHash: true, revokedAt: true, characters: { select: { nameKey: true, wowId: true } } } });
    // A switched-off PC counts nothing; copies of other servers' runs have their own allowance and never wait for this limit.
    if (!device || device.revokedAt || device.tokenHash.startsWith(INBOX_PREFIX)) continue;
    const countedToday = await database.dungeonRunWitness.count({ where: { deviceId, trust: "device", decidedAt: { gte: new Date(now.getTime() - 86_400_000) } } });
    const room = RUN_TRUST.singleStatementRunsPerDevicePerDay - countedToday;
    if (room <= 0) continue;
    const characterKeys = device.characters.map((row) => row.nameKey);
    const characterIds = new Map(device.characters.flatMap((row) => typeof row.wowId === "bigint" ? [[row.nameKey, row.wowId.toString()] as const] : []));
    // Only runs a character of this PC still vouches for take a place: the others would be passed over every time and keep the rest waiting.
    const keys = new Set(characterKeys);
    const rows = (await database.dungeonRunWitness.findMany({ where: { ...waiting, deviceId }, orderBy: { endedAt: "asc" }, take: RUN_TRUST.pendingPerDevice, select: { guildId: true, payload: true } }))
      .filter((row) => voucherOf(row.payload, keys, characterIds)).slice(0, room);
    for (const guildId of new Set(rows.map((row) => row.guildId))) try {
      const guild = await database.guild.findUnique({ where: { id: guildId }, select: { discordId: true, gameEdition: true } });
      if (!guild || options.eligible && !options.eligible(guild.discordId)) continue;
      const runs = rows.filter((row) => row.guildId === guildId).map((row) => row.payload);
      const result = await withEdition(gameEditionOf(guild), () => database.$transaction((tx) => storeDeviceRuns(tx, guildId, runs, now, { deviceId, characterKeys, characterIds, again: true }), { timeout: 60_000, maxWait: 15_000 }));
      stored += result.stored;
      if (result.stored) await options.onStored?.({ guildId, discordId: guild.discordId, deviceId, characterKeys, result });
    } catch (error) { failed(error, guildId); }
  }
  return stored;
}
