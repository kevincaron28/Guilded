import type { Client } from "discord.js";
import { config } from "../config.js";
import { diagnosticTarget } from "./diagnostic-target.js";

// Every failure, bug report and ops notice goes to the owner's own server only (owner, 9 December 2026: "all fails,
// bugs etc appear in the kcaron server only"). ERROR_LOG_CHANNEL_ID must be a private channel in OWNER_CONSOLE_GUILD_ID
// (K Caron Projects); a channel in any other server (a guild or community server) is refused, so nothing is posted there.
let warned = "";
export async function ownerLogTarget(client: Client | null) {
  const target = await diagnosticTarget(client, config.ERROR_LOG_CHANNEL_ID);
  if (!target) return null;
  if (target.channel.guild.id === config.OWNER_CONSOLE_GUILD_ID) return target;
  if (warned !== target.id) {
    warned = target.id;
    console.warn(`ERROR_LOG_CHANNEL_ID ${target.id} is not in the owner's server (${config.OWNER_CONSOLE_GUILD_ID}): failures are saved but not posted. Point it at a private channel in K Caron Projects.`);
  }
  return null;
}
