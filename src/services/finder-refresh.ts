import type { Client } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { createDungeonGroupService } from "./dungeon-group.js";
import { serializeDungeonGroup } from "./dungeon-group-queue.js";
import { withGuildScope } from "./guild-scope.js";
import type { JoinDone } from "./mobile-groups.js";

// After a join or a leave made outside Discord (the phone app, the website's group finder), do what the Discord buttons do:
// refresh the Discord post and the voice access, start the group when it fills, and DM the players moved up from the waitlist.
// Fire-and-forget: it never fails the answer, and without a Discord client (tests, not logged in yet) it does nothing.

export function refreshGroupAfterChange(deps: { client: Client | null; prisma: PrismaClient }, done: JoinDone, source = "Group finder"): void {
  const { client, prisma } = deps;
  if (!client || done.kind === "pug") return;
  void (async () => {
    try {
      const guild = await client.guilds.fetch(done.guildDiscordId).catch(() => null);
      if (!guild) return;
      const commands = await import("../commands/dungeon-group.js");
      await withGuildScope(prisma, done.guildId, () => serializeDungeonGroup(done.groupId, async () => {
        await commands.syncDungeonVoiceAccess(guild, done.groupId).catch(() => undefined);
        await commands.syncGroupPost(guild, done.groupId);
        const service = createDungeonGroupService(prisma);
        if (done.groupStatus === "OPEN" && !done.waitlisted && await service.isFull(done.groupId)) await commands.startGroup(guild, done.groupId);
        for (const person of done.promoted) {
          await client.users.send(person.discordUserId, `A ${person.role} slot opened in **${person.title}**: you're in.`).catch(() => undefined);
        }
      }));
    } catch (error) { console.warn(`${source}: group post refresh failed:`, error instanceof Error ? error.message : String(error)); }
  })();
}
