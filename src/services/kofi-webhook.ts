import { createHash, timingSafeEqual } from "node:crypto";
import { stackUntil } from "./supporter-codes.js";
import { isActiveSupporter, recordSupporterPayment, type SupporterStore } from "./supporters.js";

// Ko-fi payment webhook (docs/plans/SUPPORTER_REMOVES_ADS.md): Ko-fi posts a form with one field, `data`, holding JSON.
//
// - The payment counts only with Ko-fi's verification token, KOFI_VERIFICATION_TOKEN (server .env.local, never in the repo).
// - The supporter is found from what they gave Ko-fi: a linked Discord account, or the Discord username or id in the message.
// - A tip of 3 or more (CAD, USD, EUR or GBP) gives 12 months from the payment; a monthly payment gives its month plus a
//   few days' grace. The end date comes from the payment's own time, so a Ko-fi retry changes nothing.
// - The owner gets a private notice for every payment, matched or not, and can correct it with /guilded-console supporter.
// - Ko-fi allows one webhook address: KOFI_FORWARD_URL passes each verified payment on (the owner dashboard).
// - The email address is never read, and nothing from the payload is logged.

export const KOFI_PATH = "/api/v1/kofi-webhook";
export const KOFI_MAX_BODY = 20_000;
export const MIN_TIP = 3;
export const TIP_DAYS = 365;
export const SUBSCRIPTION_DAYS = 35;
const COUNTED_CURRENCIES = new Set(["CAD", "USD", "EUR", "GBP"]);

export interface KofiPayment {
  verification_token?: unknown; kofi_transaction_id?: unknown; message_id?: unknown; timestamp?: unknown; type?: unknown;
  amount?: unknown; currency?: unknown; message?: unknown; from_name?: unknown; is_subscription_payment?: unknown;
  discord_userid?: unknown; discord_username?: unknown;
}

export interface KofiDeps {
  /** Undefined: the webhook is not set up. */
  token: string | undefined;
  supporters: SupporterStore;
  /** The Discord account with exactly this username, in a server the bot is in. */
  findUser: (username: string) => Promise<string | null>;
  tellOwner: (text: string) => Promise<void>;
  /** Passes the verified form on, as received. Throws when it did not arrive. */
  forward?: ((body: string) => Promise<void>) | undefined;
  now?: () => Date;
  /** Transactions already told to the owner (a Ko-fi retry says nothing twice). */
  told?: Set<string>;
}

export interface KofiAnswer { status: number; body: Record<string, unknown>; badToken?: true }

const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");
const digest = (value: string) => createHash("sha256").update(value).digest();
const told = new Set<string>();

export function parseKofi(body: string): KofiPayment | null {
  try {
    const raw = new URLSearchParams(body).get("data");
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as KofiPayment : null;
  } catch {
    return null;
  }
}

/** What the payment says about the payer's Discord account: an id, a username, or nothing. */
export function discordHint(payment: KofiPayment): { id: string } | { username: string } | null {
  const linked = text(payment.discord_userid, 30);
  if (/^\d{17,20}$/.test(linked)) return { id: linked };
  const message = text(payment.message, 500).trim();
  const id = /(?<!\d)\d{17,20}(?!\d)/.exec(message)?.[0];
  if (id) return { id };
  const named = text(payment.discord_username, 60).trim()
    // "Discord: name", "discord username is name", "pseudo Discord = name".
    || /discord(?:\s*(?:user\s*name|username|user|name|pseudo|id|tag))?\s*(?::|=|\bis\b|\best\b)\s*@?([a-z0-9._]{2,32})/i.exec(message)?.[1]
    || /(?:^|\s)@([a-z0-9._]{2,32})/i.exec(message)?.[1]
    // The whole message is the name.
    || /^([a-z0-9._]{2,32})$/i.exec(message)?.[1];
  // Discord usernames are lowercase and cannot end a sentence with a dot.
  const username = named?.toLowerCase().replace(/^@/, "").replace(/(?:#\d{1,4})?\.*$/, "");
  return username && /^[a-z0-9._]{2,32}$/.test(username) ? { username } : null;
}

/** The end date this payment buys, from the payment's own time; null when it is not a tip that removes ads. */
export function paidUntil(payment: KofiPayment, now: Date): Date | null {
  const type = text(payment.type, 40);
  const monthly = payment.is_subscription_payment === true || payment.is_subscription_payment === "true" || type === "Subscription";
  if (!monthly && type !== "Donation") return null;
  const amount = Number(text(payment.amount, 20));
  if (!(amount >= MIN_TIP) || !COUNTED_CURRENCIES.has(text(payment.currency, 3).toUpperCase())) return null;
  const at = Date.parse(text(payment.timestamp, 40));
  const paid = Number.isFinite(at) ? Math.min(at, now.getTime()) : now.getTime();
  return stackUntil(null, monthly ? SUBSCRIPTION_DAYS : TIP_DAYS, new Date(paid));
}

type Outcome = { userId: string; until: Date | null; changed: boolean } | { userId: null; why: "no-discord" | "not-a-tip" };

async function record(deps: KofiDeps, payment: KofiPayment, reference: string, now: Date): Promise<Outcome> {
  const until = paidUntil(payment, now);
  if (!until) return { userId: null, why: "not-a-tip" };
  const hint = discordHint(payment);
  const userId = !hint ? null : "id" in hint ? hint.id : await deps.findUser(hint.username);
  if (!userId) return { userId: null, why: "no-discord" };
  const current = await deps.supporters.get(userId);
  // Never shorten what they already have (a lifetime mark, a longer code, the same payment sent again).
  if (current && isActiveSupporter(current, now) && (!current.until || current.until >= until)) return { userId, until: current.until, changed: false };
  await recordSupporterPayment(deps.supporters, { discordUserId: userId, provider: "kofi", reference, until });
  return { userId, until, changed: true };
}

function notice(payment: KofiPayment, reference: string, outcome: Outcome): string {
  // The payer's own words go in a quote, without line breaks that could pose as the bot's.
  const quoted = (value: unknown, max: number) => text(value, max).replace(/\s+/g, " ").replace(/`/g, "'").trim() || "-";
  const head = `Ko-fi ${quoted(payment.type, 30)}: ${quoted(payment.amount, 20)} ${quoted(payment.currency, 3)} (transaction ${reference})\nName: \`${quoted(payment.from_name, 80)}\`\nMessage: \`${quoted(payment.message, 300)}\``;
  if (outcome.userId !== null) {
    const span = outcome.until ? `until <t:${Math.floor(outcome.until.getTime() / 1000)}:D>` : "for life";
    return `${head}\n${outcome.changed ? "Marked" : "Already marked"} <@${outcome.userId}> (${outcome.userId}) as a supporter ${span}.`;
  }
  return outcome.why === "not-a-tip"
    ? `${head}\nNot a tip of ${MIN_TIP} or more in CAD, USD, EUR or GBP: nobody was marked.`
    : `${head}\nNo Discord account found: nobody was marked. Add them with /guilded-console supporter action:add days:${TIP_DAYS}.`;
}

export async function handleKofi(body: string, deps: KofiDeps): Promise<KofiAnswer> {
  if (!deps.token) return { status: 503, body: { error: "The Ko-fi webhook is not set up." } };
  const payment = parseKofi(body);
  if (!payment) return { status: 400, body: { error: "That is not a Ko-fi payment." } };
  if (!timingSafeEqual(digest(text(payment.verification_token, 200)), digest(deps.token))) return { status: 401, body: { error: "Wrong verification token." }, badToken: true };
  const reference = text(payment.kofi_transaction_id || payment.message_id, 80).replace(/[^A-Za-z0-9._-]/g, "");
  if (!reference) return { status: 400, body: { error: "The payment has no transaction id." } };
  const now = deps.now?.() ?? new Date();
  const outcome = await record(deps, payment, reference, now);
  const seen = deps.told ?? told;
  if (!seen.has(reference)) {
    await deps.tellOwner(notice(payment, reference, outcome)).then(() => {
      if (seen.size > 1_000) seen.clear();
      seen.add(reference);
    }, () => console.warn("Ko-fi payment notice could not be sent"));
  }
  if (deps.forward) {
    // A failed hand-over answers 502 so Ko-fi sends the payment again; recording it twice changes nothing.
    try { await deps.forward(body); }
    catch { console.warn("Ko-fi payment could not be forwarded"); return { status: 502, body: { error: "Could not pass the payment on. Send it again." } }; }
  }
  return { status: 200, body: { ok: true } };
}

/** Posts the form to the other receiver (KOFI_FORWARD_URL). */
export const forwardTo = (url: string, send: typeof fetch = fetch) => async (body: string): Promise<void> => {
  const response = await send(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body, redirect: "error", signal: AbortSignal.timeout(8_000) });
  await response.body?.cancel();
  if (!response.ok) throw new Error(`Forwarding answered ${response.status}`);
};
