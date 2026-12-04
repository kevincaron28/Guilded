// The bot owner's slash commands (/guilded-season, -previews, -probes, -raidkills, -boards, -console) are
// registered in one server only: the owner's personal server (OWNER_CONSOLE_GUILD_ID, K Caron Projects).
// Never in a guild's community (owner, 4 December 2026): Québec Gold keeps only its member and officer
// commands. Every handler also refuses anyone but the Discord application's owner.

/** The owner commands' names, for main.ts's "no in-game guild scope" rule. */
export const OWNER_COMMAND_NAMES = ["guilded-season", "guilded-previews", "guilded-probes", "guilded-raidkills", "guilded-boards", "guilded-console"] as const;

/**
 * The command list to register in one server: the server's own list, plus the owner commands in the owner
 * server only. The owner server gets its owner commands even when its own tier registers nothing (null).
 */
export function withOwnerCommands(guildId: string, body: readonly unknown[] | null, ownerGuildId: string, ownerCommands: readonly unknown[]): unknown[] | null {
  if (guildId !== ownerGuildId) return body ? [...body] : null;
  return [...(body ?? []), ...ownerCommands];
}
