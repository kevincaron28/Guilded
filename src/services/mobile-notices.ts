import { createHash } from "node:crypto";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import type { StoredHelpCall } from "./guild-map.js";
import { HELP_PUSH_FRESH_MS, type NoticeAlert } from "./mobile-alerts.js";

// Phone app 0.6.0: the two pushes that are not raid reminders. They are queued here into the same per-device outbox
// (MobileDelivery) as the raid alerts; runMobileAlerts sends them on its next minute tick and checks again, at send
// time, that the phone still wants them and that they still apply (call not cleared, raid still planned).

type NoticeDb = Pick<PrismaClient, "mobileDevice" | "mobileDelivery">;

/** One help push per phone at most every five minutes: a fight can produce several calls in a row. */
export const HELP_PUSH_GAP_MS = 5 * 60_000;

const noticeKey = (generation: number, identity: unknown) => createHash("sha256").update(JSON.stringify([generation, identity])).digest("hex");

/**
 * A guildmate called for help in game: every other member of the guild with push and help calls on gets one push.
 * Calls that reached the bot late (older than HELP_PUSH_FRESH_MS) are not pushed. Never throws to the uploader.
 */
export async function queueHelpCallPush(database: NoticeDb, call: StoredHelpCall, now = new Date()): Promise<number> {
  if (now.getTime() - call.calledAt.getTime() > HELP_PUSH_FRESH_MS) return 0;
  const devices = await database.mobileDevice.findMany({
    where: { enabled: true, helpCalls: true, expoPushToken: { not: null }, credential: { revokedAt: null, member: { guildId: call.guildId, status: "ACTIVE", id: { not: call.memberId } } } },
    select: { id: true, generation: true }, take: 500
  });
  const notice: NoticeAlert = { kind: "help", helpCallId: call.id, character: call.character.slice(0, 60), zone: (call.zone || "?").slice(0, 60), at: call.calledAt.toISOString() };
  let queued = 0;
  for (const device of devices) {
    const recent = await database.mobileDelivery.count({ where: { deviceId: device.id, createdAt: { gt: new Date(now.getTime() - HELP_PUSH_GAP_MS) }, payload: { path: ["kind"], equals: "help" } } });
    if (recent) continue;
    await database.mobileDelivery.upsert({
      where: { deviceId_eventKey: { deviceId: device.id, eventKey: noticeKey(device.generation, { kind: "help", id: call.id }) } },
      create: { deviceId: device.id, eventKey: noticeKey(device.generation, { kind: "help", id: call.id }), generation: device.generation,
        expiresAt: new Date(call.calledAt.getTime() + HELP_PUSH_FRESH_MS), payload: notice as unknown as Prisma.InputJsonValue },
      update: {}
    });
    queued++;
  }
  return queued;
}

/** A waitlisted member was moved into the raid (someone left, a cap changed): their phones get one push. */
export async function queueRaidSpotPush(database: NoticeDb, spot: { guildId: string; discordUserId: string; raidId: string; role: string; title: string; scheduledAt: Date }, now = new Date()): Promise<number> {
  if (spot.scheduledAt <= now) return 0;
  const devices = await database.mobileDevice.findMany({
    where: { enabled: true, raidSpots: true, expoPushToken: { not: null }, credential: { revokedAt: null, member: { guildId: spot.guildId, discordUserId: spot.discordUserId, status: "ACTIVE" } } },
    select: { id: true, generation: true }, take: 10
  });
  const notice: NoticeAlert = { kind: "spot", raidId: spot.raidId, role: spot.role, state: { title: spot.title.slice(0, 30), at: spot.scheduledAt.toISOString() } };
  for (const device of devices) {
    // Moved in, out and in again: each promotion is a new event, so the key carries the minute.
    const key = noticeKey(device.generation, { kind: "spot", raidId: spot.raidId, minute: Math.floor(now.getTime() / 60_000) });
    await database.mobileDelivery.upsert({
      where: { deviceId_eventKey: { deviceId: device.id, eventKey: key } },
      create: { deviceId: device.id, eventKey: key, generation: device.generation, expiresAt: spot.scheduledAt, payload: notice as unknown as Prisma.InputJsonValue },
      update: {}
    });
  }
  return devices.length;
}

/** How far back a tick looks for claims and finished requests: a missed tick or two still pushes; the event key stops repeats. */
export const CRAFT_PUSH_WINDOW_MS = 10 * 60_000;

/**
 * Phone page review 5 (22 Dec 2026, Kevin: "All 6"): a push to the requester's phones when a crafter claims their request or marks it
 * done, wherever that happened (Discord, the addon's Orders page, the phone). Read from the requests themselves each minute, so no
 * claim path needs a hook. One push per request and event (the event key), dropped at send time if the state changed back.
 */
export async function queueCraftUpdates(database: Pick<PrismaClient, "craftRequest" | "mobileDevice" | "mobileDelivery">, now = new Date()): Promise<number> {
  const since = new Date(now.getTime() - CRAFT_PUSH_WINDOW_MS);
  const rows = await database.craftRequest.findMany({
    where: { OR: [{ status: "CLAIMED", claimedAt: { gte: since } }, { status: "DONE", doneAt: { gte: since } }] },
    select: { id: true, guildId: true, requesterId: true, crafterId: true, status: true, item: true, quantity: true, crafterCharacter: true, crafter: { select: { displayName: true } } },
    take: 200
  });
  let queued = 0;
  for (const row of rows) {
    if (row.crafterId === row.requesterId) continue;
    const devices = await database.mobileDevice.findMany({
      where: { enabled: true, craftUpdates: true, expoPushToken: { not: null }, credential: { revokedAt: null, member: { id: row.requesterId, guildId: row.guildId, status: "ACTIVE" } } },
      select: { id: true, generation: true }, take: 10
    });
    const event = row.status === "DONE" ? "done" as const : "claimed" as const;
    const notice: NoticeAlert = { kind: "craft", event, requestId: row.id, item: row.item.slice(0, 80), quantity: row.quantity, crafter: (row.crafterCharacter || row.crafter?.displayName || null)?.slice(0, 60) ?? null };
    for (const device of devices) {
      const key = noticeKey(device.generation, { kind: "craft", id: row.id, event });
      await database.mobileDelivery.upsert({
        where: { deviceId_eventKey: { deviceId: device.id, eventKey: key } },
        create: { deviceId: device.id, eventKey: key, generation: device.generation, expiresAt: new Date(now.getTime() + 6 * 3_600_000), payload: notice as unknown as Prisma.InputJsonValue },
        update: {}
      });
      queued++;
    }
  }
  return queued;
}

/**
 * Phone page review 9 (22 Dec 2026, Kevin: "All 6"): a push to each guildmate who has the item on a wishlist when it is given to
 * someone else in a raid (Discord auction or in-game loot import alike). Looks back over the same window as the craft pushes, and
 * the event key keeps it to one push per award and phone. Never to the winner, never for an award older than the window.
 */
export async function queueWishlistDrops(database: Pick<PrismaClient, "lootAward" | "wishlistEntry" | "mobileDevice" | "mobileDelivery">, now = new Date()): Promise<number> {
  const since = new Date(now.getTime() - CRAFT_PUSH_WINDOW_MS);
  const awards = await database.lootAward.findMany({
    where: { awardedAt: { gte: since } },
    select: { id: true, guildId: true, memberId: true, itemName: true, bossName: true,
      member: { select: { displayName: true, characters: { where: { isMain: true }, select: { name: true, displayName: true }, take: 1 } } } },
    take: 200
  });
  let queued = 0;
  for (const award of awards) {
    const wishes = await database.wishlistEntry.findMany({
      where: { itemName: { equals: award.itemName, mode: "insensitive" }, character: { guildId: award.guildId, detachedAt: null, memberId: { not: award.memberId }, member: { status: "ACTIVE", isTest: false } } },
      select: { character: { select: { memberId: true } } }, take: 200
    });
    const memberIds = [...new Set(wishes.map((wish) => wish.character.memberId))];
    if (!memberIds.length) continue;
    const main = award.member.characters[0];
    const notice: NoticeAlert = { kind: "drop", awardId: award.id, item: award.itemName.slice(0, 80),
      winner: (main?.displayName || main?.name || award.member.displayName || null)?.slice(0, 60) ?? null, boss: award.bossName?.slice(0, 60) ?? null };
    const devices = await database.mobileDevice.findMany({
      where: { enabled: true, wishlistDrops: true, expoPushToken: { not: null }, credential: { revokedAt: null, member: { id: { in: memberIds }, guildId: award.guildId, status: "ACTIVE" } } },
      select: { id: true, generation: true }, take: 100
    });
    for (const device of devices) {
      const key = noticeKey(device.generation, { kind: "drop", id: award.id });
      await database.mobileDelivery.upsert({
        where: { deviceId_eventKey: { deviceId: device.id, eventKey: key } },
        create: { deviceId: device.id, eventKey: key, generation: device.generation, expiresAt: new Date(now.getTime() + 6 * 3_600_000), payload: notice as unknown as Prisma.InputJsonValue },
        update: {}
      });
      queued++;
    }
  }
  return queued;
}

/**
 * Phone page review 11 (22 Dec 2026, Kevin: "All 6"): a push to the requester's phones when an officer approves, gives or refuses
 * their bank request, beside the Discord DM. Read from the requests each minute (handledAt in the window), so the Discord buttons,
 * /bank set and the addon need no hook. One push per request and status (the event key).
 */
export async function queueBankUpdates(database: Pick<PrismaClient, "bankRequest" | "mobileDevice" | "mobileDelivery">, now = new Date()): Promise<number> {
  const since = new Date(now.getTime() - CRAFT_PUSH_WINDOW_MS);
  const rows = await database.bankRequest.findMany({
    where: { status: { in: ["APPROVED", "FULFILLED", "DENIED"] }, handledAt: { gte: since } },
    select: { id: true, guildId: true, memberId: true, status: true, item: true, quantity: true, reply: true, handledBy: true, member: { select: { discordUserId: true } } },
    take: 200
  });
  let queued = 0;
  for (const row of rows) {
    if (row.status !== "APPROVED" && row.status !== "FULFILLED" && row.status !== "DENIED") continue;
    // An officer handling their own request needs no push.
    if (row.handledBy && row.handledBy === row.member.discordUserId) continue;
    const devices = await database.mobileDevice.findMany({
      where: { enabled: true, bankUpdates: true, expoPushToken: { not: null }, credential: { revokedAt: null, member: { id: row.memberId, guildId: row.guildId, status: "ACTIVE" } } },
      select: { id: true, generation: true }, take: 10
    });
    const notice: NoticeAlert = { kind: "bank", requestId: row.id, status: row.status, item: row.item.slice(0, 80), quantity: row.quantity, reply: row.reply?.slice(0, 120) ?? null };
    for (const device of devices) {
      const key = noticeKey(device.generation, { kind: "bank", id: row.id, status: row.status });
      await database.mobileDelivery.upsert({
        where: { deviceId_eventKey: { deviceId: device.id, eventKey: key } },
        create: { deviceId: device.id, eventKey: key, generation: device.generation, expiresAt: new Date(now.getTime() + 24 * 3_600_000), payload: notice as unknown as Prisma.InputJsonValue },
        update: {}
      });
      queued++;
    }
  }
  return queued;
}

/**
 * Phone page review 13 (22 Dec 2026, Kevin: "All 6"): a push to the guild's members when a new poll is posted, from Discord or the
 * phone. Read from the polls each minute (created in the window, still open), one push per poll and phone, never to its author.
 */
export async function queueNewPolls(database: Pick<PrismaClient, "poll" | "mobileDevice" | "mobileDelivery">, now = new Date()): Promise<number> {
  const since = new Date(now.getTime() - CRAFT_PUSH_WINDOW_MS);
  const rows = await database.poll.findMany({
    where: { createdAt: { gte: since }, closed: false, OR: [{ closesAt: null }, { closesAt: { gt: now } }] },
    select: { id: true, guildId: true, question: true, createdBy: true }, take: 50
  });
  let queued = 0;
  for (const row of rows) {
    const devices = await database.mobileDevice.findMany({
      where: { enabled: true, newPolls: true, expoPushToken: { not: null }, credential: { revokedAt: null, member: { guildId: row.guildId, status: "ACTIVE", isTest: false, discordUserId: { not: row.createdBy } } } },
      select: { id: true, generation: true }, take: 1000
    });
    const notice: NoticeAlert = { kind: "poll", pollId: row.id, question: row.question.slice(0, 120) };
    for (const device of devices) {
      const key = noticeKey(device.generation, { kind: "poll", id: row.id });
      await database.mobileDelivery.upsert({
        where: { deviceId_eventKey: { deviceId: device.id, eventKey: key } },
        create: { deviceId: device.id, eventKey: key, generation: device.generation, expiresAt: new Date(now.getTime() + 24 * 3_600_000), payload: notice as unknown as Prisma.InputJsonValue },
        update: {}
      });
      queued++;
    }
  }
  return queued;
}

/**
 * Phone page review 15 (22 Dec 2026, Kevin: "All 6"): a push to officers' phones when a new application arrives (Discord or the phone).
 * Only phones whose owner turned the push on; the send checks again, live in Discord, that the owner may review it.
 */
export async function queueNewApplications(database: Pick<PrismaClient, "application" | "mobileDevice" | "mobileDelivery">, now = new Date()): Promise<number> {
  const since = new Date(now.getTime() - CRAFT_PUSH_WINDOW_MS);
  const rows = await database.application.findMany({
    where: { createdAt: { gte: since }, status: "PENDING" },
    select: { id: true, guildId: true, memberId: true, character: true, className: true, role: true }, take: 50
  });
  let queued = 0;
  for (const row of rows) {
    const devices = await database.mobileDevice.findMany({
      where: { enabled: true, newApplications: true, expoPushToken: { not: null }, credential: { revokedAt: null, member: { guildId: row.guildId, status: "ACTIVE", isTest: false, id: { not: row.memberId } } } },
      select: { id: true, generation: true }, take: 100
    });
    const notice: NoticeAlert = { kind: "application", applicationId: row.id, character: row.character.slice(0, 60), className: row.className?.slice(0, 30) || null, role: row.role ?? null };
    for (const device of devices) {
      const key = noticeKey(device.generation, { kind: "application", id: row.id });
      await database.mobileDelivery.upsert({
        where: { deviceId_eventKey: { deviceId: device.id, eventKey: key } },
        create: { deviceId: device.id, eventKey: key, generation: device.generation, expiresAt: new Date(now.getTime() + 24 * 3_600_000), payload: notice as unknown as Prisma.InputJsonValue },
        update: {}
      });
      queued++;
    }
  }
  return queued;
}
