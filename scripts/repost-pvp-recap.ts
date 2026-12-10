// One-off (10 December 2026, owner): post last week's world PvP recap again with the redesigned card, in the channel the recap now uses
// (pvpRecapChannelId: the PvP ladder channel), through the same Discord job as the Tuesday post, so the running bot draws and sends it.
// Nobody is pinged (the job sends with no mentions). No second bot is started: Discord is read and written through the REST API only.
//   npx tsx scripts/repost-pvp-recap.ts --guild "Québec Gold"                         dry run: the week, the channel and the old recap posts found
//   npx tsx scripts/repost-pvp-recap.ts --guild "Québec Gold" --apply                 queues the recap (the running bot delivers it)
//   add --delete-old to remove the bot's earlier recap picture(s) of that week from the old channel (the group finder) once queued.
// Prints names only, never Discord ids. Never run without the owner's yes.
import { REST, Routes } from "discord.js";
import { createPrismaClient } from "../src/database.js";
import { enqueueDiscordJob } from "../src/services/discord-jobs.js";
import { pvpPostChannelId, pvpRecapChannelId } from "../src/services/world-pvp-extras.js";
import { weekKeyOf, weekRange } from "../src/services/world-pvp.js";

const args = process.argv.slice(2);
const apply = args.includes("--apply"), deleteOld = args.includes("--delete-old");
const nameArg = args.indexOf("--guild");
const wanted = (nameArg >= 0 ? args[nameArg + 1] ?? "" : "").toLowerCase();
const token = process.env["DISCORD_TOKEN"] ?? "";
const prisma = createPrismaClient();
const rest = new REST({ version: "10" }).setToken(token);

type Message = { id: string; author?: { id: string }; timestamp: string; attachments?: { filename: string }[]; content?: string };

try {
  if (!wanted) throw new Error("Give --guild <name>.");
  const guilds = (await prisma.guild.findMany({ select: { id: true, discordId: true, name: true } })).filter((g) => (g.name ?? "").toLowerCase().includes(wanted));
  if (guilds.length !== 1) throw new Error(`${guilds.length} servers match "${wanted}": ${guilds.map((g) => g.name).join(", ")}`);
  const guild = guilds[0]!;
  const settings = await prisma.guildSettings.findUnique({ where: { guildId: guild.id } });
  if (!settings) throw new Error("No settings.");
  const week = weekKeyOf(new Date()) - 1, range = weekRange(week);
  const channels = (await rest.get(Routes.guildChannels(guild.discordId))) as { id: string; name?: string }[];
  const nameOf = (id: string | null) => id ? `#${channels.find((c) => c.id === id)?.name ?? "(unknown)"}` : "(none)";
  const target = pvpRecapChannelId(settings), old = pvpPostChannelId(settings);
  console.log(`${guild.name}: week ${range.from.toISOString().slice(0, 10)} to ${range.to.toISOString().slice(0, 10)}; recap on: ${settings.pvpRecapEnabled !== false && settings.worldPvpEnabled !== false}`);
  console.log(`  new channel: ${nameOf(target)}; old channel: ${nameOf(old)}`);

  // The bot's own recap posts in the old channel since the week ended (the picture is world-pvp-recap.png; the text fallback starts with ⚔️).
  const me = (await rest.get(Routes.user("@me"))) as { id: string };
  const oldPosts: Message[] = [];
  if (old && old !== target) {
    const recent = (await rest.get(Routes.channelMessages(old), { query: new URLSearchParams({ limit: "100" }) })) as Message[];
    for (const m of recent) if (m.author?.id === me.id && new Date(m.timestamp) >= range.to
      && (m.attachments?.some((a) => a.filename === "world-pvp-recap.png") || (m.content ?? "").startsWith("⚔️ **"))) oldPosts.push(m);
  }
  console.log(`  old recap post(s) found in ${nameOf(old)}: ${oldPosts.map((m) => m.timestamp.slice(0, 16)).join(", ") || "none"}`);
  if (!apply) { console.log("Dry run: add --apply to queue the recap."); }
  else {
    await enqueueDiscordJob(prisma, guild.id, `pvp-recap:${week}:repost:${Date.now()}`, "PVP_RECAP", { week });
    console.log("  queued: the running bot posts it within a minute or two.");
    if (deleteOld) for (const m of oldPosts) { await rest.delete(Routes.channelMessage(old!, m.id)); console.log(`  deleted the old post of ${m.timestamp.slice(0, 16)}`); }
  }
} finally {
  await prisma.$disconnect();
}
