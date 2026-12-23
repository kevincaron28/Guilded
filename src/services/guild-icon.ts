// Page review 16 (22 Dec 2026, Kevin: "All 6"): the Discord server's own icon on the phone's guild banner.
// Read from the bot's cache only (no Discord call); a server without an icon, or one the bot cannot see, gives null.

interface IconGuild { iconURL(options: { size: 64; extension: "png" }): string | null }
interface IconClient { guilds: { cache: { get(id: string): IconGuild | undefined } } }

export function guildIconUrl(client: IconClient | null | undefined, guildDiscordId: string): string | null {
  try {
    const url = client?.guilds.cache.get(guildDiscordId)?.iconURL({ size: 64, extension: "png" }) ?? null;
    return url && url.startsWith("https://cdn.discordapp.com/") ? url : null;
  } catch { return null; }
}
