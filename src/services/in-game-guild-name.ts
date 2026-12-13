import type { PrismaClient } from "../generated/prisma/client.js";

// The in-game guild name the public boards show for a bot Guild (Kevin, 13 December 2026: "make sure the in game guilds appear
// and not the discord server names"). Guild.name is the Discord server's name, often decorated ("Quebec Gold" with emojis): it is
// shown only when nothing the bot holds names the in-game guild. Sources, first found wins:
//   1. The in-game guild an officer registered for this scope (WowGuild with scopeGuildId = the Guild), or the only one registered
//      on a default server (WowGuild of that Guild with no scope).
//   2. The Blizzard armory's spelling, once armory sync matched the guild (ArmoryGuild.wowGuildName).
//   3. What the guild's own members' addons saw: the most common guild text on the guild's own dungeon runs for players flagged as
//      guild members (DungeonRunPlayer.guild, inGuild), then the most common name the server's companions reported
//      (CompanionDevice.wowGuildName, non-revoked). Ties keep the most recent reading.
// Best effort: a missing table or a failed read only means that source is unknown, never an error on the page.

type NameDatabase = Partial<Pick<PrismaClient, "wowGuild" | "armoryGuild" | "dungeonRunPlayer" | "companionDevice">>;

const clean = (value: string | null | undefined) => value?.trim() || null;

function mostCommon(rows: { guildId: string; name: string | null }[]): Map<string, string> {
  const counts = new Map<string, Map<string, { name: string; n: number; order: number }>>();
  rows.forEach((row, order) => {
    const name = clean(row.name);
    if (!name) return;
    const own = counts.get(row.guildId) ?? counts.set(row.guildId, new Map()).get(row.guildId)!;
    const key = name.normalize("NFC").toLowerCase();
    const seen = own.get(key);
    if (seen) seen.n += 1; else own.set(key, { name, n: 1, order });
  });
  const out = new Map<string, string>();
  for (const [guildId, own] of counts) {
    const best = [...own.values()].sort((a, b) => b.n - a.n || a.order - b.order)[0];
    if (best) out.set(guildId, best.name);
  }
  return out;
}

/** In-game guild names by bot Guild id. Guilds with no known in-game name are absent. */
export async function inGameGuildNames(database: NameDatabase, guildIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = [...new Set(guildIds)];
  if (!ids.length) return out;
  const open = () => ids.filter((id) => !out.has(id));
  try {
    const registered = await database.wowGuild?.findMany({ where: { OR: [{ scopeGuildId: { in: ids } }, { guildId: { in: ids }, scopeGuildId: null }] }, select: { guildId: true, scopeGuildId: true, name: true }, take: 10_000 }) ?? [];
    for (const row of registered) if (row.scopeGuildId && clean(row.name)) out.set(row.scopeGuildId, clean(row.name)!);
    const unscoped = new Map<string, string[]>();
    for (const row of registered) if (!row.scopeGuildId && clean(row.name)) (unscoped.get(row.guildId) ?? unscoped.set(row.guildId, []).get(row.guildId)!).push(clean(row.name)!);
    for (const [guildId, names] of unscoped) if (!out.has(guildId) && names.length === 1) out.set(guildId, names[0]!);
  } catch { /* next source */ }
  if (!open().length) return out;
  try {
    const armory = await database.armoryGuild?.findMany({ where: { guildId: { in: open() } }, select: { guildId: true, wowGuildName: true }, take: 10_000 }) ?? [];
    for (const row of armory) if (clean(row.wowGuildName)) out.set(row.guildId, clean(row.wowGuildName)!);
  } catch { /* next source */ }
  if (!open().length) return out;
  try {
    const runs = await database.dungeonRunPlayer?.findMany({ where: { inGuild: true, guild: { not: null }, run: { guildId: { in: open() } } }, select: { guild: true, run: { select: { guildId: true } } }, orderBy: { id: "desc" }, take: 20_000 }) ?? [];
    for (const [guildId, name] of mostCommon(runs.map((row) => ({ guildId: row.run.guildId, name: row.guild })))) if (!out.has(guildId)) out.set(guildId, name);
  } catch { /* next source */ }
  if (!open().length) return out;
  try {
    const devices = await database.companionDevice?.findMany({ where: { guildId: { in: open() }, revokedAt: null, wowGuildName: { not: null } }, select: { guildId: true, wowGuildName: true }, orderBy: { lastSeenAt: "desc" }, take: 20_000 }) ?? [];
    for (const [guildId, name] of mostCommon(devices.flatMap((row) => row.guildId ? [{ guildId: row.guildId, name: row.wowGuildName }] : []))) if (!out.has(guildId)) out.set(guildId, name);
  } catch { /* unknown stays unknown */ }
  return out;
}
