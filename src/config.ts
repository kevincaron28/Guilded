import { config as loadDotenv } from "dotenv";
import { z } from "zod";
import { dungeonResetCutoff } from "./services/dungeon-reset.js";

loadDotenv({ path: ".env.local" });
loadDotenv();
dungeonResetCutoff(); // Fail startup rather than silently disable a configured reset.

// An empty line in .env ("AI_API_KEY=") means not set.
function blankAsUndefined<T extends z.ZodTypeAny>(schema: T) {
  return z.preprocess((value) => (typeof value === "string" && value.trim() === "" ? undefined : value), schema);
}

const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DISCORD_TOKEN: z.string().min(1),
  DISCORD_CLIENT_ID: z.string().min(1),
  DISCORD_GUILD_ID: z.string().min(1),
  // The owner's own server: every owner command (/guilded-console, -season, -previews, -probes, -raidkills, -boards) is
  // registered here and nowhere else. Defaults to K Caron Projects; DISCORD_GUILD_ID (the guild's community) has none.
  OWNER_CONSOLE_GUILD_ID: z.string().min(1).default("1560962282178093169"),
  HOSTED_PILOT: z.enum(["true", "false", "1", "0"]).default("false").transform(value => value === "true" || value === "1"),
  HOSTED_GUILD_IDS: z.string().default(""),
  // Discord application ids whose relayed guild chat proves a character (game-bridge-link.ts). Comma separated; default: WoW's own app.
  GAME_BRIDGE_APP_IDS: z.string().default("1384671873593512078"),
  HOSTED_GUILD_LIMIT: z.coerce.number().int().min(1).max(100).default(5),
  // Servers waiting for approval get Guilded Lite until this many are waiting (0: no access until approved).
  HOSTED_LITE_LIMIT: z.coerce.number().int().min(0).max(100).default(50),
  // A Lite server is approved by itself after this many days once it ran /setup start, has
  // HOSTED_AUTO_APPROVE_MEMBERS members and was used in the last 7 days (0: approvals stay manual).
  HOSTED_AUTO_APPROVE_DAYS: z.coerce.number().int().min(0).max(60).default(0),
  // Owner, 12 December 2026: true approves every new or waiting server at once (no wait, no member
  // or /setup condition); HOSTED_GUILD_LIMIT and the owner's Block still apply.
  HOSTED_AUTO_APPROVE_INSTANT: z.enum(["true", "false", "1", "0"]).default("false").transform(value => value === "true" || value === "1"),
  HOSTED_AUTO_APPROVE_MEMBERS: z.coerce.number().int().min(1).max(1000).default(5),
  DATABASE_URL: z.string().url(),
  COMPANION_API_PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  // Optional Expo enhanced push security. Never include this in diagnostics.
  EXPO_ACCESS_TOKEN: blankAsUndefined(z.string().min(1).optional()),
  // 127.0.0.1 = this computer only. On a server behind HTTPS (deploy/), use 0.0.0.0 or leave 127.0.0.1 with a reverse proxy.
  COMPANION_API_HOST: z.string().min(1).default("127.0.0.1"),
  // Companion download page linked in Discord. Independent hosts supply their own URL.
  COMPANION_WEB_URL: blankAsUndefined(z.string().url().max(450).refine((value) => {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password;
  }, "Use a public HTTP(S) companion URL.").optional()),
  // 7.0 website sign-in ("Sign in with Discord", identify scope). All three set: on; any missing: the
  // recruitment and leaderboard pages say sign-in is off. The secret comes from the Developer Portal
  // (OAuth2 > Client Secret); WEB_SESSION_SECRET is any random text of 32+ characters.
  DISCORD_OAUTH_CLIENT_SECRET: blankAsUndefined(z.string().min(1).optional()),
  BATTLENET_CLIENT_ID: blankAsUndefined(z.string().min(1).optional()),
  BATTLENET_CLIENT_SECRET: blankAsUndefined(z.string().min(1).optional()),
  // Linked sign-ins (docs/LINKED_SIGN_INS.md). "on" adds "Sign in with Battle.net" (register <site>/auth/battlenet/callback on the
  // Blizzard client first). RESEND_API_KEY + SIGNIN_EMAIL_FROM ("Guilded <signin@mail.guildedwow.com>") add email sign-in links. Unset: off.
  BATTLENET_SIGNIN: blankAsUndefined(z.enum(["on", "off"]).optional()),
  RESEND_API_KEY: blankAsUndefined(z.string().min(8).optional()),
  SIGNIN_EMAIL_FROM: blankAsUndefined(z.string().min(3).max(200).optional()),
  PUBLIC_SITE_URL: blankAsUndefined(z.string().url().refine((value) => new URL(value).protocol === "https:", "Use the public https:// website address.").optional()),
  WEB_SESSION_SECRET: blankAsUndefined(z.string().min(32).optional()),
  // Supporter gift codes are stored as an HMAC with this secret (falls back to WEB_SESSION_SECRET). Changing it voids unused codes.
  SUPPORTER_CODE_SECRET: blankAsUndefined(z.string().min(32).optional()),
  // Ko-fi payment webhook (services/kofi-webhook.ts): Ko-fi's "Verification Token" (Ko-fi > Settings > API). Unset: off.
  KOFI_VERIFICATION_TOKEN: blankAsUndefined(z.string().min(8).optional()),
  // Ko-fi allows one webhook address: verified payments are passed on to this one too (the owner dashboard).
  KOFI_FORWARD_URL: blankAsUndefined(z.string().url().refine((value) => new URL(value).protocol === "https:", "Use an https:// address.").optional()),
  // Trash Pull's launch numbers on the owner's dashboard (services/trash-pull-dashboard.ts). Unset: nothing is sent.
  OWNER_DASHBOARD_KEY: blankAsUndefined(z.string().regex(/^[0-9a-f]{64}$/).optional()),
  // Item previews: 32+ random characters that encrypt stored webhook URLs. Without it the feature cannot be enabled.
  ITEM_PREVIEW_SECRET: blankAsUndefined(z.string().min(32).optional()),
  // Warcraft Logs API v2 client (https://www.warcraftlogs.com/api/clients). Optional: /raid wcl stays off without it.
  WCL_CLIENT_ID: blankAsUndefined(z.string().min(1).optional()),
  WCL_CLIENT_SECRET: blankAsUndefined(z.string().min(1).optional()),
  // Go-live announcements (/setup Streams, 7 December 2026). Each platform is optional and free: a Twitch app
  // (https://dev.twitch.tv/console/apps), a Kick app (https://kick.com/settings/developer) and a YouTube Data API key.
  // A platform without its keys is not checked and members cannot add it.
  TWITCH_CLIENT_ID: blankAsUndefined(z.string().min(1).optional()),
  TWITCH_CLIENT_SECRET: blankAsUndefined(z.string().min(1).optional()),
  KICK_CLIENT_ID: blankAsUndefined(z.string().min(1).optional()),
  KICK_CLIENT_SECRET: blankAsUndefined(z.string().min(1).optional()),
  YOUTUBE_API_KEY: blankAsUndefined(z.string().min(1).optional()),
  // Site used when /raid wcl gets a bare report code instead of a full link.
  // The site bare report codes belong to: WoW Forever has its own.
  WCL_BASE_URL: z.string().url().default("https://forever.warcraftlogs.com"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  // Optional: a private channel in the owner's server (OWNER_CONSOLE_GUILD_ID, K Caron Projects) that gets a live
  // feed of captured command/job errors, /report bug submissions and ops notices. A channel in any other server is
  // refused (services/owner-log-target.ts). Without it, reports still save to the database, just without the live post.
  ERROR_LOG_CHANNEL_ID: blankAsUndefined(z.string().min(1).optional()),
  // 5.0 answer channel. Reading what members write needs Discord's privileged "Message Content
  // Intent": turn it on for the bot in the Developer Portal FIRST, then set this to true (asking
  // for it without the portal switch makes Discord refuse the login).
  MESSAGE_CONTENT_INTENT: z.preprocess((value) => value === "true" || value === "1", z.boolean()).default(false),
  // Daily check for a newer Guilded release; officers get one notice per version. On by default.
  UPDATE_CHECK: z.preprocess((value) => !(value === "false" || value === "0"), z.boolean()).default(true),
  // Optional AI answers when no officer answer matches: any OpenAI-compatible chat endpoint.
  // Free options: a Google AI Studio key (https://generativelanguage.googleapis.com/v1beta/openai),
  // a Groq key (https://api.groq.com/openai/v1), or Ollama on the server (http://127.0.0.1:11434/v1, no key).
  AI_BASE_URL: blankAsUndefined(z.string().url().optional()),
  AI_MODEL: blankAsUndefined(z.string().min(1).optional()),
  AI_API_KEY: blankAsUndefined(z.string().min(1).optional()),
  // Provider attempts per guild per UTC day; the host-wide cap applies as well.
  AI_DAILY_LIMIT: z.coerce.number().int().min(0).max(10_000).default(100),
  AI_GLOBAL_DAILY_LIMIT: z.coerce.number().int().min(0).max(10_000).default(100)
});

export const config = environmentSchema.parse(process.env);
