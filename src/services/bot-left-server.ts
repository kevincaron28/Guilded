// "Guilded is no longer in this server" (1 January 2027). A server that removed the bot (or was deleted) used to answer its
// members' companions like an outage: a 503 every half minute, without end and without a reason. This file decides when that
// answer may become a definite one. A wrong "no longer in this server" would pause good uploads, so every doubt stays an outage:
//   - only Discord's own code 10004 (Unknown Guild) counts; a rate limit, a 5xx, a timeout or a missing member never does;
//   - the bot must be connected, and the server must not be in its list (an outage keeps a server in it, marked unavailable);
//   - Discord must have said it twice, at least CONFIRM_MS apart;
//   - many servers "gone" at the same time mean something is wrong with the bot itself: none of them is told so.
import type { Client } from "discord.js";
import type { Lang } from "../i18n.js";

export const UNKNOWN_SERVER_CODE = 10004;
/** Discord must still not know the server this long after it first said so. */
export const CONFIRM_MS = 5 * 60_000;
/** More servers than this first reported gone within GONE_TOGETHER_MS (and more than half of those the bot is in): the bot is the problem. */
export const GONE_TOGETHER_MAX = 5;
export const GONE_TOGETHER_MS = 60 * 60_000;

type Seen = { firstAt: number; said: boolean };
type ServerList = Pick<Client, "guilds"> & { isReady?: () => boolean };

export const isUnknownServer = (error: unknown): boolean =>
  typeof error === "object" && error !== null && "code" in error && error.code === UNKNOWN_SERVER_CODE
  && (!("status" in error) || error.status === undefined || error.status === 404);

/** One per bot process: a restart starts over, so the definite answer comes back CONFIRM_MS after the first request. */
export function createLeftServers(options: { now?: () => number; log?: (line: string) => void; alarm?: (error: Error) => void } = {}) {
  const now = options.now ?? (() => Date.now());
  const log = options.log ?? ((line: string) => console.log(line));
  const alarm = options.alarm ?? ((error: Error) => console.error(error.message));
  const gone = new Map<string, Seen>();
  let alarmed = false;
  return {
    /** Discord answered 10004 for this server. True: the bot really is not in it. False: not sure yet, treat it as an outage. */
    unknown(client: ServerList, discordId: string): boolean {
      if (!client.isReady?.() || !client.guilds.cache || client.guilds.cache.has(discordId)) return false;
      const at = now();
      const seen = gone.get(discordId);
      if (!seen) {
        gone.set(discordId, { firstAt: at, said: false });
        log(`Companion API: Discord does not know server ${discordId}; its companions are told after a second check.`);
        return false;
      }
      if (at - seen.firstAt < CONFIRM_MS) return false;
      const together = [...gone.values()].filter((other) => Math.abs(other.firstAt - seen.firstAt) < GONE_TOGETHER_MS).length;
      if (together > GONE_TOGETHER_MAX && together > client.guilds.cache.size / 2) {
        if (!alarmed) { alarmed = true; alarm(new Error("Companion API: Discord does not know many servers at once. Check the bot's token; companions keep retrying.")); }
        return false;
      }
      if (!seen.said) { seen.said = true; log(`Companion API: the bot is no longer in server ${discordId}; its companions are told so and stop retrying.`); }
      return true;
    },
    /** The bot read this server: it is (back) in it. */
    found(discordId: string): void {
      if (gone.delete(discordId)) { alarmed = false; log(`Companion API: server ${discordId} is known to Discord again.`); }
    },
    size: () => gone.size
  };
}
export type LeftServers = ReturnType<typeof createLeftServers>;

/** The machine-readable part of the answer (companion/left-server.mjs reads it). */
export const LEFT_SERVER_CODE = "bot-not-in-server";

/** The sentence an app shows as it is. Never words an older companion reads as an outage or a lost sign-in (companion/problems.mjs). */
export function leftServerText(name: string, lang: Lang): string {
  const server = name.replace(/\s+/g, " ").trim().slice(0, 100);
  return lang === "fr"
    ? `Guilded n'est plus dans le serveur Discord${server ? ` ${server}` : ""}. Une personne qui gère ce serveur peut réinviter le bot ; la synchronisation reprend ensuite.`
    : `Guilded is no longer in the Discord server${server ? ` ${server}` : ""}. Someone who manages that server can invite the bot again; syncing then starts again.`;
}

/**
 * Companions from before this answer repeat a 503 after its Retry-After, and read five minutes at most: 4 to 5 minutes instead
 * of 15 to 45 seconds. They keep showing what they show today, and sync again by themselves when the bot is back.
 */
export function leftServerRetrySeconds(random: () => number = Math.random): number {
  return 240 + Math.min(60, Math.floor(Math.max(0, random()) * 61));
}
