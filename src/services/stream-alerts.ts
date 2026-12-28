import type { PrismaClient } from "../generated/prisma/client.js";

// Go-live announcements (7 December 2026, owner): members add their Twitch, Kick or YouTube channel with the pinned
// "Add my stream" button in the server's streams channel (or /community stream add), and the bot posts once when they
// go live. Polling, not webhooks: Twitch EventSub would need a public callback through the website Worker and its
// signature headers; one Helix call covers 100 channels, so a check every 2 minutes is well inside the free limits.
// Everything here is free: a Twitch app, a Kick app and a YouTube Data API key, each optional (a platform without
// its keys is not checked and cannot be added).

export const STREAM_PLATFORMS = ["twitch", "kick", "youtube"] as const;
export type StreamPlatform = (typeof STREAM_PLATFORMS)[number];

export const PLATFORM_NAMES: Record<StreamPlatform, string> = { twitch: "Twitch", kick: "Kick", youtube: "YouTube" };
const PLATFORM_COLORS: Record<StreamPlatform, number> = { twitch: 0x9146ff, kick: 0x53fc18, youtube: 0xff0000 };
export const MAX_STREAMS_PER_MEMBER = 3;
export const MAX_STREAMS_PER_SERVER = 300;
// Community streamers (11 December 2026, owner): well-known streamers who are not members, added by officers. They are
// saved under this stand-in user id, so leaving members, /delete-my-data and "Remove my stream" never touch them.
export const COMMUNITY_STREAMER = "community";
export const MAX_COMMUNITY_STREAMS = 25;
export const isCommunity = (account: { userId: string }): boolean => account.userId === COMMUNITY_STREAMER;
// A stream that drops and comes back within this time is the same stream: no second post.
export const SAME_STREAM_MS = 15 * 60_000;
// A go-live post Discord refuses is tried on this many checks (about an hour), then that broadcast is left alone.
export const MAX_POST_TRIES = 30;
// An ended stream's post that can't be deleted (Discord is down) is tried again until this long after the stream was last seen.
const REMOVE_TRY_MS = 24 * 3_600_000;

export interface LiveInfo {
  /** The platform's id for this broadcast (Twitch stream id, YouTube video id, Kick start time). */
  id: string;
  title: string;
  game?: string | undefined;
  url: string;
  thumbnail?: string | undefined;
  startedAt?: Date | undefined;
  viewers?: number | undefined;
  displayName?: string | undefined;
}

export interface StreamProvider {
  platform: StreamPlatform;
  /** The channels among `logins` that are live now, keyed by login. Throws when the platform could not be asked. */
  live(logins: string[]): Promise<Map<string, LiveInfo>>;
}

type Fetch = typeof fetch;

export type ParsedStream = { platform: StreamPlatform; login: string } | { platform: "youtube"; handle: string };

const TWITCH_NAME = /^[a-z0-9_]{2,25}$/;
const KICK_NAME = /^[a-z0-9_-]{2,25}$/;
const YT_CHANNEL = /^UC[A-Za-z0-9_-]{22}$/;
const YT_HANDLE = /^[A-Za-z0-9._-]{3,30}$/;

/**
 * Reads what a member typed: a Twitch, Kick or YouTube link, a YouTube @handle, or a bare name (Twitch unless
 * `platform` says otherwise). Null when it is none of these.
 */
export function parseStreamInput(input: string, platform?: StreamPlatform): ParsedStream | null {
  const text = input.trim().replace(/^<|>$/g, "");
  if (!text) return null;
  let url: URL | null = null;
  if (/^(https?:\/\/)?([a-z0-9-]+\.)*(twitch\.tv|kick\.com|youtube\.com)(\/|$)/i.test(text)) {
    try { url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
  }
  if (url) {
    const host = url.hostname.toLowerCase().replace(/^(www|m)\./, "");
    const parts = url.pathname.split("/").filter(Boolean);
    if (host === "twitch.tv") {
      const name = (parts[0] ?? "").toLowerCase();
      return TWITCH_NAME.test(name) && !["directory", "videos", "settings", "p", "search"].includes(name) ? { platform: "twitch", login: name } : null;
    }
    if (host === "kick.com") {
      const name = (parts[0] ?? "").toLowerCase();
      return KICK_NAME.test(name) && !["categories", "browse", "following", "search"].includes(name) ? { platform: "kick", login: name } : null;
    }
    if (host === "youtube.com") {
      const first = parts[0] ?? "";
      if (first.startsWith("@") && YT_HANDLE.test(first.slice(1))) return { platform: "youtube", handle: first.slice(1) };
      if (first === "channel" && YT_CHANNEL.test(parts[1] ?? "")) return { platform: "youtube", login: parts[1]! };
      return null;
    }
    return null;
  }
  if (text.startsWith("@")) return YT_HANDLE.test(text.slice(1)) && (platform ?? "youtube") === "youtube" ? { platform: "youtube", handle: text.slice(1) } : null;
  if (YT_CHANNEL.test(text) && (platform ?? "youtube") === "youtube") return { platform: "youtube", login: text };
  const name = text.toLowerCase();
  const target = platform ?? "twitch";
  if (target === "twitch") return TWITCH_NAME.test(name) ? { platform: "twitch", login: name } : null;
  if (target === "kick") return KICK_NAME.test(name) ? { platform: "kick", login: name } : null;
  return YT_HANDLE.test(text) ? { platform: "youtube", handle: text } : null;
}

export const streamUrl = (platform: StreamPlatform, login: string): string =>
  platform === "twitch" ? `https://www.twitch.tv/${login}` : platform === "kick" ? `https://kick.com/${login}` : `https://www.youtube.com/channel/${login}`;

const chunks = <T>(list: T[], size: number): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));

/** A client-credentials token, fetched once and renewed a minute before it expires (or after a 401). */
function appToken(fetchImpl: Fetch, url: string, body: Record<string, string>) {
  let token: { value: string; until: number } | null = null;
  return {
    async get(): Promise<string> {
      if (token && token.until > Date.now()) return token.value;
      const response = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body).toString() });
      if (!response.ok) throw new Error(`token request failed (${response.status})`);
      const data = (await response.json()) as { access_token?: string; expires_in?: number };
      if (!data.access_token) throw new Error("token response without access_token");
      token = { value: data.access_token, until: Date.now() + Math.max(60, (data.expires_in ?? 3600) - 60) * 1000 };
      return token.value;
    },
    reset() { token = null; }
  };
}

/** Twitch Helix "Get Streams": up to 100 logins per call with an app access token. */
export function twitchProvider(clientId: string, clientSecret: string, fetchImpl: Fetch = fetch): StreamProvider {
  const token = appToken(fetchImpl, "https://id.twitch.tv/oauth2/token", { client_id: clientId, client_secret: clientSecret, grant_type: "client_credentials" });
  const call = async (query: string, retry = true): Promise<unknown> => {
    const response = await fetchImpl(`https://api.twitch.tv/helix/streams?${query}`, { headers: { "Client-Id": clientId, Authorization: `Bearer ${await token.get()}` } });
    if (response.status === 401 && retry) { token.reset(); return call(query, false); }
    if (!response.ok) throw new Error(`Twitch streams failed (${response.status})`);
    return response.json();
  };
  return {
    platform: "twitch",
    async live(logins) {
      const out = new Map<string, LiveInfo>();
      for (const part of chunks([...new Set(logins)], 100)) {
        const query = new URLSearchParams([["first", "100"], ...part.map((login) => ["user_login", login] as [string, string])]).toString();
        const data = (await call(query)) as { data?: { id: string; user_login: string; user_name?: string; game_name?: string; title?: string; viewer_count?: number; started_at?: string; thumbnail_url?: string; type?: string }[] };
        for (const s of data.data ?? []) {
          if (s.type && s.type !== "live") continue;
          const login = s.user_login.toLowerCase();
          out.set(login, {
            id: s.id, title: s.title || "", game: s.game_name || undefined, url: streamUrl("twitch", login),
            thumbnail: s.thumbnail_url?.replace("{width}", "640").replace("{height}", "360"),
            startedAt: s.started_at ? new Date(s.started_at) : undefined, viewers: s.viewer_count, displayName: s.user_name
          });
        }
      }
      return out;
    }
  };
}

/** Kick's official public API (api.kick.com/public/v1/channels by slug) with an app access token from id.kick.com. */
export function kickProvider(clientId: string, clientSecret: string, fetchImpl: Fetch = fetch): StreamProvider {
  const token = appToken(fetchImpl, "https://id.kick.com/oauth/token", { client_id: clientId, client_secret: clientSecret, grant_type: "client_credentials" });
  const call = async (query: string, retry = true): Promise<unknown> => {
    const response = await fetchImpl(`https://api.kick.com/public/v1/channels?${query}`, { headers: { Accept: "application/json", Authorization: `Bearer ${await token.get()}` } });
    if (response.status === 401 && retry) { token.reset(); return call(query, false); }
    if (!response.ok) throw new Error(`Kick channels failed (${response.status})`);
    return response.json();
  };
  return {
    platform: "kick",
    async live(logins) {
      const out = new Map<string, LiveInfo>();
      for (const part of chunks([...new Set(logins)], 50)) {
        const query = new URLSearchParams(part.map((login) => ["slug", login] as [string, string])).toString();
        const data = (await call(query)) as { data?: { slug?: string; stream_title?: string; category?: { name?: string } | null; stream?: { is_live?: boolean; start_time?: string; viewer_count?: number; thumbnail?: string } | null }[] };
        for (const c of data.data ?? []) {
          if (!c.slug || !c.stream?.is_live) continue;
          const login = c.slug.toLowerCase();
          const started = c.stream.start_time && !c.stream.start_time.startsWith("0001") ? new Date(c.stream.start_time) : undefined;
          out.set(login, {
            id: started ? String(started.getTime()) : "live", title: c.stream_title || "", game: c.category?.name || undefined,
            url: streamUrl("kick", login), thumbnail: c.stream.thumbnail || undefined, startedAt: started, viewers: c.stream.viewer_count
          });
        }
      }
      return out;
    }
  };
}

/**
 * YouTube: each channel's public feed (no quota) names its newest videos; one videos.list call (1 quota unit for up to 50
 * ids) says which is live. Asked at most every 5 minutes; in between the last answer is reused.
 */
export function youtubeProvider(apiKey: string, fetchImpl: Fetch = fetch, everyMs = 5 * 60_000): StreamProvider {
  let cache: { at: number; key: string; result: Map<string, LiveInfo> } | null = null;
  return {
    platform: "youtube",
    async live(channelIds) {
      const ids = [...new Set(channelIds)].sort();
      const key = ids.join(",");
      if (cache && cache.key === key && Date.now() - cache.at < everyMs) return cache.result;
      const videoOwner = new Map<string, string>();
      for (const channelId of ids) {
        const response = await fetchImpl(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`).catch(() => null);
        if (!response?.ok) continue;
        const xml = await response.text();
        for (const match of [...xml.matchAll(/<yt:videoId>([A-Za-z0-9_-]{6,20})<\/yt:videoId>/g)].slice(0, 5)) videoOwner.set(match[1]!, channelId);
      }
      const out = new Map<string, LiveInfo>();
      for (const part of chunks([...videoOwner.keys()], 50)) {
        const response = await fetchImpl(`https://www.googleapis.com/youtube/v3/videos?part=snippet,liveStreamingDetails&id=${part.join(",")}&key=${encodeURIComponent(apiKey)}`);
        if (!response.ok) throw new Error(`YouTube videos failed (${response.status})`);
        const data = (await response.json()) as { items?: { id: string; snippet?: { title?: string; channelTitle?: string; liveBroadcastContent?: string; thumbnails?: Record<string, { url?: string }> }; liveStreamingDetails?: { actualStartTime?: string; actualEndTime?: string; concurrentViewers?: string } }[] };
        for (const v of data.items ?? []) {
          const details = v.liveStreamingDetails;
          if (v.snippet?.liveBroadcastContent !== "live" || !details?.actualStartTime || details.actualEndTime) continue;
          const channelId = videoOwner.get(v.id);
          if (!channelId || out.has(channelId)) continue;
          out.set(channelId, {
            id: v.id, title: v.snippet.title || "", url: `https://www.youtube.com/watch?v=${v.id}`,
            thumbnail: v.snippet.thumbnails?.["high"]?.url ?? v.snippet.thumbnails?.["medium"]?.url, startedAt: new Date(details.actualStartTime),
            viewers: details.concurrentViewers ? Number(details.concurrentViewers) : undefined, displayName: v.snippet.channelTitle
          });
        }
      }
      cache = { at: Date.now(), key, result: out };
      return out;
    }
  };
}

/** A YouTube @handle to its channel id and title (channels.list forHandle, 1 quota unit). Null when there is no such channel. */
export async function resolveYouTubeHandle(apiKey: string, handle: string, fetchImpl: Fetch = fetch): Promise<{ id: string; title: string } | null> {
  const response = await fetchImpl(`https://www.googleapis.com/youtube/v3/channels?part=snippet&forHandle=${encodeURIComponent("@" + handle)}&key=${encodeURIComponent(apiKey)}`);
  if (!response.ok) throw new Error(`YouTube channels failed (${response.status})`);
  const data = (await response.json()) as { items?: { id: string; snippet?: { title?: string } }[] };
  const item = data.items?.[0];
  return item ? { id: item.id, title: item.snippet?.title || handle } : null;
}

export interface StreamProviders {
  providers: StreamProvider[];
  youtubeKey?: string | undefined;
}

/** The providers whose keys are set. */
export function providersFromEnv(env: { TWITCH_CLIENT_ID?: string | undefined; TWITCH_CLIENT_SECRET?: string | undefined; KICK_CLIENT_ID?: string | undefined; KICK_CLIENT_SECRET?: string | undefined; YOUTUBE_API_KEY?: string | undefined }): StreamProviders {
  const providers: StreamProvider[] = [];
  if (env.TWITCH_CLIENT_ID && env.TWITCH_CLIENT_SECRET) providers.push(twitchProvider(env.TWITCH_CLIENT_ID, env.TWITCH_CLIENT_SECRET));
  if (env.KICK_CLIENT_ID && env.KICK_CLIENT_SECRET) providers.push(kickProvider(env.KICK_CLIENT_ID, env.KICK_CLIENT_SECRET));
  if (env.YOUTUBE_API_KEY) providers.push(youtubeProvider(env.YOUTUBE_API_KEY));
  return env.YOUTUBE_API_KEY ? { providers, youtubeKey: env.YOUTUBE_API_KEY } : { providers };
}

// ----- Adding and removing -----

export type AddResult =
  | { ok: true; platform: StreamPlatform; login: string; displayName: string }
  | { ok: false; reason: "invalid" | "platform-off" | "not-found" | "taken" | "member-limit" | "server-limit"; takenBy?: string };

/** Saves a member's stream on a server. `enabled` lists the platforms the bot can check. */
export async function addStream(db: PrismaClient, args: {
  discordId: string; userId: string; addedBy: string; input: string; platform?: StreamPlatform;
  enabled: StreamPlatform[]; resolveHandle?: (handle: string) => Promise<{ id: string; title: string } | null>;
}): Promise<AddResult> {
  const parsed = parseStreamInput(args.input, args.platform);
  if (!parsed) return { ok: false, reason: "invalid" };
  if (!args.enabled.includes(parsed.platform)) return { ok: false, reason: "platform-off" };
  let login: string;
  let displayName: string;
  if ("handle" in parsed) {
    const found = args.resolveHandle ? await args.resolveHandle(parsed.handle) : null;
    if (!found) return { ok: false, reason: "not-found" };
    login = found.id;
    displayName = found.title;
  } else {
    login = parsed.login;
    displayName = parsed.login;
  }
  const existing = await db.streamAccount.findUnique({ where: { discordId_platform_login: { discordId: args.discordId, platform: parsed.platform, login } } });
  if (existing) {
    if (existing.userId !== args.userId) return { ok: false, reason: "taken", takenBy: existing.userId };
    return { ok: true, platform: parsed.platform, login, displayName: existing.displayName };
  }
  const limit = args.userId === COMMUNITY_STREAMER ? MAX_COMMUNITY_STREAMS : MAX_STREAMS_PER_MEMBER;
  if (await db.streamAccount.count({ where: { discordId: args.discordId, userId: args.userId } }) >= limit) return { ok: false, reason: "member-limit" };
  if (await db.streamAccount.count({ where: { discordId: args.discordId } }) >= MAX_STREAMS_PER_SERVER) return { ok: false, reason: "server-limit" };
  await db.streamAccount.create({ data: { discordId: args.discordId, userId: args.userId, platform: parsed.platform, login, displayName, addedBy: args.addedBy } });
  return { ok: true, platform: parsed.platform, login, displayName };
}

/** Everything a member added on a server goes (they left it). */
export async function removeMemberStreams(db: PrismaClient, discordId: string, userId: string): Promise<number> {
  return (await db.streamAccount.deleteMany({ where: { discordId, userId } })).count;
}

// ----- Announcements -----

const isWow = (game?: string) => !!game && /world of warcraft|\bwow\b/i.test(game);

export interface AnnouncePayload { content: string; embeds: Record<string, unknown>[]; allowedMentions: { roles: string[]; users: string[] } }

export function liveMessage(account: { userId: string; platform: string; displayName: string }, info: LiveInfo, lang: "en" | "fr", pingRoleId: string | null): AnnouncePayload {
  const platform = account.platform as StreamPlatform;
  const name = info.displayName || account.displayName;
  const fr = lang === "fr";
  const community = isCommunity(account);
  const who = community ? `**${name}**` : `<@${account.userId}>`;
  const head = (fr ? `🔴 ${who} est en direct sur ${PLATFORM_NAMES[platform]} !` : `🔴 ${who} is live on ${PLATFORM_NAMES[platform]}!`)
    + (community ? (fr ? " · Streamer de la communauté" : " · Community streamer") : "");
  // Community streamers go live often and are not members: their posts never ping the role.
  const ping = community ? null : pingRoleId;
  const fields: Record<string, unknown>[] = [];
  if (info.game) fields.push({ name: fr ? "Jeu" : "Game", value: info.game.slice(0, 1024), inline: true });
  return {
    content: `${ping ? `<@&${ping}> ` : ""}${head}`,
    embeds: [{
      author: { name: `${name} · ${PLATFORM_NAMES[platform]}`, url: info.url },
      title: (info.title || (fr ? "En direct" : "Live now")).slice(0, 256),
      url: info.url,
      color: PLATFORM_COLORS[platform],
      fields,
      ...(info.thumbnail ? { image: { url: `${info.thumbnail}${info.thumbnail.includes("?") ? "&" : "?"}t=${Date.now()}` } } : {}),
      description: fr ? `[Regarder le direct](${info.url})` : `[Watch the stream](${info.url})`,
      timestamp: (info.startedAt ?? new Date()).toISOString()
    }],
    allowedMentions: { roles: ping ? [ping] : [], users: [] }
  };
}

export interface StreamIo {
  /** false: not on the server any more; null: could not tell. */
  isMember(discordId: string, userId: string): Promise<boolean | null>;
  /** `again`: this broadcast was seen on an earlier check, so a post whose answer was lost may be in the channel already (its id is returned). */
  post(channelId: string, payload: AnnouncePayload, again: boolean): Promise<{ id: string } | "gone" | "failed">;
  /** Deletes the go-live post once the stream has ended, so the channel only shows who is live now. Throws when Discord can't be reached now. */
  remove(channelId: string, messageId: string): Promise<void>;
  warn?(platform: StreamPlatform, error: unknown): void;
}

// Refused go-live posts per saved stream, for the broadcast it runs now. In memory: a restart only allows a few more tries.
const refusedPosts = new Map<string, number>();

/**
 * One check of every saved stream: posts once per broadcast in the server's streams channel, deletes that post
 * after the stream has been offline for 15 minutes, and drops streams of members who left. Returns posts made.
 * `liveSince` stays empty while a broadcast still waits for its post (refused, or not playing WoW yet where only WoW counts).
 */
export async function checkStreams(db: PrismaClient, providers: StreamProvider[], io: StreamIo, now = new Date()): Promise<number> {
  if (!providers.length) return 0;
  const accounts = await db.streamAccount.findMany();
  if (!accounts.length) return 0;
  const configs = new Map((await db.streamAnnounceConfig.findMany()).map((c) => [c.discordId, c]));
  let posted = 0;
  for (const provider of providers) {
    const mine = accounts.filter((a) => a.platform === provider.platform);
    if (!mine.length) continue;
    let live: Map<string, LiveInfo>;
    try { live = await provider.live(mine.map((a) => a.login)); }
    catch (error) { io.warn?.(provider.platform, error); continue; }
    for (const account of mine) {
      const info = live.get(account.login);
      const config = configs.get(account.discordId);
      const lang = config?.lang === "fr" ? "fr" : "en";
      const offlineFor = account.lastLiveAt ? now.getTime() - account.lastLiveAt.getTime() : Infinity;
      // Removes the post of a stream that ended. False: Discord can't be reached now, try on the next check.
      const removePost = async (): Promise<boolean> => {
        if (!account.messageId || !config?.channelId) return true;
        return io.remove(config.channelId, account.messageId).then(() => true, () => offlineFor >= REMOVE_TRY_MS);
      };
      if (info) {
        // Back within 15 minutes (a dropped connection, a new YouTube video): the same stream, no second post.
        const same = !!account.liveId && (account.liveId === info.id || offlineFor < SAME_STREAM_MS);
        if (same && account.liveSince) {
          await db.streamAccount.update({ where: { id: account.id }, data: { liveId: info.id, lastLiveAt: now } });
          continue;
        }
        if (!same) {
          refusedPosts.delete(account.id);
          // The end of the stream before this one was missed (the bot was away), or its post could not be deleted then.
          if (!await removePost()) continue;
        }
        let messageId: string | null = null;
        let waiting = false;
        // Community streamers are announced only while they play WoW (YouTube does not say the game, so it passes).
        const wowNeeded = config?.wowOnly || isCommunity(account);
        if (config?.channelId && wowNeeded && provider.platform !== "youtube" && !isWow(info.game)) waiting = true; // it may switch to WoW later
        else if (config?.channelId) {
          const member = isCommunity(account) ? true : await io.isMember(account.discordId, account.userId);
          if (member === false) { await db.streamAccount.delete({ where: { id: account.id } }).catch(() => undefined); continue; }
          const result = await io.post(config.channelId, liveMessage(account, info, lang, config.pingRoleId), same);
          if (result === "gone") {
            await db.streamAnnounceConfig.update({ where: { discordId: config.discordId }, data: { channelId: null, panelMessageId: null } });
            config.channelId = null;
          } else if (result === "failed") {
            const tries = (refusedPosts.get(account.id) ?? 0) + 1;
            refusedPosts.set(account.id, tries);
            waiting = tries < MAX_POST_TRIES;
          } else { messageId = result.id; posted++; }
        }
        const named = isCommunity(account) && info.displayName && info.displayName !== account.displayName ? { displayName: info.displayName.slice(0, 100) } : {};
        await db.streamAccount.update({ where: { id: account.id }, data: { liveId: info.id, liveSince: waiting ? null : info.startedAt ?? now, lastLiveAt: now, messageId, ...named } });
      } else if ((account.liveId || account.messageId) && offlineFor >= SAME_STREAM_MS) {
        const removed = await removePost();
        if (account.liveId || removed) await db.streamAccount.update({ where: { id: account.id }, data: { liveId: null, ...(removed ? { messageId: null } : {}) } });
      }
    }
  }
  return posted;
}
