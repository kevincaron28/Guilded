import { MessageFlags, type Guild, type MessageCreateOptions } from "discord.js";
import type { signupLayout } from "./signup-layout.js";
import type { PrismaClient, Raid } from "../generated/prisma/client.js";

type References = Pick<Raid, "id" | "guildId" | "status" | "scheduledAt" | "signupChannelId" | "signupMessageId" | "mirrorSignupChannelId" | "mirrorSignupMessageId">;
const pending = new Map<string, Promise<void>>();
export async function serializeRaidPosts(key: string, work: () => Promise<void>): Promise<void> {
  const task = (pending.get(key) ?? Promise.resolve()).catch(() => undefined).then(work);
  pending.set(key, task);
  try { await task; } finally { if (pending.get(key) === task) pending.delete(key); }
}

const isGone = (error: unknown) => !!error && typeof error === "object" && "code" in error && (error.code === 10008 || error.code === 10003);

/** How a core raid's privacy (services/core-privacy.ts) changes where its post may be. */
export interface RaidPostRules {
  /** The core's channel is the only place for this raid: any copy left elsewhere (the public signup channel) is deleted. */
  privateRaid?: boolean;
  /** An officer is recruiting for this core raid: a public post deleted by hand means "stop", so it is not sent again. */
  recruiting?: boolean;
}

// Deletes the copies of a private raid's post outside the core's channel and forgets them. What Discord refuses to delete
// stays recorded, so the next pass tries again.
async function withdrawPosts(guild: Guild, database: Pick<PrismaClient, "raid">, raid: References, keep: string | null): Promise<{ raid: References; failed: unknown }> {
  const kept: [string, string][] = [];
  let failed: unknown = null;
  for (const [channelId, messageId] of [[raid.signupChannelId, raid.signupMessageId], [raid.mirrorSignupChannelId, raid.mirrorSignupMessageId]] as const) {
    if (!channelId || !messageId) continue;
    if (channelId === keep) { kept.unshift([channelId, messageId]); continue; }
    try {
      const channel = await guild.channels.fetch(channelId);
      if (channel?.isTextBased()) await channel.messages.delete(messageId);
    } catch (error) {
      if (!isGone(error)) { failed = error; kept.push([channelId, messageId]); }
    }
  }
  // The core's own post always comes first: the reminders and links read the first one. An undeleted copy stays second.
  const main = kept.find(([channelId]) => channelId === keep);
  const left = kept.find(([channelId]) => channelId !== keep);
  const data = { signupChannelId: main?.[0] ?? null, signupMessageId: main?.[1] ?? null, mirrorSignupChannelId: left?.[0] ?? null, mirrorSignupMessageId: left?.[1] ?? null };
  if (data.signupMessageId !== raid.signupMessageId || data.signupChannelId !== raid.signupChannelId || data.mirrorSignupMessageId !== raid.mirrorSignupMessageId || data.mirrorSignupChannelId !== raid.mirrorSignupChannelId) {
    await database.raid.updateMany({ where: { id: raid.id, guildId: raid.guildId }, data });
  }
  return { raid: { ...raid, ...data }, failed };
}

// Both messages carry the same raid id; the signup table remains the sole roster.
// Answers "public-post-deleted" when somebody deleted the recruiting post by hand: nothing was changed.
export async function syncRaidPosts(guild: Guild, database: Pick<PrismaClient, "raid">, raid: References,
  generalChannelId: string | null, coreChannelId: string | null, payload: Pick<MessageCreateOptions, "embeds" | "components" | "allowedMentions">,
  modernPayload?: ReturnType<typeof signupLayout>, rules: RaidPostRules = {}): Promise<"synced" | "public-post-deleted"> {
  if (rules.privateRaid) {
    const withdrawn = await withdrawPosts(guild, database, raid, generalChannelId);
    // No channel of its own: the raid stays out of Discord posts rather than going public. Not an error, so nothing retries it.
    if (generalChannelId) await postEverywhere(guild, database, withdrawn.raid, [generalChannelId], payload, modernPayload);
    if (withdrawn.failed) throw withdrawn.failed;
    return "synced";
  }
  const targets = [...new Set([generalChannelId, coreChannelId].filter((id): id is string => !!id))];
  // Retries and character refreshes can outlive the raid. Edit existing posts to
  // show completion, but only create or replace posts for upcoming planned raids.
  const canCreate = () => raid.status === "PLANNED" && raid.scheduledAt.getTime() > Date.now();
  if (!canCreate() && !raid.signupMessageId && !raid.mirrorSignupMessageId) return "synced";
  if (!targets.length) throw new Error("Configure a raid signups channel in setup first.");
  return postEverywhere(guild, database, raid, targets, payload, modernPayload, rules.recruiting ? generalChannelId : null);
}

async function postEverywhere(guild: Guild, database: Pick<PrismaClient, "raid">, raid: References, targets: string[],
  payload: Pick<MessageCreateOptions, "embeds" | "components" | "allowedMentions">, modernPayload?: ReturnType<typeof signupLayout>,
  recruitChannelId: string | null = null): Promise<"synced" | "public-post-deleted"> {
  const canCreate = () => raid.status === "PLANNED" && raid.scheduledAt.getTime() > Date.now();
  const references = new Map<string, string>();
  if (raid.signupChannelId && raid.signupMessageId) references.set(raid.signupChannelId, raid.signupMessageId);
  if (raid.mirrorSignupChannelId && raid.mirrorSignupMessageId) references.set(raid.mirrorSignupChannelId, raid.mirrorSignupMessageId);
  for (const [index, channelId] of targets.entries()) {
    const messageId = references.get(channelId);
    if (!messageId && !canCreate()) continue;
    const channel = await guild.channels.fetch(channelId);
    if (!channel?.isTextBased()) throw new Error("The raid signups channel is unavailable.");
    let message = messageId ? await channel.messages.fetch(messageId).catch((error: unknown) => {
      if (error && typeof error === "object" && "code" in error && error.code === 10008) return null;
      throw error;
    }) : null;
    if (messageId && !message && channelId === recruitChannelId && canCreate()) return "public-post-deleted";
    // V2 is permanent per message. Preserve legacy posts and their URLs; use
    // V2 for new posts and keep that layout on subsequent updates/closure.
    if (message) await message.edit(modernPayload && message.flags?.has(MessageFlags.IsComponentsV2) ? modernPayload : payload);
    else if (canCreate()) message = await channel.send(modernPayload ?? payload);
    else continue;
    await database.raid.updateMany({ where: { id: raid.id, guildId: raid.guildId }, data: index === 0
      ? { signupChannelId: channelId, signupMessageId: message.id,
          ...(targets[1] && references.has(targets[1]) ? { mirrorSignupChannelId: targets[1], mirrorSignupMessageId: references.get(targets[1])! } : {}) }
      : { mirrorSignupChannelId: channelId, mirrorSignupMessageId: message.id } });
  }
  return "synced";
}
