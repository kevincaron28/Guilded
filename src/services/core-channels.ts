import { grantable, grantableOptions } from "./grantable.js";
import { currentGuildScope } from "./guild-scope.js";
import {
  ChannelType, OverwriteType, PermissionFlagsBits,
  type Guild as DiscordGuild, type OverwriteResolvable
} from "discord.js";
import type { PrismaClient, RaidCore } from "../generated/prisma/client.js";
import { isPermissionRole, type Permission } from "../permissions.js";
import { BRAND } from "../brand.js";

// A raid core's own Discord role and channels.
//
// Role: named after the core, given by the bot to everyone in the core (main roster, bench and
// trial) and taken off when they leave it. Kept in step by syncCoreRole, which runs with every
// roster refresh (so adding, removing, trial, approve, /core add|remove and /core edit all
// follow without their own code).
//
// Channels (made automatically when a core is created, since 5.0; "Create channels" in /core
// edit and "Update bot messages" in /setup fill in what is missing): a category named after
// the core with
//   #<core>-signups  roster message (pinned) and raid signup posts   visible to the guild, only the bot posts
//   #<core>-raid-log loot awards and raid reports (FR journal)       visible to the guild, only the bot posts
//   #<core>-officers attendance, applications, officers' chat        Guild Master + the core's officer role (its raid leaders)
//   #<core>-chat     the core's own chat                             core role, its officers, Guild Master
//   🔊 <core>        voice                                           core role, its officers, Guild Master
//   #<core>-strategies boss plans (28 December 2026)                 core role reads, its officers and the Guild Master write
// The strategies channel is made only for a new core and by "Create channels & role" (`strategies: true`), never by the repair at every
// bot start or "Update bot messages": those run for every core of every server, and would bring back one an officer deleted.
// Since 10 December 2026 a new core has these four text channels: several RaidCore columns point at
// the same channel (roster = signups, loot = raid log, attendance = officers = applications). Cores
// made earlier keep their separate channels until /core compact merges them (compactCoreChannels).
// Deleting the core removes its linked channels, all children of its category, and its role.
// Failed cleanup keeps the core record so the officer can fix permissions and retry.
// If the bot lacks Manage Roles / Manage Channels the core still works with the shared channels.
//
// Officer role (2 December 2026): "<Core> Officer" / "Officier <Core>", made with the core (and for
// older cores at their next roster refresh), stored as officerRoleId. Officers and Guild Masters
// give it with /core officer; holders manage that core only (see hasCorePermission in permissions.ts)
// and read its officers-only channels. Made with Manage Events when the bot may, so /lead shows.
//
// Raider role: one role for everyone in any core of the server (syncRaiderRole), next to each
// core's own role.
//
// Public core channels follow the configured general raid signup channel's audience, so
// multi-game servers keep their game gates. Without a configured raid channel, guild roles
// (member, applicant, welcome, leadership and core roles) provide the legacy audience.
//
// Members only (20 December 2026, off by default): a core with RaidCore.membersOnly keeps its category,
// signups and roster channels to its own role, its officers and leadership. Every path that opens those
// channels to the guild (start, "Update bot messages", a new core, /core compact) hides them instead.

type Db = Pick<PrismaClient, "raidCore" | "raidCoreMember"> & Partial<Pick<PrismaClient, "guildSettings" | "raidCoreStrategy">>;
type CoreLike = Pick<RaidCore, "id" | "name" | "roleId" | "categoryId" | "rosterChannelId" | "signupChannelId" | "lootChannelId" | "raidLogChannelId" | "chatChannelId" | "voiceChannelId" | "attendanceChannelId"> & Partial<Pick<RaidCore, "applicationChannelId" | "officerChannelId" | "officerRoleId" | "strategyChannelId">>;

const LEADERSHIP: Permission[] = ["guildMaster", "officer", "raidLeader"];

// "Tuesday MC" -> "tuesday-mc" (Discord text channel names are lower case, no spaces).
export function coreSlug(name: string): string {
  const slug = name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return slug || "core";
}

// French suffixes stay the default: existing guilds' channels keep the names they were made with.
export function coreChannelNames(name: string, language: string | null = "fr") {
  const slug = coreSlug(name);
  const [loot, reports, attendance, officers] = language === "en" ? ["loot", "reports", "attendance", "officers"] : ["butin", "rapports", "presences", "officiers"];
  return { category: `⚔️ ${name}`.slice(0, 100), roster: `${slug}-roster`, signups: `${slug}-signups`, loot: `${slug}-${loot}`, reports: `${slug}-${reports}`, raidLog: `${slug}-${language === "en" ? "raid-log" : "journal"}`, chat: `${slug}-chat`, strategies: `${slug}-strategies`, attendance: `${slug}-${attendance}`, officers: `${slug}-${officers}`, voice: `🔊 ${name}`.slice(0, 100) };
}

export const coreChannelLanguage = async (database: Db, guildId: string) =>
  (await database.guildSettings?.findUnique({ where: { guildId }, select: { language: true } }))?.language ?? null;

// Creates the core's role when it has none (or it was deleted). Returns its id, or null when
// Discord refused (the bot needs Manage Roles).
export async function ensureCoreRole(guild: DiscordGuild, database: Db, core: CoreLike): Promise<string | null> {
  await guild.roles.fetch();
  if (core.roleId && guild.roles.cache.has(core.roleId)) return core.roleId;
  const role = await guild.roles.create({ name: core.name.slice(0, 100), mentionable: true, reason: `${BRAND.name}: raid core role` }).catch(() => null);
  if (!role) return null;
  await database.raidCore.update({ where: { id: core.id }, data: { roleId: role.id } });
  return role.id;
}

// "Tuesday Officer" / "Officier Tuesday": the name of a core's officer role.
export function coreOfficerRoleName(name: string, language: string | null = "fr"): string {
  return (language === "en" ? `${name} Officer` : `Officier ${name}`).slice(0, 100);
}
const isGeneratedOfficerRoleName = (roleName: string, coreName: string) =>
  roleName === coreOfficerRoleName(coreName, "en") || roleName === coreOfficerRoleName(coreName, "fr");

type OfficerCore = Pick<RaidCore, "id" | "guildId" | "name"> & Partial<Pick<RaidCore, "officerRoleId" | "attendanceChannelId" | "applicationChannelId" | "officerChannelId" | "chatChannelId" | "voiceChannelId" | "strategyChannelId">>;

// Creates the core's officer role when it has none (or it was deleted); a role already named like it
// is taken instead of making a second one. Returns its id, or null when Discord refused (no Manage
// Roles): the core then works with guild-wide officers only. Never throws.
export async function ensureCoreOfficerRole(guild: DiscordGuild, database: Db, core: OfficerCore): Promise<string | null> {
  try {
    await guild.roles.fetch();
    if (core.officerRoleId && guild.roles.cache.has(core.officerRoleId)) return core.officerRoleId;
    const name = coreOfficerRoleName(core.name, await coreChannelLanguage(database, core.guildId));
    const create = (permissions: bigint[]) => guild.roles.create({ name, mentionable: true, permissions, reason: `${BRAND.name}: raid core officer role` }).catch(() => null);
    // Manage Events shows /lead to them (raids, loot, EP/GP); the bot still checks the core on every action.
    const role = guild.roles.cache.find((existing) => existing.name === name) ?? await create([PermissionFlagsBits.ManageEvents]) ?? await create([]);
    if (!role) return null;
    await database.raidCore.update({ where: { id: core.id }, data: { officerRoleId: role.id } });
    await grantCoreOfficerChannels(guild, { ...core, officerRoleId: role.id });
    return role.id;
  } catch (error) {
    console.error("Failed to create the core officer role", error);
    return null;
  }
}

// The core's officer role reads and writes the core's officers-only channels (presences, applications,
// officers) and its private chat and voice. Only the role's own entry is touched. Never throws.
export async function grantCoreOfficerChannels(guild: DiscordGuild, core: Omit<OfficerCore, "id" | "guildId" | "name">): Promise<number> {
  let changed = 0;
  const roleId = core.officerRoleId;
  if (!roleId) return changed;
  for (const id of new Set([core.attendanceChannelId, core.applicationChannelId, core.officerChannelId, core.chatChannelId, core.voiceChannelId, core.strategyChannelId])) {
    if (!id) continue;
    const channel = await guild.channels.fetch(id).catch(() => null);
    if (!channel || !("permissionOverwrites" in channel)) continue;
    const current = channel.permissionOverwrites.cache.get(roleId);
    if (current?.allow.has(PermissionFlagsBits.ViewChannel) && current.allow.has(PermissionFlagsBits.SendMessages)) continue;
    const voice = channel.type === ChannelType.GuildVoice;
    if (await channel.permissionOverwrites.edit(roleId, grantableOptions(guild, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, ...(voice ? { Connect: true, Speak: true } : {}) }),
      { reason: `${BRAND.name}: raid core officers` }).then(() => true, () => false)) changed++;
  }
  return changed;
}

const RAIDER_ROLE_NAMES = ["Raider", "Raideur"];

// The one "Raider" / "Raideur" role of everyone in any raid core of this Discord server (roster, bench
// and trial), next to each core's own role. A role the bot made is also taken off members in no core;
// an existing role of that name it adopted is only given (an officer may hand it out by hand too).
// Never throws: a missing Manage Roles only leaves the role out.
export async function syncRaiderRole(guild: DiscordGuild, database: Db, guildId: string): Promise<{ added: number; removed: number }> {
  const result = { added: 0, removed: 0 };
  if (!database.guildSettings) return result;
  try {
    const settings = await database.guildSettings.findUnique({ where: { guildId }, select: { raiderRoleId: true, raiderRoleManaged: true, language: true } });
    if (!settings) return result;
    await guild.roles.fetch();
    let roleId = settings.raiderRoleId && guild.roles.cache.has(settings.raiderRoleId) ? settings.raiderRoleId : null;
    let managed = settings.raiderRoleManaged;
    if (!roleId) {
      const existing = guild.roles.cache.find((role) => RAIDER_ROLE_NAMES.includes(role.name));
      const role = existing ?? await guild.roles.create({ name: settings.language === "fr" ? "Raideur" : "Raider", mentionable: true, reason: `${BRAND.name}: raid core members` }).catch(() => null);
      if (!role) return result;
      roleId = role.id;
      managed = !existing;
      await database.guildSettings.update({ where: { guildId }, data: { raiderRoleId: roleId, raiderRoleManaged: managed } });
    }
    // Every core of this Discord server counts (a server can hold more than one in-game guild).
    const cores = await database.raidCore.findMany({ where: { guild: { discordId: guild.id } }, select: { members: { select: { member: { select: { discordUserId: true } } } } } });
    const wanted = new Set(cores.flatMap((core) => core.members.map((entry) => entry.member.discordUserId)));
    const members = guild.members.cache.size >= guild.memberCount ? guild.members.cache : await guild.members.fetch().catch(() => null);
    if (!members) return result;
    for (const member of members.values()) {
      const has = member.roles.cache.has(roleId);
      if (wanted.has(member.id) && !has) {
        if (await member.roles.add(roleId, `${BRAND.name}: in a raid core`).then(() => true, () => false)) result.added++;
      } else if (managed && !wanted.has(member.id) && has) {
        if (await member.roles.remove(roleId, `${BRAND.name}: in no raid core`).then(() => true, () => false)) result.removed++;
      }
    }
  } catch (error) {
    console.error("Failed to sync the Raider role", error);
  }
  return result;
}

// Gives the core role to everyone in the core and takes it off everyone else. Returns what
// changed. Never throws (a missing permission must not undo the roster change behind it).
export async function syncCoreRole(guild: DiscordGuild, database: Db, coreId: string): Promise<{ added: number; removed: number }> {
  const result = { added: 0, removed: 0 };
  try {
    const core = await database.raidCore.findUnique({ where: { id: coreId }, include: { members: { include: { member: true } } } });
    if (!core) return result;
    const roleId = await ensureCoreRole(guild, database, core);
    if (!roleId) return result;
    const wanted = new Set(core.members.map((entry) => entry.member.discordUserId));
    // The member cache is kept current by the GuildMembers intent; fetch everyone only when it
    // is incomplete (a fetch per refresh would run into Discord's rate limit).
    const members = guild.members.cache.size >= guild.memberCount ? guild.members.cache : await guild.members.fetch().catch(() => null);
    if (!members) return result;
    for (const member of members.values()) {
      const has = member.roles.cache.has(roleId);
      if (wanted.has(member.id) && !has) {
        if (await member.roles.add(roleId, `${BRAND.name}: joined raid core ${core.name}`).then(() => true, () => false)) result.added++;
      } else if (!wanted.has(member.id) && has) {
        if (await member.roles.remove(roleId, `${BRAND.name}: left raid core ${core.name}`).then(() => true, () => false)) result.removed++;
      }
    }
    // Since 2 December 2026: the core's officer role (older cores get theirs here) and the Raider role.
    await ensureCoreOfficerRole(guild, database, core);
    await syncRaiderRole(guild, database, core.guildId);
  } catch (error) {
    console.error("Failed to sync the core role", error);
  }
  return result;
}

const GUILD_ROLES: Permission[] = ["guildMaster", "officer", "raidLeader", "dkpOfficer", "lootLeader", "classLeader"];

// The roles that read every core's roster and signups channels (see the top of this file).
export async function corePublicAudience(guild: DiscordGuild, database: Db, guildId: string): Promise<{ viewers: string[]; denied: string[]; restricted: boolean }> {
  const settings = database.guildSettings ? await database.guildSettings.findUnique({ where: { guildId } }) : null;
  // A multi-game server's existing raid channel defines who belongs to its raid audience.
  // Never broaden that gate to welcome/member roles belonging to another game.
  if (settings?.raidSignupChannelId) {
    const source = await guild.channels.fetch(settings.raidSignupChannelId);
    if (!source || !('permissionOverwrites' in source)) throw new Error("Raid signups channel unavailable; core permissions were not broadened.");
    const everyone = source.permissionOverwrites.cache.get(guild.roles.everyone.id);
    const restricted = everyone?.deny.has(PermissionFlagsBits.ViewChannel) === true ||
      (!everyone?.allow.has(PermissionFlagsBits.ViewChannel) && !openServer(guild));
    const viewers = source.permissionOverwrites.cache.filter(overwrite => overwrite.id !== guild.roles.everyone.id && overwrite.allow.has(PermissionFlagsBits.ViewChannel)).map(overwrite => overwrite.id);
    const denied = source.permissionOverwrites.cache.filter(overwrite => overwrite.id !== guild.roles.everyone.id && overwrite.deny.has(PermissionFlagsBits.ViewChannel)).map(overwrite => overwrite.id);
    return { viewers, denied, restricted };
  }
  const cores = await database.raidCore.findMany({ where: { guildId }, select: { roleId: true } });
  const ids = new Set<string>([
    ...(currentGuildScope()?.memberRoleId ? [currentGuildScope()!.memberRoleId!] : []),
    ...(settings?.memberRoleId ? [settings.memberRoleId] : []),
    ...(settings?.applicantRoleId ? [settings.applicantRoleId] : []),
    ...(settings?.welcomeRoleIds ?? []),
    ...cores.flatMap((core) => (core.roleId ? [core.roleId] : [])),
    ...guild.roles.cache.filter((role) => GUILD_ROLES.some((permission) => isPermissionRole(permission, role))).map((role) => role.id)
  ]);
  ids.delete(guild.roles.everyone.id);
  return { viewers: [...ids].filter((id) => guild.roles.cache.has(id)), denied: [], restricted: Boolean(currentGuildScope()?.memberRoleId) };
}

export async function guildViewerRoleIds(guild: DiscordGuild, database: Db, guildId: string): Promise<string[]> {
  return (await corePublicAudience(guild, database, guildId)).viewers;
}

// True when the server shows channels to @everyone by default (no role needed to read).
const openServer = (guild: DiscordGuild) => guild.roles.everyone.permissions.has(PermissionFlagsBits.ViewChannel);

// Who (besides the core's own roles and the bot) reads a core channel. Standard since 10 December
// 2026 (owner): a core's chat, voice and officers channels are the core's own: its members (chat and
// voice), its officer role (= its raid leaders) and the Guild Master; guild-wide Officers and Raid
// Leaders no longer see them. A core without an officer role keeps guild Officers on the officers
// channel so someone besides the Guild Master can run it. Public channels keep all of leadership.
// The journal (raid log and loot, owner 11 December 2026) is the core's own too: its members read it,
// its officer role and the Guild Master write in it; only the signups channel stays guild-wide.
// The strategies channel ("plans") is read like the journal; a player an officer lets in by hand stays, as in the chat.
type CoreAccess = "public" | "private" | "officers" | "journal" | "plans";
function coreAccessRoles(access: CoreAccess, officerRoleId: string | null, guild: DiscordGuild): Permission[] {
  if (access === "public") return LEADERSHIP;
  const hasOfficerRole = !!officerRoleId && guild.roles.cache.has(officerRoleId);
  return access === "officers" && !hasOfficerRole ? ["guildMaster", "officer"] : ["guildMaster"];
}

// Applies that standard to a core's existing chat, voice, officers and journal channels: takes back
// the read given to guild-wide Officer, Raid Leader and other leadership roles (other than the Guild
// Master), and makes sure the core's role, officer role, the Guild Master and the bot are in.
// Overwrites of other roles or members an officer added by hand stay, except on the journal (raid
// log and loot), which used to copy its public category: every read the bot does not want goes.
// A journal that is also the signups or roster channel (an officer's own setup) is left alone.
// Never throws.
export async function restrictCorePrivateChannels(guild: DiscordGuild, core: Pick<CoreLike, "roleId" | "chatChannelId" | "voiceChannelId"> & Partial<Pick<CoreLike, "officerChannelId" | "officerRoleId" | "attendanceChannelId" | "applicationChannelId" | "raidLogChannelId" | "lootChannelId" | "signupChannelId" | "rosterChannelId" | "categoryId" | "strategyChannelId">>): Promise<number> {
  let changed = 0;
  const leadership = new Set(guild.roles.cache.filter(role => GUILD_ROLES.some(permission => isPermissionRole(permission, role))).map(role => role.id));
  const publicIds = new Set([core.signupChannelId, core.rosterChannelId, core.categoryId].filter((id): id is string => !!id));
  const journal = (id: string | null | undefined) => (id && !publicIds.has(id) ? id : null);
  const targets: [string | null | undefined, CoreAccess][] = [[core.chatChannelId, "private"], [core.voiceChannelId, "private"],
    [core.officerChannelId, "officers"], [core.attendanceChannelId, "officers"], [core.applicationChannelId, "officers"],
    [journal(core.raidLogChannelId), "journal"], [journal(core.lootChannelId), "journal"], [journal(core.strategyChannelId), "plans"]];
  const seen = new Set<string>();
  for (const [id, access] of targets) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    try {
      const channel = await guild.channels.fetch(id).catch(() => null);
      if (!channel || !("permissionOverwrites" in channel)) continue;
      const wanted = overwrites(guild, core.roleId ?? guild.roles.everyone.id, access, [], false, [], core.officerRoleId ?? null);
      const keep = new Set(wanted.map(entry => String(entry.id)));
      let touched = false;
      for (const entry of channel.permissionOverwrites.cache.values()) {
        if (keep.has(entry.id) || (access !== "journal" && !leadership.has(entry.id))) continue;
        if (await channel.permissionOverwrites.delete(entry.id, `${BRAND.name}: raid core channels are the core's own`).then(() => true, () => false)) touched = true;
      }
      for (const entry of wanted) {
        const roleOrMember = String(entry.id);
        if (roleOrMember === guild.roles.everyone.id || (roleOrMember === core.roleId && access === "officers")) continue;
        const current = channel.permissionOverwrites.cache.get(roleOrMember);
        const readOnly = (access === "journal" || access === "plans") && roleOrMember === core.roleId;
        if (current?.allow.has(PermissionFlagsBits.ViewChannel) && (!readOnly || current.deny.has(PermissionFlagsBits.SendMessages))) continue;
        if (await channel.permissionOverwrites.edit(roleOrMember, grantableOptions(guild, { ViewChannel: true, SendMessages: !readOnly, ReadMessageHistory: true, ...(channel.type === ChannelType.GuildVoice ? { Connect: true, Speak: true } : {}) }),
          { reason: `${BRAND.name}: raid core channels` }).then(() => true, () => false)) touched = true;
      }
      const everyone = channel.permissionOverwrites.cache.get(guild.roles.everyone.id);
      if (!everyone?.deny.has(PermissionFlagsBits.ViewChannel)) {
        if (await channel.permissionOverwrites.edit(guild.roles.everyone.id, { ViewChannel: false }).then(() => true, () => false)) touched = true;
      }
      if (touched) changed++;
    } catch (error) {
      console.error("Failed to restrict a core's private channel", error);
    }
  }
  return changed;
}

function overwrites(guild: DiscordGuild, roleId: string, access: CoreAccess, viewers: string[] = [], restricted = false, denied: string[] = [], officerRoleId: string | null = null): OverwriteResolvable[] {
  const leadership = coreAccessRoles(access, officerRoleId, guild);
  const leaders = guild.roles.cache.filter((role) => leadership.some((permission) => isPermissionRole(permission, role)));
  const me = guild.members.me;
  const list: OverwriteResolvable[] = [];
  if (access === "public") {
    // The guild reads; only the bot (and leadership) posts. Buttons on the bot's posts still work.
    // A server that hides channels from @everyone keeps doing so: its guild roles read them.
    list.push(restricted
      ? { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] }
      : openServer(guild) || viewers.length === 0
      ? { id: guild.roles.everyone.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory], deny: [PermissionFlagsBits.SendMessages] }
      : { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.SendMessages] });
    for (const id of viewers) list.push({ id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory] });
    // The core's own role always reads its signups, whatever game role its members picked.
    if (roleId !== guild.roles.everyone.id) list.push({ id: roleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory] });
    for (const id of denied) list.push({ id, deny: [PermissionFlagsBits.ViewChannel] });
  } else if (access === "officers") {
    list.push({ id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] });
  } else if (access === "journal" || access === "plans") {
    // Members read the bot's raid log, loot and boss plans; they do not post there.
    list.push({ id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] });
    if (roleId !== guild.roles.everyone.id) list.push({ id: roleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory], deny: [PermissionFlagsBits.SendMessages] });
  } else {
    list.push({ id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] });
    list.push({ id: roleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak] });
  }
  for (const role of leaders.values()) {
    list.push({ id: role.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak] });
  }
  // The core's own officers read its private and officers-only channels.
  if (officerRoleId && access !== "public" && guild.roles.cache.has(officerRoleId)) {
    list.push({ id: officerRoleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak] });
  }
  if (me) list.push({ id: me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages, PermissionFlagsBits.Connect] });
  return grantable(guild, [...new Map(list.map(entry => [entry.id, entry])).values()]);
}

export const coreApplicationChannelName = (name: string, language: string | null = "fr") =>
  `${coreSlug(name)}-${language === "en" ? "applications" : "candidatures"}`;

// Permission overwrites of a core's own applications channel: hidden from everyone, readable and
// writable by the guild's Guild Master and Officer roles, the core's own officer role (when it has
// one) and the bot. Not the core role itself: applicants are never shown each other's forms.
export function applicationChannelOverwrites(guild: DiscordGuild, officerRoleId: string | null): OverwriteResolvable[] {
  // The "officers" layout lists only @everyone (denied), Guild Master / Officer and the bot.
  const filtered = overwrites(guild, guild.roles.everyone.id, "officers", [], false, [], officerRoleId);
  if (officerRoleId && guild.roles.cache.has(officerRoleId) && !filtered.some(entry => entry.id === officerRoleId)) {
    filtered.push({ id: officerRoleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] });
  }
  return [...new Map(filtered.map(entry => [entry.id, entry])).values()];
}

// Opt-in: an officer presses "Create application channel" on the core's post. Makes (or keeps) one
// officers-only channel for this core and remembers it; nothing is created automatically.
export async function createCoreApplicationChannel(guild: DiscordGuild, database: Db, coreId: string): Promise<{ channelId: string; created: boolean }> {
  const core = await database.raidCore.findUniqueOrThrow({ where: { id: coreId } });
  await guild.channels.fetch();
  if (core.applicationChannelId && guild.channels.cache.has(core.applicationChannelId)) return { channelId: core.applicationChannelId, created: false };
  // A core with the compact layout (10 December 2026) takes its applications in the officers channel.
  if (core.officerChannelId && guild.channels.cache.has(core.officerChannelId)) {
    await database.raidCore.update({ where: { id: core.id }, data: { applicationChannelId: core.officerChannelId } });
    return { channelId: core.officerChannelId, created: false };
  }
  await guild.roles.fetch();
  const name = coreApplicationChannelName(core.name, await coreChannelLanguage(database, core.guildId));
  const parent = core.categoryId && guild.channels.cache.has(core.categoryId) ? core.categoryId : undefined;
  const channel = await guild.channels.create({
    name, type: ChannelType.GuildText, ...(parent ? { parent } : {}),
    topic: `Applications to ${core.name} (officers only)`.slice(0, 1024),
    permissionOverwrites: applicationChannelOverwrites(guild, core.officerRoleId ?? null),
    reason: `${BRAND.name}: application channel for core ${core.name}`
  });
  await database.raidCore.update({ where: { id: core.id }, data: { applicationChannelId: channel.id } });
  return { channelId: channel.id, created: true };
}

// Why Discord refused a channel, in the server's language and with what to do about it.
export function channelProblem(error: unknown, language: string | null): string {
  const fr = language !== "en", code = (error as { code?: unknown } | null)?.code, text = error instanceof Error ? error.message : "";
  if (code === 30013) return fr ? "Ce serveur a déjà 500 salons, la limite de Discord. Supprimes-en un, puis réessaie." : "This server already has 500 channels, Discord's limit. Delete one, then try again.";
  if (/CHANNEL_PARENT_MAX_CHANNELS|Maximum number of channels in category/i.test(text)) return fr ? "La catégorie de ce core a déjà 50 salons, la limite de Discord. Déplaces-en un ailleurs, puis réessaie." : "This core's category already has 50 channels, Discord's limit. Move one somewhere else, then try again.";
  if (code === 50013 || code === 50001) return fr ? "Discord m'a refusé un salon : donne à mon rôle « Gérer les salons » et « Gérer les rôles », puis réessaie." : "Discord refused me a channel: give my role \"Manage Channels\" and \"Manage Roles\", then try again.";
  return text || (fr ? "Je n'ai pas pu créer les salons." : "Could not create the channels.");
}

// Creates what is missing of the core's role, category and four channels (safe to press again:
// existing ones are kept). Returns the names created. `strategies` also makes the strategies channel: only for a new core or an
// officer's own click (see the top of this file).
export async function createCoreChannels(guild: DiscordGuild, database: Db, coreId: string, options: { strategies?: boolean } = {}): Promise<string[]> {
  const core = await database.raidCore.findUniqueOrThrow({ where: { id: coreId } });
  const audience = await corePublicAudience(guild, database, core.guildId);
  const roleId = await ensureCoreRole(guild, database, core);
  if (!roleId) throw new Error("I could not create the core's role: give my role \"Manage Roles\" (and \"Manage Channels\").");
  // The officer role is made with the core; without it the channels are made for guild officers only.
  const officerRoleId = await ensureCoreOfficerRole(guild, database, core);
  await guild.channels.fetch();
  const language = await coreChannelLanguage(database, core.guildId);
  const names = coreChannelNames(core.name, language);
  const created: string[] = [];
  const exists = (id: string | null) => !!id && guild.channels.cache.has(id);
  // What this run made. Saved even when a later channel is refused (a full server or category, a right taken away), so the next press goes on
  // from there and never makes a channel twice.
  const made: { categoryId?: string; signupChannelId?: string; raidLogChannelId?: string; officerChannelId?: string; chatChannelId?: string; voiceChannelId?: string } = {};
  const saving = async <T>(work: () => Promise<T>): Promise<T> => {
    try { return await work(); } catch (error) {
      if (Object.keys(made).length) await database.raidCore.update({ where: { id: core.id }, data: made });
      throw new Error(channelProblem(error, language), { cause: error });
    }
  };

  // A members-only core's channels are made hidden, so they never show to the guild even for a moment.
  const readers = core.membersOnly ? { viewers: [], restricted: true, denied: [] } : audience;
  let categoryId = core.categoryId;
  if (!exists(categoryId)) {
    const category = await saving(() => guild.channels.create({ name: names.category, type: ChannelType.GuildCategory,
      permissionOverwrites: overwrites(guild, roleId, "public", readers.viewers, readers.restricted, readers.denied), reason: `${BRAND.name}: raid core channels` }));
    made.categoryId = categoryId = category.id;
    created.push(names.category);
  }
  const make = async (current: string | null, name: string, type: ChannelType.GuildText | ChannelType.GuildVoice, access: CoreAccess, field?: Exclude<keyof typeof made, "categoryId">) => {
    if (exists(current)) return current as string;
    const channel = await saving(() => guild.channels.create({
      name, type, parent: categoryId as string, permissionOverwrites: overwrites(guild, roleId, access, readers.viewers, readers.restricted, readers.denied, officerRoleId), reason: `${BRAND.name}: raid core channels`
    }));
    if (field) made[field] = channel.id;
    created.push(type === ChannelType.GuildVoice ? name : `#${name}`);
    return channel.id;
  };
  // Compact layout (10 December 2026): signups (+ roster), raid log (+ loot), officers (+ attendance),
  // chat and voice. A channel an older core already has is kept as it is; only what is missing is
  // pointed at the compact channel (/core compact merges the old ones).
  const signupChannelId = await make(core.signupChannelId, names.signups, ChannelType.GuildText, "public", "signupChannelId");
  const raidLogChannelId = await make(core.raidLogChannelId, names.raidLog, ChannelType.GuildText, "journal", "raidLogChannelId");
  const officerChannelId = await make(core.officerChannelId, names.officers, ChannelType.GuildText, "officers", "officerChannelId");
  const chatChannelId = await make(core.chatChannelId, names.chat, ChannelType.GuildText, "private", "chatChannelId");
  const oldStrategies = core.strategyChannelId ?? null;
  // Refused: the core still gets everything else first, then the officer is told.
  let refused: unknown = null;
  const strategyChannelId = options.strategies
    ? await make(oldStrategies, names.strategies, ChannelType.GuildText, "plans").catch((error: unknown) => { refused = error; return oldStrategies; }) : oldStrategies;
  // A new channel starts empty: its list and cards are posted again, with the plans already written.
  if (strategyChannelId !== oldStrategies) await database.raidCoreStrategy?.updateMany({ where: { coreId: core.id }, data: { messageId: null } });
  const voiceChannelId = await make(core.voiceChannelId, names.voice, ChannelType.GuildVoice, "private", "voiceChannelId");
  const rosterChannelId = exists(core.rosterChannelId) ? core.rosterChannelId as string : signupChannelId;
  const lootChannelId = exists(core.lootChannelId) ? core.lootChannelId as string : raidLogChannelId;
  const attendanceChannelId = exists(core.attendanceChannelId) ? core.attendanceChannelId as string : officerChannelId;
  // The roster message moves when its channel changed: the old one (shared channel) is removed.
  const movingRoster = core.rosterChannelId !== rosterChannelId;
  await database.raidCore.update({
    where: { id: core.id },
    data: { categoryId, rosterChannelId, signupChannelId, lootChannelId, raidLogChannelId, chatChannelId, voiceChannelId, attendanceChannelId, officerChannelId, ...(movingRoster ? { rosterMessageId: null } : {}),
      ...(strategyChannelId !== oldStrategies ? { strategyChannelId, strategyMessageId: null } : {}) }
  });
  // Channels made before the officer role (older cores) let it in too.
  await grantCoreOfficerChannels(guild, { officerRoleId, attendanceChannelId, applicationChannelId: core.applicationChannelId, officerChannelId, chatChannelId, voiceChannelId, strategyChannelId });
  // Only the category and signups (+ roster) are the guild's; the journal is the core's (11 December 2026).
  if (core.membersOnly) await hideCoreChannels(guild, database, { id: core.id, guildId: core.guildId, roleId, officerRoleId, categoryId, rosterChannelId, signupChannelId });
  else await openCoreChannels(guild, database, core.guildId, [categoryId, rosterChannelId, signupChannelId], [roleId]);
  await restrictCorePrivateChannels(guild, { roleId, officerRoleId, chatChannelId, voiceChannelId, officerChannelId, attendanceChannelId, applicationChannelId: core.applicationChannelId,
    raidLogChannelId, lootChannelId, signupChannelId, rosterChannelId, categoryId, strategyChannelId });
  if (refused) throw refused;
  return created;
}

// Makes sure every guild role can read these (roster and signups) channels: adds what is
// missing, and on a server that hides channels from @everyone, takes back an @everyone read
// given by an older version. Only the entries it needs are touched (an officer's own overwrites
// stay). Never throws. Returns how many channels changed.
export async function openCoreChannels(guild: DiscordGuild, database: Db, guildId: string, channelIds: (string | null)[], coreRoleIds: (string | null)[] = []): Promise<number> {
  let changed = 0;
  try {
    const audience = await corePublicAudience(guild, database, guildId);
    const { denied, restricted } = audience;
    // The cores' own roles read their signups even when the guild's audience is a game role.
    const viewers = [...new Set([...audience.viewers, ...coreRoleIds.filter((id): id is string => !!id && guild.roles.cache.has(id))])];
    for (const id of new Set(channelIds)) {
      if (!id) continue;
      const channel = await guild.channels.fetch(id).catch(() => null);
      if (!channel || (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildCategory)) continue;
      let touched = false;
      const leaders = new Set(guild.roles.cache.filter(role => LEADERSHIP.some(permission => isPermissionRole(permission, role))).map(role => role.id));
      for (const roleId of denied) {
        if (roleId === guild.members.me?.id || leaders.has(roleId) || channel.permissionOverwrites.cache.get(roleId)?.deny.has(PermissionFlagsBits.ViewChannel)) continue;
        await channel.permissionOverwrites.edit(roleId, { ViewChannel: false });
        touched = true;
      }
      if (restricted) {
        const protectedIds = new Set([guild.members.me?.id, ...viewers, ...denied,
          ...guild.roles.cache.filter(role => LEADERSHIP.some(permission => isPermissionRole(permission, role))).map(role => role.id)]);
        for (const entry of channel.permissionOverwrites.cache.values()) {
          if (entry.id === guild.roles.everyone.id || protectedIds.has(entry.id) || !entry.allow.has(PermissionFlagsBits.ViewChannel)) continue;
          await channel.permissionOverwrites.edit(entry.id, { ViewChannel: null, ReadMessageHistory: null });
          touched = true;
        }
        const everyone = channel.permissionOverwrites.cache.get(guild.roles.everyone.id);
        if (!everyone?.deny.has(PermissionFlagsBits.ViewChannel) || !everyone.deny.has(PermissionFlagsBits.SendMessages)) {
          await channel.permissionOverwrites.edit(guild.roles.everyone.id, { ViewChannel: false, SendMessages: false });
          touched = true;
        }
      }
      for (const roleId of viewers) {
        if (denied.includes(roleId)) continue;
        const current = channel.permissionOverwrites.cache.get(roleId);
        if (current?.allow.has(PermissionFlagsBits.ViewChannel) && current.allow.has(PermissionFlagsBits.ReadMessageHistory)) continue;
        if (await channel.permissionOverwrites.edit(roleId, { ViewChannel: true, ReadMessageHistory: true }).then(() => true, () => false)) touched = true;
      }
      const everyone = channel.permissionOverwrites.cache.get(guild.roles.everyone.id);
      if (!restricted && !openServer(guild) && viewers.length > 0 && everyone?.allow.has(PermissionFlagsBits.ViewChannel)) {
        if (await channel.permissionOverwrites.edit(guild.roles.everyone.id, { ViewChannel: null, ReadMessageHistory: null, SendMessages: false }).then(() => true, () => false)) touched = true;
      }
      if (touched) changed++;
    }
  } catch (error) {
    console.error("Failed to open the core channels to the guild", error);
  }
  return changed;
}

type HiddenCore = Pick<CoreLike, "id" | "roleId" | "categoryId" | "rosterChannelId" | "signupChannelId"> & Pick<RaidCore, "guildId"> & Partial<Pick<RaidCore, "officerRoleId">>;

// A members-only core's category, signups and roster channels: the core's role reads them, its officer
// role and leadership (Guild Master, Officer, Raid Leader) too, and every other role's read goes.
// Members an officer let in one by one stay. The bot's own access comes first: when it cannot be given,
// the channel is left as it is. A channel the rest of the guild needs (the guild's own signups or roster
// channel, or one shared with a core that is not members only) is never hidden. Never throws.
export async function hideCoreChannels(guild: DiscordGuild, database: Db, core: HiddenCore): Promise<{ changed: number; failed: string[]; shared: string[] }> {
  const result = { changed: 0, failed: [] as string[], shared: [] as string[] };
  const ids = [...new Set([core.categoryId, core.signupChannelId, core.rosterChannelId].filter((id): id is string => !!id))];
  try {
    const settings = database.guildSettings ? await database.guildSettings.findUnique({ where: { guildId: core.guildId } }) : null;
    const others = await database.raidCore.findMany({ where: { guildId: core.guildId }, select: { id: true, membersOnly: true, categoryId: true, rosterChannelId: true, signupChannelId: true } });
    const needed = new Set([settings?.raidSignupChannelId, settings?.coreChannelId,
      ...others.filter((other) => other.id !== core.id && !other.membersOnly).flatMap((other) => [other.categoryId, other.rosterChannelId, other.signupChannelId])]);
    const everyoneId = guild.roles.everyone.id, me = guild.members.me?.id;
    const readers = [core.roleId].filter((id): id is string => !!id && id !== everyoneId && guild.roles.cache.has(id));
    const leaders = [...new Set([core.officerRoleId, ...guild.roles.cache.filter((role) => LEADERSHIP.some((permission) => isPermissionRole(permission, role))).map((role) => role.id)])]
      .filter((id): id is string => !!id && guild.roles.cache.has(id));
    const keep = new Set([everyoneId, me, ...readers, ...leaders]);
    const reason = `${BRAND.name}: this raid core is members only`;
    for (const id of ids) {
      if (needed.has(id)) { result.shared.push(id); continue; }
      try {
        const channel = await guild.channels.fetch(id).catch(() => null);
        if (!channel || (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildCategory)) continue;
        const current = channel.permissionOverwrites.cache;
        const reads = (entryId: string) => current.get(entryId)?.allow.has(PermissionFlagsBits.ViewChannel) === true;
        let touched = false;
        if (me && !reads(me)) {
          await channel.permissionOverwrites.edit(me, { ViewChannel: true, SendMessages: true, EmbedLinks: true, ReadMessageHistory: true }, { reason });
          touched = true;
        }
        for (const roleId of [...readers, ...leaders]) {
          if (reads(roleId)) continue;
          await channel.permissionOverwrites.edit(roleId, { ViewChannel: true, ReadMessageHistory: true }, { reason });
          touched = true;
        }
        const everyone = current.get(everyoneId);
        if (!everyone?.deny.has(PermissionFlagsBits.ViewChannel) || !everyone.deny.has(PermissionFlagsBits.SendMessages)) {
          await channel.permissionOverwrites.edit(everyoneId, { ViewChannel: false, SendMessages: false }, { reason });
          touched = true;
        }
        for (const entry of [...current.values()]) {
          if (entry.type !== OverwriteType.Role || keep.has(entry.id) || !entry.allow.has(PermissionFlagsBits.ViewChannel)) continue;
          await channel.permissionOverwrites.edit(entry.id, { ViewChannel: null, ReadMessageHistory: null }, { reason });
          touched = true;
        }
        if (touched) result.changed++;
      } catch (error) {
        console.error("Failed to hide a members-only core's channel", error);
        result.failed.push(id);
      }
    }
  } catch (error) {
    console.error("Failed to hide a members-only core's channels", error);
    result.failed = ids;
  }
  return result;
}

// The "Members only" switch of /core edit: saves it, then hides the core's channels or gives them back
// to the guild. Returns the channels it could not change and the ones it left alone because the guild needs them.
export async function setCoreMembersOnly(guild: DiscordGuild, database: Db, coreId: string, membersOnly: boolean): Promise<{ failed: string[]; shared: string[] }> {
  const core = await database.raidCore.update({ where: { id: coreId }, data: { membersOnly } });
  if (membersOnly) {
    const { failed, shared } = await hideCoreChannels(guild, database, core);
    return { failed, shared };
  }
  const failed: string[] = [];
  const ids = [...new Set([core.categoryId, core.rosterChannelId, core.signupChannelId].filter((id): id is string => !!id))];
  try {
    const audience = await corePublicAudience(guild, database, core.guildId);
    // A server that is open to @everyone gets its open channel back (openCoreChannels only adds roles).
    if (!audience.restricted && (openServer(guild) || audience.viewers.length === 0)) {
      for (const id of ids) {
        const channel = await guild.channels.fetch(id).catch(() => null);
        if (!channel || !("permissionOverwrites" in channel) || !channel.permissionOverwrites.cache.get(guild.roles.everyone.id)?.deny.has(PermissionFlagsBits.ViewChannel)) continue;
        await channel.permissionOverwrites.edit(guild.roles.everyone.id, { ViewChannel: true, ReadMessageHistory: true, SendMessages: false }).catch(() => { failed.push(id); });
      }
    }
  } catch (error) {
    console.error("Failed to open a raid core's channels again", error);
    return { failed: ids, shared: [] };
  }
  await openCoreChannels(guild, database, core.guildId, ids, [core.roleId]);
  return { failed, shared: [] };
}

// Every core's category, roster and signups channels, readable by the guild and the core's own
// role (a members-only core's are hidden instead); the journal (raid log and loot) is the core's own (owner, 11 December 2026).
export async function openAllCoreChannels(guild: DiscordGuild, database: Db, guildId: string): Promise<number> {
  const cores = await database.raidCore.findMany({ where: { guildId }, select: { id: true, guildId: true, membersOnly: true, roleId: true, officerRoleId: true, categoryId: true, rosterChannelId: true, signupChannelId: true, lootChannelId: true, raidLogChannelId: true, strategyChannelId: true } });
  let changed = await openCoreChannels(guild, database, guildId, cores.filter((core) => !core.membersOnly).flatMap((core) => [core.categoryId, core.rosterChannelId, core.signupChannelId]), cores.map((core) => core.roleId));
  for (const core of cores) {
    if (core.membersOnly) changed += (await hideCoreChannels(guild, database, core)).changed;
    if (!core.roleId) continue;
    changed += await restrictCorePrivateChannels(guild, { ...core, chatChannelId: null, voiceChannelId: null });
  }
  return changed;
}

// After a rename: the role, the category and the channels follow the new name.
export async function renameCoreDiscord(guild: DiscordGuild, core: CoreLike, language: string | null, oldName?: string): Promise<void> {
  const names = coreChannelNames(core.name, language);
  const rename = async (id: string | null, name: string) => {
    if (!id) return;
    const channel = await guild.channels.fetch(id).catch(() => null);
    if (channel && "setName" in channel) await channel.setName(name, `${BRAND.name}: raid core renamed`).catch(() => undefined);
  };
  if (core.roleId) {
    const role = await guild.roles.fetch(core.roleId).catch(() => null);
    await role?.setName(core.name.slice(0, 100), `${BRAND.name}: raid core renamed`).catch(() => undefined);
  }
  // The officer role follows when it still has the name the bot gave it (a role an officer picked keeps its own).
  if (core.officerRoleId && oldName) {
    const role = await guild.roles.fetch(core.officerRoleId).catch(() => null);
    if (role && isGeneratedOfficerRoleName(role.name, oldName)) await role.setName(coreOfficerRoleName(core.name, language), `${BRAND.name}: raid core renamed`).catch(() => undefined);
  }
  // Several columns can point at one channel (compact layout): it is renamed once, to its compact name.
  const targets = new Map<string, string>();
  const claim = (id: string | null | undefined, name: string) => { if (id && !targets.has(id)) targets.set(id, name); };
  const columns = [core.signupChannelId, core.raidLogChannelId, core.officerChannelId ?? null, core.lootChannelId, core.rosterChannelId, core.attendanceChannelId, core.applicationChannelId ?? null];
  const shared = (id: string | null | undefined) => !!id && columns.filter((column) => column === id).length > 1;
  claim(core.categoryId, names.category);
  claim(core.signupChannelId, names.signups);
  claim(core.raidLogChannelId, shared(core.raidLogChannelId) ? names.raidLog : names.reports);
  claim(core.officerChannelId, names.officers);
  claim(core.lootChannelId, shared(core.lootChannelId) ? names.raidLog : names.loot);
  claim(core.rosterChannelId, shared(core.rosterChannelId) ? names.signups : names.roster);
  claim(core.attendanceChannelId, shared(core.attendanceChannelId) ? names.officers : names.attendance);
  claim(core.chatChannelId, names.chat);
  claim(core.strategyChannelId, names.strategies);
  claim(core.voiceChannelId, names.voice);
  // the opt-in applications channel too (it kept the old name, 10 Dec 2026)
  claim(core.applicationChannelId, shared(core.applicationChannelId) ? names.officers : coreApplicationChannelName(core.name, language));
  for (const [id, name] of targets) await rename(id, name);
}

export type CompactResult = {
  /** The channels the core keeps, by column. */
  kept: { signups: string; raidLog: string; officers: string };
  /** Old channels removed because nobody but bots ever wrote in them. */
  deleted: string[];
  /** Old channels with human messages: renamed "<name>-old" and left. */
  renamedOld: { id: string; name: string }[];
  /** True when the core already had the compact layout (nothing to merge). */
  alreadyCompact: boolean;
  rosterReposted: boolean;
};

// True when the last ~100 messages of the channel hold nothing written by a person. A channel that
// cannot be read counts as having people's messages (it is kept).
async function onlyBotMessages(channel: unknown): Promise<boolean> {
  const messages = (channel as { messages?: { fetch: (options: { limit: number }) => Promise<Map<string, { author: { bot: boolean }; system?: boolean }>> } }).messages;
  if (!messages) return false;
  try {
    const recent = await messages.fetch({ limit: 100 });
    for (const message of recent.values()) if (!message.author.bot && !message.system) return false;
    return true;
  } catch {
    return false;
  }
}

// Moves an EXISTING core to the compact layout (10 December 2026): signups (+ roster), raid log (+ loot),
// officers (+ attendance + applications), chat and voice. Keeps the signups channel, the reports channel
// (renamed raid-log / journal) and the officers channel, points the columns at them, re-posts the roster
// message in signups through `postRoster` (and removes the old copy), and clears away the now-unused
// roster, loot, attendance and separate applications channels: deleted only when their last 100 messages
// were all written by bots, otherwise renamed "<name>-old" and left. Safe to run again.
export async function compactCoreChannels(
  guild: DiscordGuild, database: Db, coreId: string, postRoster?: () => Promise<boolean>
): Promise<CompactResult> {
  const first = await database.raidCore.findUniqueOrThrow({ where: { id: coreId } });
  // Makes anything still missing (signups, raid log, officers) and keeps what exists.
  await createCoreChannels(guild, database, coreId);
  const core = await database.raidCore.findUniqueOrThrow({ where: { id: coreId } });
  const language = await coreChannelLanguage(database, core.guildId);
  const names = coreChannelNames(core.name, language);
  const signups = core.signupChannelId, raidLog = core.raidLogChannelId, officers = core.officerChannelId;
  if (!signups || !raidLog || !officers) throw new Error("The core's signups, raid log or officers channel could not be made: give my role \"Manage Channels\".");
  const keep = new Set([signups, raidLog, officers, core.chatChannelId, core.voiceChannelId].filter((id): id is string => !!id));
  const old = [...new Set([core.rosterChannelId, core.lootChannelId, core.attendanceChannelId, core.applicationChannelId].filter((id): id is string => !!id && !keep.has(id)))];
  const rosterMoved = core.rosterChannelId !== signups;
  const alreadyCompact = old.length === 0 && !rosterMoved && core.lootChannelId === raidLog && core.attendanceChannelId === officers
    && (!core.applicationChannelId || core.applicationChannelId === officers);

  await database.raidCore.update({ where: { id: core.id }, data: {
    rosterChannelId: signups, lootChannelId: raidLog, attendanceChannelId: officers,
    ...(core.applicationChannelId ? { applicationChannelId: officers } : {}),
    ...(rosterMoved ? { rosterMessageId: null } : {})
  } });

  const rename = async (id: string, name: string) => {
    const channel = await guild.channels.fetch(id).catch(() => null);
    if (channel && "setName" in channel && channel.name !== name) await channel.setName(name, `${BRAND.name}: compact raid core channels`).catch(() => undefined);
  };
  await rename(signups, names.signups);
  await rename(raidLog, names.raidLog);
  await rename(officers, names.officers);
  await grantCoreOfficerChannels(guild, { officerRoleId: core.officerRoleId ?? null, attendanceChannelId: officers, applicationChannelId: officers, officerChannelId: officers });
  if (core.membersOnly) await hideCoreChannels(guild, database, { ...core, rosterChannelId: signups });
  else await openCoreChannels(guild, database, core.guildId, [core.categoryId, signups], [core.roleId]);
  await restrictCorePrivateChannels(guild, { roleId: core.roleId, officerRoleId: core.officerRoleId, chatChannelId: null, voiceChannelId: null,
    raidLogChannelId: raidLog, lootChannelId: raidLog, signupChannelId: signups, rosterChannelId: signups, categoryId: core.categoryId });

  // The old roster message goes (its channel may stay), then the roster is posted in signups.
  if (rosterMoved && first.rosterMessageId && core.rosterChannelId) {
    const oldRoster = await guild.channels.fetch(core.rosterChannelId).catch(() => null);
    if (oldRoster?.isTextBased()) {
      const message = await oldRoster.messages.fetch(first.rosterMessageId).catch(() => null);
      await message?.delete().catch(() => undefined);
    }
  }
  const rosterReposted = postRoster ? await postRoster().catch(() => false) : false;

  const result: CompactResult = { kept: { signups, raidLog, officers }, deleted: [], renamedOld: [], alreadyCompact, rosterReposted };
  for (const id of old) {
    const channel = await guild.channels.fetch(id).catch(() => null);
    if (!channel) continue;
    if (await onlyBotMessages(channel)) {
      if (await channel.delete(`${BRAND.name}: compact raid core channels`).then(() => true, () => false)) { result.deleted.push(channel.name); continue; }
    }
    const name = `${channel.name}-old`.slice(0, 100);
    if ("setName" in channel && await channel.setName(name, `${BRAND.name}: compact raid core channels`).then(() => true, () => false)) result.renamedOld.push({ id, name });
    else result.renamedOld.push({ id, name: channel.name });
  }
  return result;
}

// Creates the channels of a new (or pre-5.0) core and moves its roster message there. Never
// throws: returns what was created, or the reason it could not (a missing permission).
export async function setupCoreDiscord(
  guild: DiscordGuild, database: Db, coreId: string,
  removeOldRoster: (messageId: string | null, channelId: string | null) => Promise<void>, options: { strategies?: boolean } = {}
): Promise<{ created: string[]; error?: string }> {
  try {
    const before = await database.raidCore.findUniqueOrThrow({ where: { id: coreId } });
    const created = await createCoreChannels(guild, database, coreId, options);
    const after = await database.raidCore.findUnique({ where: { id: coreId } });
    // The roster message moved: the one left in the shared roster channel is removed.
    if (after && before.rosterChannelId !== after.rosterChannelId) await removeOldRoster(before.rosterMessageId, before.rosterChannelId);
    return { created };
  } catch (error) {
    return { created: [], error: error instanceof Error ? error.message : "Could not create the core's channels." };
  }
}

// Retained so uninstall can recognize archives left by older bot versions.
export const ARCHIVE_CATEGORY = "🗄️ Archived cores";

// Remove children before the category: Discord leaves them behind when only the category goes.
// Keep the category and role on channel failures, preserving both discovery and access for retry.
export async function deleteCoreDiscord(guild: DiscordGuild, core: CoreLike): Promise<{ removed: number; failed: string[] }> {
  const result = { removed: 0, failed: [] as string[] };
  const channelIds = new Set([core.rosterChannelId, core.signupChannelId, core.lootChannelId,
    core.raidLogChannelId, core.chatChannelId, core.voiceChannelId, core.attendanceChannelId, core.applicationChannelId, core.officerChannelId, core.strategyChannelId].filter((id): id is string => !!id));
  if (core.categoryId) {
    try {
      const channels = await guild.channels.fetch();
      for (const channel of channels.values()) {
        if (channel && "parentId" in channel && channel.parentId === core.categoryId) channelIds.add(channel.id);
      }
    } catch {
      // Without a fresh inventory we cannot safely declare the category fully cleaned up.
      result.failed.push(`channels in category ${core.categoryId}`);
      return result;
    }
  }
  const isGone = (error: unknown, code: number) => typeof error === "object" && error !== null && "code" in error && error.code === code;
  const reason = `${BRAND.name}: raid core deleted`;
  const removeChannel = async (id: string) => {
    try {
      const channel = await guild.channels.fetch(id);
      if (channel) {
        await channel.delete(reason);
        result.removed++;
      }
    } catch (error) {
      if (!isGone(error, 10003)) result.failed.push(`channel ${id}`); // Unknown Channel means already deleted.
    }
  };
  for (const id of channelIds) await removeChannel(id);
  if (result.failed.length > 0) return result;
  if (core.categoryId) await removeChannel(core.categoryId);
  if (result.failed.length > 0) return result;
  if (core.roleId) {
    try {
      const role = await guild.roles.fetch(core.roleId);
      if (role) {
        await role.delete(reason);
        result.removed++;
      }
    } catch (error) {
      if (!isGone(error, 10011)) result.failed.push(`role ${core.roleId}`); // Unknown Role means already deleted.
    }
  }
  // The officer role goes too when the bot made it (a role an officer picked is kept).
  if (core.officerRoleId) {
    const role = await guild.roles.fetch(core.officerRoleId).catch(() => null);
    if (role && isGeneratedOfficerRoleName(role.name, core.name)) {
      if (await role.delete(reason).then(() => true, () => false)) result.removed++;
    }
  }
  return result;
}
