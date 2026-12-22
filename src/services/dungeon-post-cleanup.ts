import { SnowflakeUtil, type Client, type Message } from "discord.js";
import { hostedPilot } from "../hosted-pilot.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { DUNGEON_TIMELINE_PREFIX } from "./dungeon-announce.js";
import { CARD_FILE_PATTERN } from "./card-only.js";

// Old dungeon run cards (owner request, 20 Dec 2026): ordinary run posts leave the dungeon runs channel after two weeks, so
// the records stay easy to find. Officer switch, off by default: /officer dungeon announce cleanup:true.
// Only the post goes: the run itself stays stored, on the board, on the website and in the recaps.
export const DUNGEON_POST_KEEP_MS = 14 * 24 * 60 * 60_000;
/** Posts removed and pages read per server per pass (one pass every 6 hours), so a backlog clears over a few days. */
export const DUNGEON_POSTS_PER_PASS = 50;
const PAGES_PER_PASS = 5;

type Post = Pick<Message, "author" | "pinned" | "createdTimestamp" | "content" | "embeds" | "components" | "attachments" | "hasThread">;

// The only lines an ordinary run post can hold: time, guildmates, participation points, unranked, outsiders. Anything else
// (a record, a boss record, a challenge, a personal best, an achievement, a line added later) keeps the post.
const ORDINARY_LINE = /^(?:⏱️ |🏰 |🌐 |\d+ (?:points de participation|participation points)$|(?:Non classé|Unranked) ×\d+)/u;

/** True only for the bot's own ordinary run card: no headline, one embed, the Timeline button and nothing to celebrate. Pure. */
export function isOldOrdinaryRunPost(message: Post, botId: string, now: Date): boolean {
  // Since 22 Dec 2026 the run card is attached as a plain picture (no embed when the card says it all); any other file keeps the post.
  const files = [...message.attachments.values()].map((file) => file.name ?? "");
  const carded = files.length > 0 && files.every((name) => CARD_FILE_PATTERN.test(name));
  if (message.author.id !== botId || message.pinned || message.hasThread || message.content || (files.length && !carded)) return false;
  if (message.createdTimestamp > now.getTime() - DUNGEON_POST_KEEP_MS) return false;
  if (message.embeds.length > 1 || (!message.embeds.length && !carded) || message.embeds[0]?.fields.length) return false;
  const buttons = message.components.flatMap((row) => "components" in row ? [...row.components] : []);
  if (buttons.length !== 1 || !("customId" in buttons[0]!) || !buttons[0].customId?.startsWith(DUNGEON_TIMELINE_PREFIX)) return false;
  return (message.embeds[0]?.description ?? "").split("\n").every((line) => !line || ORDINARY_LINE.test(line));
}

// Where the next pass continues in each channel. Lost on restart, which only means starting again at the two-week mark.
const cursors = new Map<string, string>();
let running = false;

export async function cleanupDungeonPosts(client: Client, database: Pick<PrismaClient, "guildSettings">, now = new Date()): Promise<number> {
  if (running || !client.user) return 0;
  running = true;
  let total = 0;
  try {
    const rows = await database.guildSettings.findMany({
      where: { dungeonPostCleanupEnabled: true, dungeonChannelId: { not: null } },
      select: { dungeonChannelId: true, guild: { select: { discordId: true } } }
    });
    for (const row of rows) {
      const id = row.dungeonChannelId, guild = client.guilds.cache.get(row.guild.discordId);
      if (!id || !guild || !hostedPilot.allows(row.guild.discordId)) continue;
      try {
        const channel = await guild.channels.fetch(id);
        if (!channel?.isTextBased()) continue;
        const start = SnowflakeUtil.generate({ timestamp: now.getTime() - DUNGEON_POST_KEEP_MS }).toString();
        let removed = 0;
        for (let page = 0; page < PAGES_PER_PASS && removed < DUNGEON_POSTS_PER_PASS; page++) {
          const messages = await channel.messages.fetch({ limit: 100, before: cursors.get(id) ?? start, cache: false });
          for (const message of messages.values()) {
            if (removed >= DUNGEON_POSTS_PER_PASS) break;
            if (isOldOrdinaryRunPost(message, client.user.id, now)) {
              // 10008: already gone.
              await message.delete().catch((error: unknown) => { if ((error as { code?: unknown }).code !== 10008) throw error; });
              removed++; total++;
            }
            cursors.set(id, message.id);
          }
          // The end of the channel: the next pass starts again at the two-week mark.
          if (messages.size < 100 && removed < DUNGEON_POSTS_PER_PASS) { cursors.delete(id); break; }
        }
      } catch (error) {
        if ((error as { code?: unknown }).code === 10003) { cursors.delete(id); continue; }
        // The cursor stays on the last post handled, so a permission or network fault is retried from there.
        console.warn(`Could not clean old dungeon posts in channel ${id}`, error);
      }
    }
    return total;
  } finally { running = false; }
}
