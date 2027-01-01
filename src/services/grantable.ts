import { PermissionFlagsBits, PermissionsBitField, type Guild, type OverwriteResolvable, type PermissionResolvable } from "discord.js";
import type { Lang } from "../i18n.js";
import { missingBotPermissions } from "./bot-permissions.js";

// Discord refuses a whole channel ("Missing Permissions") when its access list allows or denies one permission the bot itself
// does not have in the server. A server whose @everyone may not start private threads therefore got no channels at all from
// /setup (31 December 2026). What the bot can't set is left out, and the channel is made with the rest.

type WithBot = Pick<Guild, "members">;

/** The bot's server-wide permissions; null when it may set everything (Administrator) or its member is not known yet. */
export function ownPermissions(guild: WithBot): bigint | null {
  const have = guild.members?.me?.permissions as Partial<PermissionsBitField> | undefined;
  if (typeof have?.bitfield !== "bigint") return null;
  return have.bitfield & PermissionFlagsBits.Administrator ? null : have.bitfield;
}

/** The access list without the permissions the bot can't hand out or take away. */
export function grantable<T extends OverwriteResolvable>(guild: WithBot, overwrites: readonly T[]): T[] {
  const own = ownPermissions(guild);
  if (own === null) return [...overwrites];
  const fit = (value: PermissionResolvable | null | undefined) => Array.isArray(value)
    ? value.filter((entry) => (PermissionsBitField.resolve(entry as PermissionResolvable) & ~own) === 0n)
    : PermissionsBitField.resolve(value ?? 0n) & own;
  return overwrites.map((entry) => ({ ...entry,
    ...("allow" in entry && entry.allow !== undefined ? { allow: fit(entry.allow) } : {}),
    ...("deny" in entry && entry.deny !== undefined ? { deny: fit(entry.deny) } : {}) }));
}

/** The same for `permissionOverwrites.edit(id, { Connect: true })`. */
export function grantableOptions<T extends Partial<Record<keyof typeof PermissionFlagsBits, boolean | null>>>(guild: WithBot, options: T): T {
  const own = ownPermissions(guild);
  if (own === null) return options;
  return Object.fromEntries(Object.entries(options).filter(([name]) => (PermissionFlagsBits[name as keyof typeof PermissionFlagsBits] & ~own) === 0n)) as T;
}

/** After Discord refused something: exactly which of the bot's permissions are off in this server, or "" when none is. */
export function missingPermissionNote(guild: WithBot, lang: Lang, name: string): string {
  const missing = missingBotPermissions(guild, lang);
  if (!missing.length) return "";
  return lang === "fr"
    ? `Il me manque ${missing.join(", ")}. Paramètres du serveur > Rôles > ${name} : active-les, puis réessaie.`
    : `I'm missing ${missing.join(", ")}. Server Settings > Roles > ${name}: turn them on, then try again.`;
}
