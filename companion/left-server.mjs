// "Guilded is no longer in this Discord server" (1 January 2027). The bot answers 410 with a code and the server's name once
// Discord has confirmed it is not in the member's server any more (src/services/bot-left-server.ts). The engine then pauses this
// connection: nothing is deleted or unlinked, and one small request now and then (and at each game save, and Sync now) asks
// whether the bot is back. Other servers' connections are not touched.

/** Sent with the requests that understand the answer; a companion that does not say so keeps getting an ordinary 503. */
export const LEFT_SERVER_HEADERS = Object.freeze({ "x-companion-left-server": "1" });
export const LEFT_SERVER_CODE = "bot-not-in-server";
/** The rare check while the bot is away. */
export const LEFT_CHECK_MS = 30 * 60_000;
/** After an answer that says neither (the bot restarting, this PC offline): longer than the bot needs to be sure again (5 minutes). */
export const LEFT_UNSURE_MS = 6 * 60_000;
/** A game save right after a check waits for the next one. */
export const LEFT_SAVE_GAP_MS = 60_000;

export class LeftServerError extends Error {
  constructor(server) {
    super(`Guilded is no longer in the Discord server ${server}.`);
    this.name = "LeftServerError";
    this.server = server;
    this.retryable = false;
  }
}

/** Throws LeftServerError when this answer says the bot left the server; any other answer passes. */
export function throwIfLeft(response, body) {
  if (response?.status !== 410 || body?.code !== LEFT_SERVER_CODE) return;
  const name = typeof body.server === "string" ? [...body.server].filter((char) => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127).join("").trim().slice(0, 100) : "";
  throw new LeftServerError(name || "?");
}
