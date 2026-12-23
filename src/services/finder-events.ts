import { createHash } from "node:crypto";
import type { Prisma, PrismaClient, RaidRole } from "../generated/prisma/client.js";
import { GROUP_CAPS, GROUP_KINDS, OPEN_GROUP_HOURS, asGroupKind } from "./dungeon-group.js";
import type { NoticeAlert } from "./mobile-alerts.js";
import { markGuildChanged } from "./standings-feed.js";

// Live dungeon finder stage 1 (docs/plans/DUNGEON_FINDER_STAGE1.md). Two things happen after every group change, wherever it came
// from (the Discord buttons, the phone, the expiry sweep), called by the dungeon group service once its transaction is done:
//   1. Phones that wait on the finder screen (GET /api/v1/me/groups?since=&wait=, a 12-second long poll) are woken for that guild.
//   2. The finder pushes are queued into the phone outbox (MobileDelivery, sent by runMobileAlerts): someone joined my group, my group
//      is full, I moved off a waitlist, a new group fits my saved filter. Each is a switch on the phone (MobileDevice.group*), on by
//      default; the send re-checks the switch and that the group is still open.
// Both are best effort: a failure is logged once and never fails the join or the post.

// --- 1. Long-poll wake-up (in memory; one bot process) ---
const waiters = new Map<string, Set<() => void>>();

/** Wake every phone waiting on this guild's finder. */
export function groupsChanged(guildId: string): void {
  const set = waiters.get(guildId);
  if (!set) return;
  waiters.delete(guildId);
  for (const wake of set) wake();
}

/** Resolves true when the guild's groups change within `ms`, false on timeout or when the request goes away. */
export function waitForGroupsChange(guildId: string, ms: number, signal?: AbortSignal): Promise<boolean> {
  if (ms <= 0 || signal?.aborted) return Promise.resolve(false);
  return new Promise(resolve => {
    let set = waiters.get(guildId);
    if (!set) { set = new Set(); waiters.set(guildId, set); }
    const done = (changed: boolean) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      const current = waiters.get(guildId);
      current?.delete(wake);
      if (current && !current.size) waiters.delete(guildId);
      resolve(changed);
    };
    const wake = () => done(true);
    const abort = () => done(false);
    const timer = setTimeout(() => done(false), ms);
    timer.unref?.();
    signal?.addEventListener("abort", abort, { once: true });
    set.add(wake);
  });
}

/** Tests: how many phones wait on a guild. */
export const waitingPhones = (guildId: string) => waiters.get(guildId)?.size ?? 0;

// --- 2. Pushes ---
export type GroupPushEvent = "joined" | "accepted" | "full" | "match";
export type GroupNotice = Extract<NoticeAlert, { kind: "group" }>;
export const GROUP_PUSH_SWITCH: Record<GroupPushEvent, "groupJoins" | "groupAccepted" | "groupFull" | "groupMatches"> = {
  joined: "groupJoins", accepted: "groupAccepted", full: "groupFull", match: "groupMatches"
};
/** The phone's saved filter for "a group that fits me was posted": kinds, roles and a dungeon word, each optional (empty = any). */
export interface GroupFilter { kinds?: ("dungeon" | "pvp")[]; roles?: RaidRole[]; dungeon?: string }

type EventDb = Pick<PrismaClient, "dungeonGroup" | "dungeonGroupSignup" | "member" | "mobileDevice" | "mobileDelivery">;
export type GroupEvent = { guildId: string; groupId: string } & (
  | { type: "created" }
  | { type: "joined"; memberId: string; role: RaidRole; seated: boolean; changedRole: boolean; promotedMemberIds: string[] }
  | { type: "left"; promotedMemberIds: string[] }
  | { type: "changed" });

const pushKey = (generation: number, identity: unknown) => createHash("sha256").update(JSON.stringify([generation, identity])).digest("hex");
const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Queue one finder push to every enabled phone of these members that keeps the event's switch on. Returns the number queued. */
export async function queueGroupPush(database: Pick<PrismaClient, "mobileDevice" | "mobileDelivery">, guildId: string, memberIds: string[], notice: GroupNotice, now = new Date(), identity: unknown = null): Promise<number> {
  if (!memberIds.length) return 0;
  const devices = await database.mobileDevice.findMany({
    where: { enabled: true, [GROUP_PUSH_SWITCH[notice.event]]: true, expoPushToken: { not: null }, credential: { revokedAt: null, member: { guildId, id: { in: memberIds }, status: "ACTIVE" } } },
    select: { id: true, generation: true }, take: 200
  });
  const expiresAt = new Date(Math.max(now.getTime() + 60_000, Date.parse(notice.at)));
  for (const device of devices) {
    const eventKey = pushKey(device.generation, identity ?? { kind: "group", event: notice.event, groupId: notice.groupId, minute: Math.floor(now.getTime() / 60_000) });
    await database.mobileDelivery.upsert({
      where: { deviceId_eventKey: { deviceId: device.id, eventKey } },
      create: { deviceId: device.id, eventKey, generation: device.generation, expiresAt, payload: notice as unknown as Prisma.InputJsonValue },
      update: {}
    });
  }
  return devices.length;
}

/** Whether a phone's saved filter fits a new group (open roles given for a dungeon). An empty filter part fits anything. */
export function filterFits(filter: unknown, group: { kind: string; title: string; dungeonName: string | null; openRoles: readonly RaidRole[] }): boolean {
  if (!filter || typeof filter !== "object") return false;
  const saved = filter as GroupFilter;
  const phoneKind = group.kind === "DUNGEON" ? "dungeon" : group.kind === "PVP" || group.kind === "WORLDPVP" ? "pvp" : null;
  if (!phoneKind) return false;
  if (Array.isArray(saved.kinds) && saved.kinds.length && !saved.kinds.includes(phoneKind)) return false;
  if (phoneKind === "dungeon" && Array.isArray(saved.roles) && saved.roles.length && !saved.roles.some(role => group.openRoles.includes(role))) return false;
  const word = typeof saved.dungeon === "string" ? fold(saved.dungeon.trim()) : "";
  if (word && !fold(`${group.title} ${group.dungeonName ?? ""}`).includes(word)) return false;
  return true;
}

async function groupWithSeats(database: EventDb, groupId: string) {
  const group = await database.dungeonGroup.findUnique({ where: { id: groupId } });
  if (!group) return null;
  const seated = await database.dungeonGroupSignup.findMany({ where: { groupId, status: "SIGNED_UP" }, select: { role: true, memberId: true } });
  const roles = GROUP_KINDS[asGroupKind(group.kind)].roles;
  const openRoles: RaidRole[] = roles
    ? (["TANK", "HEALER", "DPS"] as RaidRole[]).filter(role => seated.filter(row => row.role === role).length < GROUP_CAPS[role])
    : seated.length < group.maxSize ? ["TANK", "HEALER", "DPS"] : [];
  return { group, seated, openRoles };
}

async function handle(database: EventDb, event: GroupEvent, now: Date): Promise<void> {
  const loaded = await groupWithSeats(database, event.groupId);
  if (!loaded) return;
  const { group, seated, openRoles } = loaded;
  const at = new Date(group.createdAt.getTime() + OPEN_GROUP_HOURS * 3_600_000).toISOString();
  const title = group.title.slice(0, 60);
  if (event.type === "created") {
    const devices = await database.mobileDevice.findMany({
      where: { enabled: true, groupMatches: true, expoPushToken: { not: null }, credential: { revokedAt: null, member: { guildId: group.guildId, status: "ACTIVE", id: { not: group.leaderId } } } },
      select: { groupFilter: true, credential: { select: { member: { select: { id: true } } } } }, take: 500
    });
    const fits = devices.filter(device => filterFits(device.groupFilter, { kind: group.kind, title: group.title, dungeonName: group.dungeonName ?? null, openRoles })).map(device => device.credential.member.id);
    if (fits.length) await queueGroupPush(database, group.guildId, [...new Set(fits)], { kind: "group", event: "match", groupId: group.id, title, at }, now, { kind: "group", event: "match", groupId: group.id });
    return;
  }
  const promoted = event.type === "joined" || event.type === "left" ? event.promotedMemberIds : [];
  if (promoted.length) await queueGroupPush(database, group.guildId, promoted, { kind: "group", event: "accepted", groupId: group.id, title, at }, now);
  if (event.type === "joined" && event.seated && !event.changedRole && event.memberId !== group.leaderId && group.status !== "CLOSED") {
    const joiner = await database.member.findUnique({ where: { id: event.memberId }, select: { displayName: true } });
    await queueGroupPush(database, group.guildId, [group.leaderId], { kind: "group", event: "joined", groupId: group.id, title, role: event.role, name: (joiner?.displayName ?? "?").slice(0, 40), at }, now,
      { kind: "group", event: "joined", groupId: group.id, memberId: event.memberId });
    if (group.status === "OPEN" && seated.length >= group.maxSize) {
      await queueGroupPush(database, group.guildId, [group.leaderId], { kind: "group", event: "full", groupId: group.id, title, at }, now, { kind: "group", event: "full", groupId: group.id });
    }
  }
}

let lastWarnAt = 0;
/** Fire and forget: wake the finder screens and queue the pushes of one group change. Never throws. */
export function groupEvent(database: unknown, event: GroupEvent, now = new Date()): void {
  try { groupsChanged(event.guildId); } catch { /* never */ }
  // (23 Dec 2026) The addon's Groups page reads the open groups from the companion's standings feed: wake its long polls.
  try { markGuildChanged(event.guildId); } catch { /* never */ }
  if (event.type === "changed") return;
  void (async () => {
    try { await handle(database as EventDb, event, now); }
    catch (error) {
      if (Date.now() - lastWarnAt > 600_000) { lastWarnAt = Date.now(); console.warn("Group finder event failed:", error instanceof Error ? error.name : "unknown"); }
    }
  })();
}
