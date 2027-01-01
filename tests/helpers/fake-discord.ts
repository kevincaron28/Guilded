/* eslint-disable @typescript-eslint/no-explicit-any -- raw Discord payloads and discord.js internals */
import { EventEmitter } from "node:events";
import { ChannelType, Client, ClientUser, Collection, ComponentType, DiscordAPIError, GatewayIntentBits, PermissionFlagsBits, PermissionsBitField, type Guild } from "discord.js";

// A pretend Discord: the real discord.js client over an in-memory API that refuses what Discord refuses (missing permissions,
// hidden channels, role order, Community-only channel types, message limits). Nothing leaves the process.

export const FAKE_GUILD_ID = "900000000000000001";
export const FAKE_BOT_ID = "900000000000000002";
export const FAKE_OWNER_ID = "900000000000000003";
export const FAKE_APP_ID = "900000000000000004";
export const FAKE_BOT_ROLE = "900000000000000005";

interface Overwrite { id: string; type: number; allow: string; deny: string }
export interface FakeChannel {
  id: string; guild_id: string; type: number; name: string; topic?: string | null; parent_id: string | null; position: number;
  permission_overwrites: Overwrite[]; available_tags?: unknown[]; thread_metadata?: unknown; owner_id?: string; flags?: number;
}
export interface FakeRole { id: string; name: string; permissions: string; position: number; managed: boolean; mentionable: boolean; hoist: boolean; color: number; colors: object; flags: number }
interface FakeMessage { id: string; channel_id: string; content: string; embeds: unknown[]; components: unknown[]; pinned: boolean; attachments: unknown[]; author: object; timestamp: string; [key: string]: unknown }

export interface FakeDiscordOptions {
  /** The bot role's permissions. Default: exactly the invite link's. */
  permissions: bigint;
  /** What @everyone may do. Default: a new Discord server's own default. */
  everyone?: bigint;
  community?: boolean;
  /** Existing roles, lowest first; the bot's role sits above the first `botAbove` of them (all by default). */
  roles?: { name: string; permissions?: bigint }[];
  botAbove?: number;
  channels?: { name: string; type?: ChannelType; parent?: string; hidden?: boolean; topic?: string }[];
  locale?: string;
  name?: string;
}

/** @everyone on a server Discord just made. */
export const NEW_SERVER_EVERYONE = (["ViewChannel", "CreateInstantInvite", "ChangeNickname", "SendMessages", "SendMessagesInThreads", "CreatePublicThreads", "CreatePrivateThreads", "EmbedLinks",
  "AttachFiles", "AddReactions", "UseExternalEmojis", "ReadMessageHistory", "Connect", "Speak", "Stream", "UseVAD", "UseApplicationCommands", "CreateEvents"] as const).reduce((bits, name) => bits | PermissionFlagsBits[name], 0n);
/** A careful admin's @everyone: read, write, react, nothing about threads or files. */
export const CAREFUL_EVERYONE = (["ViewChannel", "SendMessages", "ReadMessageHistory", "AddReactions", "Connect", "Speak", "UseApplicationCommands"] as const).reduce((bits, name) => bits | PermissionFlagsBits[name], 0n);

const TEXT_TYPES = new Set<number>([ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.PublicThread, ChannelType.PrivateThread, ChannelType.AnnouncementThread, ChannelType.GuildVoice]);
const COMMUNITY_TYPES = new Set<number>([ChannelType.GuildAnnouncement, ChannelType.GuildStageVoice, ChannelType.GuildForum]);

/** Everything Discord counts when it accepts or refuses a message. Returns the first problem. */
export function messageProblem(body: { content?: string | null; embeds?: any[]; components?: any[] }, limit = 2000): string | null {
  if ((body.content ?? "").length > limit) return `content is ${body.content!.length} characters (max ${limit})`;
  const embeds = body.embeds ?? [];
  if (embeds.length > 10) return "more than 10 embeds";
  let total = 0;
  for (const embed of embeds) {
    const fields = embed.fields ?? [];
    total += (embed.title ?? "").length + (embed.description ?? "").length + (embed.footer?.text ?? "").length + (embed.author?.name ?? "").length;
    if ((embed.title ?? "").length > 256) return "embed title over 256";
    if ((embed.description ?? "").length > 4096) return "embed description over 4096";
    if (fields.length > 25) return "more than 25 embed fields";
    for (const field of fields) {
      total += field.name.length + field.value.length;
      if (!field.name.length || field.name.length > 256) return "embed field name empty or over 256";
      if (!field.value.length || field.value.length > 1024) return `embed field value empty or over 1024 (${field.name})`;
    }
  }
  if (total > 6000) return `embeds total ${total} characters (max 6000)`;
  const rows = body.components ?? [];
  if (rows.length > 5 && rows.every((row: any) => row.type === ComponentType.ActionRow)) return "more than 5 rows";
  const ids = new Set<string>();
  for (const row of rows) {
    if (row.type !== ComponentType.ActionRow) continue;
    if (!row.components?.length || row.components.length > 5) return "row with 0 or more than 5 components";
    if (row.components.length > 1 && row.components.some((c: any) => c.type !== ComponentType.Button)) return "a menu shares its row";
    for (const c of row.components) {
      if (c.custom_id !== undefined) {
        if (c.custom_id.length < 1 || c.custom_id.length > 100) return `custom_id length ${c.custom_id.length}`;
        if (ids.has(c.custom_id)) return `duplicate custom_id ${c.custom_id}`;
        ids.add(c.custom_id);
      }
      if (c.type === ComponentType.Button && !c.label && !c.emoji) return "button without a label";
      if ((c.label ?? "").length > 80) return `button label over 80: ${c.label}`;
      if ((c.placeholder ?? "").length > 150) return "placeholder over 150";
      if (c.type === ComponentType.StringSelect) {
        if (!c.options?.length || c.options.length > 25) return `menu ${c.custom_id} has ${c.options?.length ?? 0} options`;
        const values = new Set(c.options.map((o: any) => o.value));
        if (values.size !== c.options.length) return `menu ${c.custom_id} repeats a value`;
        for (const o of c.options) if (!o.label || o.label.length > 100 || o.value.length > 100 || (o.description ?? "").length > 100) return `menu ${c.custom_id}: option too long or empty (${o.label})`;
        if (c.options.filter((o: any) => o.default).length > (c.max_values ?? 1)) return `menu ${c.custom_id} has too many defaults`;
      }
    }
  }
  return null;
}

export class FakeDiscord {
  readonly client: Client<true>;
  readonly channels = new Map<string, FakeChannel>();
  readonly roles = new Map<string, FakeRole>();
  readonly members = new Map<string, { user: any; roles: string[]; nick: string | null; joined_at: string; deaf: boolean; mute: boolean; flags: number }>();
  readonly messages = new Map<string, FakeMessage>();
  /** Every request, in order: "POST /guilds/…/channels". */
  readonly calls: string[] = [];
  /** Refusals the bot received: code and route. */
  readonly refused: { code: number; route: string; detail: string }[] = [];
  readonly dms: { to: string; body: any }[] = [];
  private next = 1_000_000_000_000_000_000n;
  guild!: Guild;

  constructor(private readonly options: FakeDiscordOptions) {
    this.client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] }) as Client<true>;
    const role = (id: string, name: string, permissions: bigint, position: number, managed = false) => this.roles.set(id, { id, name, permissions: String(permissions), position, managed, mentionable: false, hoist: false, color: 0, colors: { primary_color: 0, secondary_color: null, tertiary_color: null }, flags: 0 });
    role(FAKE_GUILD_ID, "@everyone", options.everyone ?? NEW_SERVER_EVERYONE, 0);
    const existing = options.roles ?? [];
    const above = options.botAbove ?? existing.length;
    existing.forEach((entry, i) => role(this.id(), entry.name, entry.permissions ?? 0n, i < above ? i + 1 : i + 2));
    role(FAKE_BOT_ROLE, "Guilded", options.permissions, above + 1, true);
    this.addMember(FAKE_BOT_ID, "Guilded", [FAKE_BOT_ROLE], true);
    this.addMember(FAKE_OWNER_ID, "Owner", []);
    for (const entry of options.channels ?? []) {
      const parent = entry.parent ? [...this.channels.values()].find((c) => c.name === entry.parent)?.id ?? null : null;
      const id = this.id();
      this.channels.set(id, { id, guild_id: FAKE_GUILD_ID, type: entry.type ?? ChannelType.GuildText, name: entry.name, topic: entry.topic ?? null, parent_id: parent, position: this.channels.size,
        permission_overwrites: entry.hidden ? [{ id: FAKE_GUILD_ID, type: 0, allow: "0", deny: String(PermissionFlagsBits.ViewChannel) }] : [] });
    }
    const user = { id: FAKE_BOT_ID, username: "Guilded", discriminator: "0", avatar: null, bot: true };
    (this.client as any).user = new (ClientUser as any)(this.client, user);
    (this.client as any).application = { id: FAKE_APP_ID, commands: { cache: new Map() } };
    (this.client.rest as any).request = (request: any) => this.handle(request);
    this.guild = (this.client.guilds as any)._add({
      id: FAKE_GUILD_ID, name: options.name ?? "Fresh Server", owner_id: FAKE_OWNER_ID, preferred_locale: options.locale ?? "en-US", features: options.community ? ["COMMUNITY"] : [],
      roles: [...this.roles.values()], channels: [...this.channels.values()], members: [...this.members.values()], emojis: [], stickers: [], member_count: 2, joined_at: new Date().toISOString(),
      system_channel_id: null, premium_tier: 0, verification_level: 0, explicit_content_filter: 0, mfa_level: 0, default_message_notifications: 0, nsfw_level: 0, system_channel_flags: 0, threads: [], voice_states: [], presences: [], stage_instances: [], guild_scheduled_events: []
    }, true);
  }

  id(): string { this.next += 1n; return String(this.next); }
  addMember(id: string, name: string, roles: string[], bot = false): void {
    this.members.set(id, { user: { id, username: name, global_name: name, discriminator: "0", avatar: null, bot }, roles, nick: null, joined_at: new Date(Date.now() - 86_400_000).toISOString(), deaf: false, mute: false, flags: 0 });
    if (this.guild) (this.guild.members as any)._add(this.members.get(id), true);
  }
  channelNamed(name: string): FakeChannel | undefined { return [...this.channels.values()].find((c) => c.name === name); }
  roleNamed(name: string): FakeRole | undefined { return [...this.roles.values()].find((r) => r.name === name); }
  messagesIn(channelId: string): FakeMessage[] { return [...this.messages.values()].filter((m) => m.channel_id === channelId); }

  /** Server-wide permissions of a member. */
  base(memberId: string): bigint {
    if (memberId === FAKE_OWNER_ID) return PermissionsBitField.All;
    const member = this.members.get(memberId);
    let bits = BigInt(this.roles.get(FAKE_GUILD_ID)!.permissions);
    for (const id of member?.roles ?? []) bits |= BigInt(this.roles.get(id)?.permissions ?? 0);
    return bits & PermissionFlagsBits.Administrator ? PermissionsBitField.All : bits;
  }
  inChannel(memberId: string, channelId: string): bigint {
    let channel = this.channels.get(channelId);
    if (channel?.thread_metadata) channel = this.channels.get(channel.parent_id!);
    let bits = this.base(memberId);
    if (!channel || bits === PermissionsBitField.All) return bits;
    const overwrites = channel.permission_overwrites;
    const everyone = overwrites.find((o) => o.id === FAKE_GUILD_ID);
    if (everyone) bits = (bits & ~BigInt(everyone.deny)) | BigInt(everyone.allow);
    let allow = 0n, deny = 0n;
    for (const o of overwrites) if (this.members.get(memberId)?.roles.includes(o.id)) { allow |= BigInt(o.allow); deny |= BigInt(o.deny); }
    bits = (bits & ~deny) | allow;
    const own = overwrites.find((o) => o.id === memberId);
    if (own) bits = (bits & ~BigInt(own.deny)) | BigInt(own.allow);
    // A channel you can't see gives nothing else.
    return bits & PermissionFlagsBits.ViewChannel ? bits : 0n;
  }
  private refuse(code: number, message: string, route: string, status = 403): never {
    this.refused.push({ code, route, detail: message });
    throw new DiscordAPIError({ code, message } as never, code, status, route.split(" ")[0]!, `https://discord.com/api${route.split(" ")[1]}`, {} as never);
  }
  private need(route: string, have: bigint, ...needed: (keyof typeof PermissionFlagsBits)[]): void {
    for (const name of needed) if (!(have & PermissionFlagsBits[name])) this.refuse(50013, `Missing Permissions`, `${route} [${name}]`);
  }
  private see(route: string, channelId: string): bigint {
    if (!this.channels.has(channelId)) this.refuse(10003, "Unknown Channel", route, 404);
    const have = this.inChannel(FAKE_BOT_ID, channelId);
    if (!(have & PermissionFlagsBits.ViewChannel)) this.refuse(50001, "Missing Access", route);
    return have;
  }
  /** "Only permissions your bot has in the guild can be allowed/denied." */
  private checkOverwrites(route: string, list: any[] | undefined, before: Overwrite[] = []): Overwrite[] {
    const base = this.base(FAKE_BOT_ID);
    return (list ?? []).map((o) => {
      const allow = BigInt(o.allow ?? 0), deny = BigInt(o.deny ?? 0);
      const was = before.find((b) => b.id === String(o.id));
      const extra = ((allow ^ BigInt(was?.allow ?? 0)) | (deny ^ BigInt(was?.deny ?? 0))) & ~base;
      if (extra) this.refuse(50013, "Missing Permissions", `${route} [overwrite needs ${new PermissionsBitField(extra).toArray().join(", ")}]`);
      return { id: String(o.id), type: Number(o.type ?? 0), allow: String(allow), deny: String(deny) };
    });
  }
  private changed(channel: FakeChannel): void { (this.client as any).actions.ChannelUpdate.handle(structuredClone(channel)); }

  private async handle(request: { method: string; fullRoute: string; body?: any; query?: URLSearchParams; files?: any[] }): Promise<unknown> {
    const route = `${request.method} ${request.fullRoute}`;
    this.calls.push(route);
    await Promise.resolve();
    // As on the wire: permissions and builders become plain JSON.
    const body = request.body ? JSON.parse(JSON.stringify(request.body)) : {};
    const parts = request.fullRoute.split("/").filter(Boolean);
    const base = this.base(FAKE_BOT_ID);
    const m = request.method.toUpperCase();

    if (parts[0] === "users" && parts[1] === "@me" && parts[2] === "channels") return { id: `dm${body.recipient_id}`, type: ChannelType.DM, recipients: [this.members.get(body.recipient_id)?.user ?? { id: body.recipient_id, username: "?", discriminator: "0" }] };
    if (parts[0] === "users") { const user = this.members.get(parts[1]!)?.user; if (!user) this.refuse(10013, "Unknown User", route, 404); return user; }
    if (parts[0] === "applications") return parts.at(-1) === "permissions" ? [] : [];
    if (parts[0] === "guilds") {
      const kind = parts[2];
      if (kind === "channels" && m === "GET") return [...this.channels.values()].filter((c) => !c.thread_metadata).map((c) => structuredClone(c));
      if (kind === "channels" && m === "POST") {
        this.need(route, base, "ManageChannels");
        if (body.parent_id) this.need(route, this.inChannel(FAKE_BOT_ID, body.parent_id), "ManageChannels");
        if (COMMUNITY_TYPES.has(body.type) && !this.options.community) this.refuse(50024, "Cannot execute action on this channel type", route, 400);
        if (!body.name || body.name.length > 100) this.refuse(50035, `Invalid Form Body name`, route, 400);
        if ((body.topic ?? "").length > (body.type === ChannelType.GuildForum ? 4096 : 1024)) this.refuse(50035, "Invalid Form Body topic", route, 400);
        if (this.channels.size >= 500) this.refuse(30013, "Maximum number of guild channels reached (500)", route, 400);
        const channel: FakeChannel = { id: this.id(), guild_id: FAKE_GUILD_ID, type: body.type ?? 0, name: body.name, topic: body.topic ?? null, parent_id: body.parent_id ?? null, position: this.channels.size,
          permission_overwrites: body.permission_overwrites ? this.checkOverwrites(route, body.permission_overwrites) : structuredClone(this.channels.get(body.parent_id)?.permission_overwrites ?? []),
          ...(body.available_tags ? { available_tags: body.available_tags.map((t: any) => ({ id: this.id(), moderated: false, emoji_id: null, emoji_name: null, ...t })) } : {}) };
        this.channels.set(channel.id, channel);
        return structuredClone(channel);
      }
      if (kind === "channels" && m === "PATCH") {
        this.need(route, base, "ManageChannels");
        for (const entry of body) { const c = this.channels.get(entry.id); if (!c) this.refuse(10003, "Unknown Channel", route, 404); this.see(route, entry.id); if (entry.position !== undefined) c!.position = entry.position; }
        return undefined;
      }
      if (kind === "roles" && m === "GET") return [...this.roles.values()].map((r) => ({ ...r }));
      if (kind === "roles" && m === "POST") {
        this.need(route, base, "ManageRoles");
        const extra = BigInt(body.permissions ?? 0) & ~base;
        if (extra) this.refuse(50013, "Missing Permissions", `${route} [role permissions]`);
        for (const r of this.roles.values()) if (r.position >= 1) r.position += 1;
        const role: FakeRole = { id: this.id(), name: body.name, permissions: String(body.permissions ?? 0), position: 1, managed: false, mentionable: !!body.mentionable, hoist: !!body.hoist, color: body.color ?? 0, colors: { primary_color: 0, secondary_color: null, tertiary_color: null }, flags: 0 };
        this.roles.set(role.id, role);
        for (const r of this.roles.values()) (this.guild.roles as any)._add({ ...r }, true);
        return { ...role };
      }
      if (kind === "roles" && m === "PATCH") { this.need(route, base, "ManageRoles"); const role = this.roles.get(parts[3]!); if (!role) this.refuse(10011, "Unknown Role", route, 404); Object.assign(role!, body); return { ...role! }; }
      if (kind === "roles" && m === "DELETE") { this.need(route, base, "ManageRoles"); this.roles.delete(parts[3]!); return undefined; }
      if (kind === "members" && parts[4] === "roles") {
        this.need(route, base, "ManageRoles");
        const role = this.roles.get(parts[5]!), top = Math.max(...this.members.get(FAKE_BOT_ID)!.roles.map((r) => this.roles.get(r)!.position));
        if (!role) this.refuse(10011, "Unknown Role", route, 404);
        if (role!.position >= top) this.refuse(50013, "Missing Permissions", `${route} [role above the bot]`);
        const member = this.members.get(parts[3]!)!;
        member.roles = m === "PUT" ? [...new Set([...member.roles, role!.id])] : member.roles.filter((r) => r !== role!.id);
        (this.guild.members as any)._add(member, true);
        return undefined;
      }
      if (kind === "members" && parts[3]) { const member = this.members.get(parts[3]); if (!member) this.refuse(10007, "Unknown Member", route, 404); return structuredClone(member); }
      if (kind === "members") return [...this.members.values()];
      if (kind === "threads") return { threads: [...this.channels.values()].filter((c) => c.thread_metadata), members: [] };
      if (kind === "invites" || kind === "scheduled-events" || kind === "webhooks" || kind === "emojis") return [];
      if (!kind) return { id: FAKE_GUILD_ID, name: this.guild.name, owner_id: FAKE_OWNER_ID, roles: [...this.roles.values()], features: [], emojis: [], stickers: [], preferred_locale: "en-US" };
    }
    if (parts[0] === "channels") {
      const channelId = parts[1]!;
      if (channelId.startsWith("dm")) { this.dms.push({ to: channelId.slice(2), body }); return this.message(channelId, body); }
      const have = this.see(route, channelId);
      const channel = this.channels.get(channelId)!;
      const kind = parts[2];
      if (!kind) {
        if (m === "GET") return structuredClone(channel);
        if (m === "DELETE") { this.need(route, have, "ManageChannels"); this.channels.delete(channelId); (this.client as any).actions.ChannelDelete.handle(channel); return structuredClone(channel); }
        this.need(route, have, channel.thread_metadata ? "ManageThreads" : "ManageChannels");
        if (body.permission_overwrites) { this.need(route, have, "ManageRoles"); channel.permission_overwrites = this.checkOverwrites(route, body.permission_overwrites, channel.permission_overwrites); }
        for (const key of ["name", "topic", "parent_id", "position", "flags", "available_tags"] as const) if (body[key] !== undefined) (channel as any)[key] = body[key];
        return structuredClone(channel);
      }
      if (kind === "permissions") {
        this.need(route, have, "ManageRoles");
        const id = parts[3]!;
        const next = m === "PUT" ? this.checkOverwrites(route, [{ id, ...body }], channel.permission_overwrites) : [];
        channel.permission_overwrites = [...channel.permission_overwrites.filter((o) => o.id !== id), ...next];
        this.changed(channel);
        return undefined;
      }
      if (kind === "threads" || (kind === "messages" && parts[4] === "threads")) {
        if (m === "GET") return { threads: [], members: [], has_more: false };
        this.need(route, have, channel.type === ChannelType.GuildForum ? "SendMessages" : "CreatePublicThreads");
        const thread: FakeChannel = { id: this.id(), guild_id: FAKE_GUILD_ID, type: ChannelType.PublicThread, name: body.name, parent_id: channelId, position: 0, permission_overwrites: [], owner_id: FAKE_BOT_ID, flags: 0,
          thread_metadata: { archived: false, auto_archive_duration: 1440, archive_timestamp: new Date().toISOString(), locked: false, create_timestamp: new Date().toISOString() } };
        this.channels.set(thread.id, thread);
        if (body.message) this.message(thread.id, body.message, thread.id);
        return structuredClone(thread);
      }
      if (kind === "thread-members" || kind === "typing" || kind === "invites" || kind === "webhooks") return kind === "invites" && m === "POST" ? { code: "fake", channel: { id: channelId, type: 0, name: channel.name } } : m === "GET" ? [] : undefined;
      if (kind === "messages" || kind === "pins") {
        this.need(route, have, "ReadMessageHistory");
        const pins = kind === "pins" || parts[3] === "pins";
        const messageId = pins ? parts[parts.indexOf("pins") + 1] : parts[3];
        if (pins && m === "GET") return { items: this.messagesIn(channelId).filter((x) => x.pinned).map((x) => ({ pinned_at: x.timestamp, message: x })), has_more: false };
        if (pins) { this.need(route, have, "PinMessages"); const target = this.messages.get(messageId!); if (!target) this.refuse(10008, "Unknown Message", route, 404); target!.pinned = m === "PUT"; return undefined; }
        if (parts[4] === "reactions" || parts[4] === "crosspost") { if (m === "PUT") this.need(route, have, "AddReactions"); return undefined; }
        if (parts[3] === "bulk-delete") { this.need(route, have, "ManageMessages"); for (const id of body.messages) this.messages.delete(id); return undefined; }
        if (m === "GET" && !messageId) return this.messagesIn(channelId).reverse().slice(0, 100);
        if (m === "POST") {
          if (!TEXT_TYPES.has(channel.type)) this.refuse(50008, "Cannot send messages in a non-text channel", route, 400);
          this.need(route, have, channel.thread_metadata ? "SendMessagesInThreads" : "SendMessages");
          if (body.embeds?.length) this.need(route, have, "EmbedLinks");
          if (request.files?.length) this.need(route, have, "AttachFiles");
          return this.message(channelId, body);
        }
        const existing = this.messages.get(messageId!);
        if (!existing) this.refuse(10008, "Unknown Message", route, 404);
        if (m === "PATCH") { this.checkMessage(route, body); Object.assign(existing!, body, { edited_timestamp: new Date().toISOString() }); return structuredClone(existing); }
        if (m === "DELETE") { this.messages.delete(messageId!); return undefined; }
        return structuredClone(existing);
      }
    }
    throw new Error(`fake Discord: ${route} is not modelled`);
  }
  private checkMessage(route: string, body: any): void { const problem = messageProblem(body); if (problem) this.refuse(50035, `Invalid Form Body: ${problem}`, route, 400); }
  private message(channelId: string, body: any, id = this.id()): FakeMessage {
    this.checkMessage(`POST /channels/${channelId}/messages`, body);
    const row: FakeMessage = { id, channel_id: channelId, content: body.content ?? "", embeds: body.embeds ?? [], components: body.components ?? [], pinned: false, attachments: [], author: this.members.get(FAKE_BOT_ID)!.user,
      timestamp: new Date().toISOString(), edited_timestamp: null, tts: false, mention_everyone: false, mentions: [], mention_roles: [], type: 0 };
    this.messages.set(id, row);
    return structuredClone(row);
  }
}

type Values = Record<string, unknown>;
export interface FakeInteraction { replies: any[]; last: any; interaction: any; click(customId: string, values?: string[]): Promise<any>; refusals: string[]; modals: any[]; /** First answers everyone in the channel can read. */ open: any[];
  /** A press on a component of `shown` (a sent or answered message), for handlers that main.ts calls by the id's prefix. */
  press(shown: any, customId: string, values?: string[], ephemeral?: boolean): any;
  /** The last form that was opened, sent with these texts, menu choices and picked member. */
  submit(customId: string, texts: Record<string, string>, menus?: Record<string, string[]>, picked?: any): any }

/** A slash command by a member: answers are checked against Discord's limits; clicks go to the reply's collector. */
export function fakeCommand(discord: FakeDiscord, options: Values & { group?: string; sub?: string } = {}, userId = FAKE_OWNER_ID, channelId?: string): FakeInteraction {
  const guild = discord.guild;
  const collector = Object.assign(new EventEmitter(), { stop(reason?: string) { collector.emit("end", new Map(), reason); } });
  const state: FakeInteraction = { replies: [], last: null, interaction: null, refusals: [], modals: [], open: [], click: async () => undefined, press: () => undefined, submit: () => undefined };
  const accept = (payload: any) => {
    const body = typeof payload === "string" ? { content: payload } : payload;
    const json = { ...(state.last ?? {}), ...body, ...(body.embeds ? { embeds: body.embeds.map((e: any) => e.toJSON?.() ?? e) } : {}), ...(body.components ? { components: body.components.map((c: any) => c.toJSON?.() ?? c) } : {}) };
    const problem = messageProblem(json);
    if (problem) { state.refusals.push(problem); throw new DiscordAPIError({ code: 50035, message: `Invalid Form Body: ${problem}` } as never, 50035, 400, "PATCH", "interaction", {} as never); }
    state.last = json; state.replies.push(json);
    return json;
  };
  const member = guild.members.cache.get(userId)!;
  const typed = (kind: string) => (name: string, required?: boolean) => { const value = options[name] ?? null; if (required && value === null) throw new Error(`fake: ${kind} option ${name} missing`); return value; };
  const base = { guild, guildId: guild.id, client: discord.client, member, user: member.user, memberPermissions: member.permissions, locale: options["locale"] ?? "en-US", channelId: channelId ?? null,
    get channel() { return channelId ? guild.channels.cache.get(channelId) ?? null : null; } };
  const seen = (p: any) => { if (!(Number(p?.flags ?? 0) & 64) && p?.ephemeral !== true) state.open.push(p ?? null); };
  const make = (extra: object): any => {
    const i: any = { ...base, id: discord.id(), deferred: false, replied: false, ephemeral: true, createdTimestamp: Date.now(),
      inCachedGuild: () => true, inGuild: () => true,
      async deferReply(p: any) { if (i.deferred || i.replied) throw new Error("already acknowledged"); i.deferred = true; seen(p); },
      async deferUpdate() { if (i.deferred || i.replied) throw new Error("already acknowledged"); i.deferred = true; },
      async reply(p: any) { if (i.deferred || i.replied) throw new Error("already acknowledged"); i.replied = true; seen(p); accept(p); return message; },
      async update(p: any) { if (i.deferred || i.replied) throw new Error("already acknowledged"); i.replied = true; accept(p); return message; },
      async editReply(p: any) { if (!i.deferred && !i.replied) throw new Error("not acknowledged"); accept(p); return message; },
      async followUp(p: any) { state.replies.push(p); return message; },
      async fetchReply() { return message; }, async deleteReply() {},
      async showModal(modal: any) { if (i.deferred || i.replied) throw new Error("already acknowledged"); i.replied = true; state.modals.push(modal.toJSON?.() ?? modal); }, ...extra };
    return i;
  };
  const message = { id: discord.id(), createMessageComponentCollector: () => collector, awaitMessageComponent: () => new Promise(() => undefined) };
  state.interaction = make({
    commandName: options["command"] ?? "setup", isChatInputCommand: () => true, isButton: () => false, isRepliable: () => true,
    options: { getSubcommand: () => options.sub ?? null, getSubcommandGroup: () => options.group ?? null, getString: typed("string"), getInteger: typed("integer"), getNumber: typed("number"), getBoolean: typed("boolean"),
      getChannel: typed("channel"), getRole: typed("role"), getUser: typed("user"), getMember: typed("member"), getAttachment: typed("attachment"), get: typed("any") }
  });
  const component = (shown: any, customId: string, values?: string[], ephemeral = true) => make({ customId, values: values ?? [], message: { ...message, flags: { has: () => ephemeral } }, component: shown, isModalSubmit: () => false,
    isButton: () => shown.type === ComponentType.Button, isStringSelectMenu: () => shown.type === ComponentType.StringSelect, isRoleSelectMenu: () => shown.type === ComponentType.RoleSelect,
    isChannelSelectMenu: () => shown.type === ComponentType.ChannelSelect, isUserSelectMenu: () => shown.type === ComponentType.UserSelect, isAnySelectMenu: () => shown.type !== ComponentType.Button });
  state.press = (shown, customId, values, ephemeral = true) => {
    const part = (shown?.components ?? []).flatMap((row: any) => row.components).find((c: any) => c.custom_id === customId);
    if (!part) throw new Error(`"${customId}" is not on the message`);
    return component(part, customId, values, ephemeral);
  };
  state.submit = (customId, texts, menus = {}, picked) => {
    const form = state.modals.at(-1);
    if (form?.custom_id !== customId) throw new Error(`"${customId}" is not the open form (${form?.custom_id})`);
    const boxes: string[] = form.components.map((label: any) => label.component.custom_id);
    for (const name of [...Object.keys(texts), ...Object.keys(menus)]) if (!boxes.includes(name)) throw new Error(`"${name}" is not on the form`);
    return make({ customId, message: null, isModalSubmit: () => true, isButton: () => false, isStringSelectMenu: () => false,
      fields: { fields: new Map(boxes.map((name) => [name, {}])), getTextInputValue: (name: string) => texts[name] ?? "", getStringSelectValues: (name: string) => menus[name] ?? [], getSelectedUsers: () => new Collection(picked ? [[picked.id, picked]] : []) } });
  };
  state.click = async (customId, values) => {
    const shown = (state.last?.components ?? []).flatMap((row: any) => row.components).find((c: any) => c.custom_id === customId);
    if (!shown) throw new Error(`"${customId}" is not on the screen: ${(state.last?.components ?? []).flatMap((r: any) => r.components).map((c: any) => c.custom_id).join(", ")}`);
    if (shown.disabled) throw new Error(`"${customId}" is greyed out`);
    const before = state.replies.length;
    const i = component(shown, customId, values);
    collector.emit("collect", i);
    // The last answer of a click is the one with no "⏳": wait for it.
    for (let turn = 0; turn < 3000; turn++) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      if (state.replies.length > before && !JSON.stringify(state.last).includes("⏳ ")) return state.last;
    }
    throw new Error(`no answer to ${customId}`);
  };
  return state;
}
