import { createHash, timingSafeEqual } from "node:crypto";

// Ko-fi payment webhook (docs/plans/SUPPORTER_REMOVES_ADS.md): Ko-fi posts a form with one field, `data`, holding JSON.
//
// - Owner decision, 7 December 2026: Ko-fi is for tips only. A tip or a monthly payment no longer removes ads or gives any
//   other perk; in the phone app ads are removed with a Google Play purchase (mobile/src/ads/removeAds.ts). Supporter marks
//   made before (Ko-fi, gift codes, the owner's command) are kept until their end date.
// - The payment counts only with Ko-fi's verification token, KOFI_VERIFICATION_TOKEN (server .env.local, never in the repo).
// - The owner gets a private thank-you notice for every payment, with the Discord account the payer named when it is found.
// - Ko-fi allows one webhook address: KOFI_FORWARD_URL passes each verified payment on (the owner dashboard).
// - The email address is never read, and nothing from the payload is logged. Nothing is written to the database.

export const KOFI_PATH = "/api/v1/kofi-webhook";
export const KOFI_MAX_BODY = 20_000;

export interface KofiPayment {
  verification_token?: unknown; kofi_transaction_id?: unknown; message_id?: unknown; timestamp?: unknown; type?: unknown;
  amount?: unknown; currency?: unknown; message?: unknown; from_name?: unknown; is_subscription_payment?: unknown;
  discord_userid?: unknown; discord_username?: unknown;
}

export interface KofiDeps {
  /** Undefined: the webhook is not set up. */
  token: string | undefined;
  /** The Discord account with exactly this username, in a server the bot is in. */
  findUser: (username: string) => Promise<string | null>;
  tellOwner: (text: string) => Promise<void>;
  /** Passes the verified form on, as received. Throws when it did not arrive. */
  forward?: ((body: string) => Promise<void>) | undefined;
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

/** The Discord account the payer named, for the owner's thank-you notice only. */
async function payer(deps: KofiDeps, payment: KofiPayment): Promise<string | null> {
  const hint = discordHint(payment);
  return !hint ? null : "id" in hint ? hint.id : await deps.findUser(hint.username);
}

function notice(payment: KofiPayment, reference: string, userId: string | null): string {
  // The payer's own words go in a quote, without line breaks that could pose as the bot's.
  const quoted = (value: unknown, max: number) => text(value, max).replace(/\s+/g, " ").replace(/`/g, "'").trim() || "-";
  const head = `Ko-fi ${quoted(payment.type, 30)}: ${quoted(payment.amount, 20)} ${quoted(payment.currency, 3)} (transaction ${reference})\nName: \`${quoted(payment.from_name, 80)}\`\nMessage: \`${quoted(payment.message, 300)}\``;
  const who = userId ? `Discord: <@${userId}> (${userId}).` : "Discord: not named.";
  return `${head}\n${who} A tip only: Ko-fi no longer removes ads (owner, 7 December 2026), so nobody was marked.`;
}

export async function handleKofi(body: string, deps: KofiDeps): Promise<KofiAnswer> {
  if (!deps.token) return { status: 503, body: { error: "The Ko-fi webhook is not set up." } };
  const payment = parseKofi(body);
  if (!payment) return { status: 400, body: { error: "That is not a Ko-fi payment." } };
  if (!timingSafeEqual(digest(text(payment.verification_token, 200)), digest(deps.token))) return { status: 401, body: { error: "Wrong verification token." }, badToken: true };
  const reference = text(payment.kofi_transaction_id || payment.message_id, 80).replace(/[^A-Za-z0-9._-]/g, "");
  if (!reference) return { status: 400, body: { error: "The payment has no transaction id." } };
  const seen = deps.told ?? told;
  if (!seen.has(reference)) {
    const userId = await payer(deps, payment).catch(() => null);
    await deps.tellOwner(notice(payment, reference, userId)).then(() => {
      if (seen.size > 1_000) seen.clear();
      seen.add(reference);
    }, () => console.warn("Ko-fi payment notice could not be sent"));
  }
  if (deps.forward) {
    // A failed hand-over answers 502 so Ko-fi sends the payment again.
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
