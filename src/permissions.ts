import type { GuildMember } from "discord.js";
import { currentGuildScope } from "./services/guild-scope.js";

export const permissionRoles = {
  guildMaster: "Guild Master",
  officer: "Officer",
  raidLeader: "Raid Leader",
  dkpOfficer: "DKP Officer",
  lootLeader: "Loot Leader",
  classLeader: "Class Leader"
} as const;

export type Permission = keyof typeof permissionRoles;

// A French guild (setup language) gets French role names. Both spellings work everywhere, so a
// server can be switched or mixed without anyone losing access.
export const permissionRolesFr = {
  guildMaster: "Maître de guilde",
  officer: "Officier",
  raidLeader: "Chef de raid",
  dkpOfficer: "Officier DKP",
  lootLeader: "Chef du butin",
  classLeader: "Chef de classe"
} as const;

export const permissionRoleNames = (permission: Permission): string[] => [permissionRoles[permission], permissionRolesFr[permission]];
export const roleNamesFor = (lang: "en" | "fr") => (lang === "fr" ? permissionRolesFr : permissionRoles);

// One Class Leader role per class ("Class Leader (Warrior)", "Chef de classe (Guerrier)"),
// created from /setup. Each counts as Class Leader everywhere the bot checks.
export const CLASS_NAMES_FR: Record<string, string> = {
  Warrior: "Guerrier", Paladin: "Paladin", Hunter: "Chasseur", Rogue: "Voleur", Priest: "Prêtre", Shaman: "Chaman",
  Mage: "Mage", Warlock: "Démoniste", Druid: "Druide", "Death Knight": "Chevalier de la mort", Monk: "Moine",
  "Demon Hunter": "Chasseur de démons", Evoker: "Évocateur"
};
export function classLeaderRoleName(className: string, lang: "en" | "fr"): string {
  return lang === "fr"
    ? `${permissionRolesFr.classLeader} (${CLASS_NAMES_FR[className] ?? className})`
    : `${permissionRoles.classLeader} (${className})`;
}
const isClassLeaderVariant = (name: string): boolean =>
  [permissionRoles.classLeader, permissionRolesFr.classLeader].some((base) => name.startsWith(`${base} (`) && name.endsWith(")"));

// True when a Discord role name is one of the names for the permission (either language).
export const isPermissionRoleName = (permission: Permission, name: string): boolean =>
  permissionRoleNames(permission).includes(name) || (permission === "classLeader" && isClassLeaderVariant(name));

/** Role IDs, rather than shared names, define authority inside an in-game guild. */
export function isPermissionRole(permission: Permission, role: { id: string; name: string }): boolean {
  const roles = currentGuildScope()?.permissionRoles;
  return roles === undefined ? isPermissionRoleName(permission, role.name)
    : roles[permission] === role.id || (permission === "classLeader" && Object.entries(roles).some(([key, id]) => key.startsWith("classLeader:") && id === role.id));
}

const inheritedPermissions: Record<Permission, readonly Permission[]> = {
  guildMaster: ["guildMaster"],
  officer: ["officer", "guildMaster"],
  raidLeader: ["raidLeader", "officer", "guildMaster"],
  dkpOfficer: ["dkpOfficer", "officer", "guildMaster"],
  lootLeader: ["lootLeader", "officer", "guildMaster"],
  classLeader: ["classLeader", "officer", "guildMaster"]
};

export function hasPermission(member: GuildMember, permission: Permission): boolean {
  if (member.permissions.has("Administrator")) return true;
  const scope = currentGuildScope();
  if (scope?.permissionRoles !== undefined) {
    return inheritedPermissions[permission].some(role => {
      return member.roles.cache.some(guildRole => isPermissionRole(role, guildRole));
    });
  }
  return inheritedPermissions[permission].some((role) =>
    member.roles.cache.some((guildRole) => isPermissionRoleName(role, guildRole.name))
  );
}

// Per-core officers (2 December 2026). A raid core can have its own officer role (RaidCore.officerRoleId,
// "<Core> Officer" / "Officier <Core>", made with the core). Holders manage THAT core only: its
// applications, its roster and raids, its loot, EP/GP and reserves, and read its private officer
// channel. Guild-wide roles keep full access: each kind falls back to the guild permission that
// guarded it before (applications and loot: Officer; roster and raids: Raid Leader).
export type CorePermissionKind = "applications" | "roster" | "loot";
export const CORE_GUILD_PERMISSION: Record<CorePermissionKind, Permission> = { applications: "officer", roster: "raidLeader", loot: "officer" };

type MemberRoles = { roles: string[] | { cache: { has(id: string): boolean } } };
/** True when the member holds this Discord role (a full GuildMember or an interaction's raw member). */
export function memberHasRole(member: MemberRoles | null | undefined, roleId: string | null | undefined): boolean {
  if (!member || !roleId) return false;
  const roles = member.roles;
  return Array.isArray(roles) ? roles.includes(roleId) : roles.cache.has(roleId);
}

/** True when the member holds this core's own officer role. */
export function isCoreOfficer(member: MemberRoles | null | undefined, core: { officerRoleId?: string | null } | null | undefined): boolean {
  return memberHasRole(member, core?.officerRoleId);
}

/**
 * May this member do `kind` on this core? Guild-wide access (the `guildWide` permission, by default the
 * one each kind used before) or this core's officer role. A null core (a guild-wide action, or a raid
 * with no core) needs guild-wide access.
 */
export function hasCorePermission(member: GuildMember | null | undefined, core: { officerRoleId?: string | null } | null | undefined, kind: CorePermissionKind,
  guildWide: Permission = CORE_GUILD_PERMISSION[kind]): boolean {
  if (!member) return false;
  if (hasPermission(member, guildWide)) return true;
  return isCoreOfficer(member as unknown as MemberRoles, core);
}
