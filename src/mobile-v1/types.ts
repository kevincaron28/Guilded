import type { IncomingMessage, ServerResponse } from "node:http";
import type { Client } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";

// Phone app 1.0 (December 2026): the signed-in member's routes, one file per feature (group-finder.ts, raid-record.ts, ...).
// companion-api.ts resolves the credential to a Discord user once, then hands the request to the matching route here.
// Every path must also be listed in worker/index.mjs (the website Worker forwards only the paths it lists).

export interface MobileRouteContext {
  prisma: PrismaClient;
  /** The Discord client, null in tests or before login. Side effects (posts, DMs) never fail the answer. */
  client: Client | null;
  /** The signed-in member (credential -> Discord user). Re-check every id in a query or body against this user. */
  discordUserId: string;
  request: IncomingMessage;
  url: URL;
  /** Whether Guilded serves this Discord server (hosted pilot); pass to services as `allows`. */
  allows: (guildDiscordId: string) => boolean;
  /** JSON body of a POST (null when missing or not JSON). Bounded by companion-api-guard. */
  body: () => Promise<Record<string, unknown> | null>;
  /** A per-member rate limit for writes: false means answer 429. */
  allowWrite: (key: string) => boolean;
  /** Tell companions and phones that the guild's data changed (standings feed). */
  markGuildChanged: (guildId: string) => void;
  /** 200 with no-store caching (the member's own data). */
  ok: (body: unknown) => void;
  /** An error answer: { error: message, ...extra }. */
  fail: (status: number, message: string, extra?: Record<string, unknown>) => void;
}

export interface MobileRoute {
  method: "GET" | "POST";
  /** Full path, e.g. /api/v1/me/groups. */
  path: string;
  handle: (context: MobileRouteContext) => Promise<void>;
}

export type { ServerResponse };
