import type { MobileRoute, MobileRouteContext } from "./types.js";
import { createDungeonGroupService } from "../services/dungeon-group.js";
import { serializeDungeonGroup } from "../services/dungeon-group-queue.js";
import { withGuildScope } from "../services/guild-scope.js";
import { createGroupFor, groupsFor, joinGroupFor, leaveGroupFor, type CreateDone, type GroupOutcome, type JoinDone } from "../services/mobile-groups.js";

// Phone app 1.0: the group finder (dungeons, PvP, the cross-guild PUG board). Rules in services/mobile-groups.ts; here the
// answers, the rate limit and the Discord post refresh (fire-and-forget, never fails the answer).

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
      const result = await groupsFor(context.prisma, context.discordUserId, context.url.searchParams.get("guild"), context.allows);
      if (!result) { context.fail(404, "Guild not found."); return; }
      context.ok(result);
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
