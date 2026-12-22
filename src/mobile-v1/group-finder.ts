import type { MobileRoute, MobileRouteContext } from "./types.js";
import { createDungeonGroupService } from "../services/dungeon-group.js";
import { serializeDungeonGroup } from "../services/dungeon-group-queue.js";
import { withGuildScope } from "../services/guild-scope.js";
import { createGroupFor, groupsFor, joinGroupFor, leaveGroupFor, memberGuildId, setRulesetFor, type CreateDone, type GroupOutcome, type GroupsAnswer, type JoinDone } from "../services/mobile-groups.js";
import { waitForGroupsChange } from "../services/finder-events.js";
import { createHash } from "node:crypto";
import { Prisma } from "../generated/prisma/client.js";
import type { GroupFilter } from "../services/finder-events.js";

// Phone app 1.0: the group finder (dungeons, PvP, the cross-guild PUG board). Rules in services/mobile-groups.ts; here the
// answers, the rate limit and the Discord post refresh (fire-and-forget, never fails the answer).
// Finder stage 1 (22 Dec 2026): GET /api/v1/me/groups is a long poll while the finder screen is open. The answer carries `etag`; a phone
// that sends it back as `since` with `wait` (seconds, at most 12: the website's Worker gives up after 20) gets `{ unchanged: true, etag }`
// when nothing changed by then, or the new list as soon as any group of its guild changes (finder-events.ts wakes it).

/** Longest wait of one finder long poll, in seconds. */
export const GROUPS_WAIT_MAX_S = 12;
export const groupsEtag = (answer: GroupsAnswer) => `"g${createHash("sha256").update(JSON.stringify(answer)).digest("base64url").slice(0, 22)}"`;

const groupsService = (context: MobileRouteContext) => createDungeonGroupService(context.prisma);

function answer<T>(context: MobileRouteContext, outcome: GroupOutcome<T>): outcome is { status: "ok" } & T {
  if (outcome.status === "ok") return true;
  if (outcome.status === "refused") context.fail(409, outcome.message);
  else if (outcome.status === "gone") context.fail(404, "That group is closed or no longer there.");
  else context.fail(400, "That group request is not valid.");
  return false;
}

/** Refresh the Discord post, the voice access, the waitlist DMs and the auto start, as the Discord buttons do. */
function refreshAfterChange(context: MobileRouteContext, done: JoinDone): void {
  const { client, prisma } = context;
  if (!client || done.kind === "pug") return;
  void (async () => {
    try {
      const guild = await client.guilds.fetch(done.guildDiscordId).catch(() => null);
      if (!guild) return;
      const commands = await import("../commands/dungeon-group.js");
      await withGuildScope(prisma, done.guildId, () => serializeDungeonGroup(done.groupId, async () => {
        await commands.syncDungeonVoiceAccess(guild, done.groupId).catch(() => undefined);
        await commands.syncGroupPost(guild, done.groupId);
        const service = groupsService(context);
        if (done.groupStatus === "OPEN" && !done.waitlisted && await service.isFull(done.groupId)) await commands.startGroup(guild, done.groupId);
        for (const person of done.promoted) {
          await client.users.send(person.discordUserId, `A ${person.role} slot opened in **${person.title}**: you're in.`).catch(() => undefined);
        }
      }));
    } catch (error) { console.warn("Phone app: group post refresh failed:", error instanceof Error ? error.message : String(error)); }
  })();
}

function postNewGroup(context: MobileRouteContext, done: CreateDone): void {
  const { client, prisma } = context;
  if (!client) return;
  void (async () => {
    try {
      const guild = await client.guilds.fetch(done.guildDiscordId).catch(() => null);
      const channel = guild ? await guild.channels.fetch(done.channelId).catch(() => null) : null;
      if (!guild || !channel?.isTextBased() || !("send" in channel)) return;
      const group = await prisma.dungeonGroup.findUnique({ where: { id: done.groupId } });
      if (!group) return;
      const commands = await import("../commands/dungeon-group.js");
      await withGuildScope(prisma, done.guildId, () => commands.postGroup(guild, channel, group, context.discordUserId, done.lang === "fr" ? "fr" : "en"));
    } catch (error) { console.warn("Phone app: group post failed:", error instanceof Error ? error.message : String(error)); }
  })();
}

/** A saved finder filter from the phone: null clears it, undefined is not valid. */
export function parseGroupFilter(value: unknown): GroupFilter | null | undefined {
  if (value === null) return null;
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const raw = value as { kinds?: unknown; roles?: unknown; dungeon?: unknown };
  const kinds = raw.kinds === undefined ? [] : Array.isArray(raw.kinds) ? raw.kinds as unknown[] : null;
  const roles = raw.roles === undefined ? [] : Array.isArray(raw.roles) ? raw.roles as unknown[] : null;
  if (!kinds || !roles || kinds.length > 2 || roles.length > 3) return undefined;
  if (!kinds.every(kind => kind === "dungeon" || kind === "pvp") || !roles.every(role => role === "TANK" || role === "HEALER" || role === "DPS")) return undefined;
  const dungeon = raw.dungeon === undefined ? "" : typeof raw.dungeon === "string" ? raw.dungeon.replace(/\p{Cc}+/gu, " ").trim().slice(0, 40) : null;
  if (dungeon === null) return undefined;
  const filter: GroupFilter = {};
  if (kinds.length) filter.kinds = [...new Set(kinds)] as NonNullable<GroupFilter["kinds"]>;
  if (roles.length) filter.roles = [...new Set(roles)] as NonNullable<GroupFilter["roles"]>;
  if (dungeon) filter.dungeon = dungeon;
  return filter;
}

async function guildIdOf(context: MobileRouteContext, guildDiscordId: string | null): Promise<string | null> {
  return memberGuildId(context.prisma, context.discordUserId, guildDiscordId, context.allows);
}

async function writeBody(context: MobileRouteContext, key: string): Promise<Record<string, unknown> | null> {
  if (!context.allowWrite(`groups-${key}:${context.discordUserId}`)) { context.fail(429, "Too many requests. Wait a minute and try again."); return null; }
  const body = await context.body();
  if (!body) { context.fail(400, "A JSON body is required."); return null; }
  return body;
}

export const routes: MobileRoute[] = [
  {
    method: "GET", path: "/api/v1/me/groups",
    async handle(context) {
      const guild = context.url.searchParams.get("guild");
      const since = context.url.searchParams.get("since");
      const waitMs = Math.max(0, Math.min(GROUPS_WAIT_MAX_S, Number(context.url.searchParams.get("wait")) || 0)) * 1000;
      let result = await groupsFor(context.prisma, context.discordUserId, guild, context.allows);
      if (!result) { context.fail(404, "Guild not found."); return; }
      let etag = groupsEtag(result);
      if (since && since === etag && waitMs > 0) {
        // The phone has this list already: wait for the next change of this guild's groups (or the end of the wait), then answer again.
        const gone = new AbortController();
        context.request.once("close", () => gone.abort());
        const guildId = await guildIdOf(context, guild);
        if (guildId && await waitForGroupsChange(guildId, waitMs, gone.signal)) {
          const fresh = await groupsFor(context.prisma, context.discordUserId, guild, context.allows);
          if (fresh) { result = fresh; etag = groupsEtag(fresh); }
        }
        if (gone.signal.aborted) return;
      }
      if (since && since === etag) { context.ok({ unchanged: true, etag }); return; }
      context.ok({ ...result, etag });
    }
  },
  {
    method: "POST", path: "/api/v1/me/groups/join",
    async handle(context) {
      const body = await writeBody(context, "join");
      if (!body) return;
      const outcome = await joinGroupFor(context.prisma, groupsService(context), context.discordUserId, body, context.allows);
      if (!answer(context, outcome)) return;
      context.markGuildChanged(outcome.guildId);
      context.ok({ ok: true, waitlisted: outcome.waitlisted });
      refreshAfterChange(context, outcome);
    }
  },
  {
    method: "POST", path: "/api/v1/me/groups/leave",
    async handle(context) {
      const body = await writeBody(context, "leave");
      if (!body) return;
      const outcome = await leaveGroupFor(context.prisma, groupsService(context), context.discordUserId, body, context.allows);
      if (!answer(context, outcome)) return;
      context.markGuildChanged(outcome.guildId);
      context.ok({ ok: true });
      refreshAfterChange(context, outcome);
    }
  },
  {
    // Finder stage 1: "Notify me of new groups like these" saves the filter on this member's phones of this guild (null stops the pushes).
    method: "POST", path: "/api/v1/me/groups/filter",
    async handle(context) {
      const body = await writeBody(context, "filter");
      if (!body) return;
      const filter = parseGroupFilter(body["filter"]);
      if (filter === undefined) { context.fail(400, "That filter is not valid."); return; }
      const guildId = await guildIdOf(context, typeof body["guildDiscordId"] === "string" ? body["guildDiscordId"] : null);
      if (!guildId) { context.fail(404, "Guild not found."); return; }
      const { count } = await context.prisma.mobileDevice.updateMany({
        where: { credential: { revokedAt: null, member: { guildId, discordUserId: context.discordUserId } } },
        data: { groupFilter: filter === null ? Prisma.DbNull : filter as Prisma.InputJsonValue }
      });
      if (!count) { context.fail(409, "Turn on push alerts in Me > Notifications first."); return; }
      context.ok({ ok: true, filter });
    }
  },
  {
    // Finder stage 1: "Which ruleset is Lebowski on?" (asked once for a character whose realm does not say).
    method: "POST", path: "/api/v1/me/groups/ruleset",
    async handle(context) {
      const body = await writeBody(context, "ruleset");
      if (!body) return;
      const outcome = await setRulesetFor(context.prisma, context.discordUserId, body, context.allows);
      if (!answer(context, outcome)) return;
      context.ok({ ok: true });
    }
  },
  {
    method: "POST", path: "/api/v1/me/groups/create",
    async handle(context) {
      const body = await writeBody(context, "create");
      if (!body) return;
      const outcome = await createGroupFor(context.prisma, groupsService(context), context.discordUserId, body, context.allows);
      if (!answer(context, outcome)) return;
      context.markGuildChanged(outcome.guildId);
      context.ok({ ok: true, id: outcome.groupId });
      postNewGroup(context, outcome);
    }
  }
];
