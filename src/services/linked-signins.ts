import type { PrismaClient } from "../generated/prisma/client.js";
import {
  checkCsrf, clearCookie, hashToken, newToken, parseCookies, safeReturnPath, sameOrigin, serializeCookie, SESSION_COOKIE, SESSION_DAYS, sign, unsign,
  type WebAuthConfig
} from "./web-auth.js";
import { escapeHtml, link, type Lang } from "./web-layout.js";
import type { WebContext, WebKit, WebResponse, WebRoute } from "./web-app.js";
import { confirmBattleNetCharacters, listedStatuses, ownedForeverCharacters, type ListedStatus, type OwnedCharacter, type BattleNetConfirmResult } from "./battlenet-confirm.js";

// One Guilded account, several ways in (docs/LINKED_SIGN_INS.md).
//
// The account is still the website account (WebAccount) anchored on one Discord user: guilds, raids, points and every
// member row are keyed on that Discord id, so Discord stays linked for good. Battle.net and a verified email are extra
// keys to the same account:
//
//   /auth/login               the chooser (Discord, Battle.net, Email); the last method used is remembered on this browser
//   /auth/battlenet           Battle.net sign-in, or "link" when already signed in; /auth/battlenet/callback finishes it
//   /auth/email               asks for an address and mails a one-time link (20 minutes, one use)
//   /auth/email/verify        the link from the mail: a button (mail scanners open links, only a press signs in)
//   /me/accounts              Linked sign-ins: add or remove Battle.net and emails
//
// Rules: adding a method needs a signed-in session (or, for a first-time Battle.net or email sign-in, a Discord sign-in
// right after it in the same browser: the "pending" cookie carries the proven identity for 15 minutes). A method belongs
// to one account. Discord cannot be removed, so the last way in is never removed.

export const PENDING_COOKIE = "__Host-guilded_pending";
export const LAST_METHOD_COOKIE = "__Host-guilded_last";
const BNET_STATE_COOKIE = "__Host-guilded_bnet";
const STATE_MINUTES = 15;
export const EMAIL_LINK_MINUTES = 20;
const EMAIL_PER_ADDRESS = 3; // per 15 minutes
const EMAIL_PER_HOUR = 300; // the whole site, so a script cannot burn the sender's quota
const EMAIL_MAX_PER_ACCOUNT = 3;
const BNET_SCOPE = "openid wow.profile";
// WoW Forever's profile namespace (docs/BATTLENET_SETUP.md). Its guild routes answer since 20 Nov 2026; whether the account
// profile lists Forever characters is only known from a real member token. It is read and logged at every sign-in; when it
// lists characters, the person's own linked ones are confirmed (battlenet-confirm.ts), and when it does not, nothing changes.
export const FOREVER_PROFILE_NAMESPACE = "profile-forever-us";

export type SignInMethod = "discord" | "battlenet" | "email";

export interface LinkedSignInConfig {
  auth: WebAuthConfig;
  battleNet: { clientId: string; clientSecret: string } | null;
  email: { apiKey: string; from: string } | null;
}

export function linkedSignInConfig(auth: WebAuthConfig | null, env: {
  BATTLENET_CLIENT_ID?: string | undefined; BATTLENET_CLIENT_SECRET?: string | undefined; BATTLENET_SIGNIN?: string | undefined;
  RESEND_API_KEY?: string | undefined; SIGNIN_EMAIL_FROM?: string | undefined;
}): LinkedSignInConfig | null {
  if (!auth) return null;
  // Battle.net sign-in waits for its own switch: the redirect URI must be registered on the Blizzard client first.
  const battleNet = env.BATTLENET_SIGNIN === "on" && env.BATTLENET_CLIENT_ID && env.BATTLENET_CLIENT_SECRET
    ? { clientId: env.BATTLENET_CLIENT_ID, clientSecret: env.BATTLENET_CLIENT_SECRET } : null;
  const email = env.RESEND_API_KEY && env.SIGNIN_EMAIL_FROM ? { apiKey: env.RESEND_API_KEY, from: env.SIGNIN_EMAIL_FROM } : null;
  return { auth, battleNet, email };
}

export interface BattleNetCharacterInput { realmId: number; characterId: number; name: string; realm: string; level: number | null }
export interface SignInMethods {
  /** status: whether the listed character is linked in one of the person's servers, and confirmed there (missing: unknown). */
  battleNet: { battleTag: string; characters: { name: string; realm: string; status?: ListedStatus }[] } | null;
  emails: { id: string; email: string }[];
}
export interface EmailToken { email: string; purpose: "signin" | "link"; accountId: string | null }

export interface LinkedSignInStore {
  createSession(accountId: string, tokenHash: string, expiresAt: Date): Promise<void>;
  accountForBattleNet(subject: string): Promise<string | null>;
  linkBattleNet(accountId: string, subject: string, battleTag: string, now: Date): Promise<"linked" | "taken">;
  saveBattleNetCharacters(accountId: string, characters: BattleNetCharacterInput[], now: Date): Promise<void>;
  /** Battle.net auto-confirm (battlenet-confirm.ts): raises the person's own linked characters that Blizzard listed. */
  confirmBattleNetCharacters(accountId: string, characters: BattleNetCharacterInput[], now: Date): Promise<BattleNetConfirmResult>;
  unlinkBattleNet(accountId: string): Promise<void>;
  accountForEmail(email: string, now: Date): Promise<string | null>;
  linkEmail(accountId: string, email: string): Promise<"linked" | "taken" | "limit">;
  unlinkEmail(accountId: string, id: string): Promise<void>;
  methods(accountId: string): Promise<SignInMethods>;
  emailsSentSince(email: string, since: Date): Promise<number>;
  createEmailToken(input: EmailToken & { tokenHash: string; expiresAt: Date; now: Date }): Promise<void>;
  /** Marks the token used and returns it, once; null when unknown, used or expired. */
  takeEmailToken(tokenHash: string, now: Date): Promise<EmailToken | null>;
}

export function normalizeEmail(raw: string | null | undefined): string | null {
  const value = (raw ?? "").trim().toLowerCase();
  if (value.length < 6 || value.length > 254 || /[\s<>"'|,;]/.test(value)) return null;
  const at = value.lastIndexOf("@");
  if (at < 1 || at !== value.indexOf("@")) return null;
  const domain = value.slice(at + 1);
  return /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(domain) && !domain.split(".").some(part => !part || part.startsWith("-") || part.endsWith("-")) ? value : null;
}

// --- Battle.net ------------------------------------------------------------------------------------------------------

export function battleNetAuthorizeUrl(config: LinkedSignInConfig, state: string): string {
  const url = new URL("https://oauth.battle.net/authorize");
  url.search = new URLSearchParams({ response_type: "code", client_id: config.battleNet!.clientId, scope: BNET_SCOPE, redirect_uri: `${config.auth.siteUrl}/auth/battlenet/callback`, state }).toString();
  return url.href;
}

export interface BattleNetIdentityInfo { subject: string; battleTag: string; accessToken: string }

export async function exchangeBattleNetCode(config: LinkedSignInConfig, code: string, fetcher: typeof fetch): Promise<BattleNetIdentityInfo> {
  const bnet = config.battleNet!;
  const tokenResponse = await fetcher("https://oauth.battle.net/token", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(8_000),
    headers: { authorization: `Basic ${Buffer.from(`${bnet.clientId}:${bnet.clientSecret}`).toString("base64")}`, "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: `${config.auth.siteUrl}/auth/battlenet/callback`, scope: BNET_SCOPE }).toString()
  });
  if (!tokenResponse.ok) throw new Error("Battle.net refused the sign-in code.");
  const token = await tokenResponse.json() as { access_token?: unknown };
  if (typeof token.access_token !== "string") throw new Error("Battle.net sent no access token.");
  const userResponse = await fetcher("https://oauth.battle.net/userinfo", { redirect: "error", signal: AbortSignal.timeout(8_000), headers: { authorization: `Bearer ${token.access_token}`, accept: "application/json" } });
  if (!userResponse.ok) throw new Error("Battle.net did not return the account.");
  const user = await userResponse.json() as { sub?: unknown; id?: unknown; battletag?: unknown };
  const subject = typeof user.sub === "string" ? user.sub : typeof user.id === "number" ? String(user.id) : null;
  if (!subject || !/^\d{1,20}$/.test(subject)) throw new Error("Battle.net returned an unexpected account.");
  const battleTag = typeof user.battletag === "string" && user.battletag.length <= 40 ? user.battletag : "Battle.net";
  return { subject, battleTag, accessToken: token.access_token };
}

/** The member's WoW Forever characters, when Blizzard lists them. Null when the profile does not answer (404 until Blizzard opens it). */
export async function readForeverCharacters(accessToken: string, fetcher: typeof fetch): Promise<{ status: number; characters: BattleNetCharacterInput[] | null }> {
  const response = await fetcher(`https://us.api.blizzard.com/profile/user/wow?namespace=${FOREVER_PROFILE_NAMESPACE}&locale=en_US`, {
    redirect: "error", signal: AbortSignal.timeout(8_000), headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" }
  });
  if (!response.ok) return { status: response.status, characters: null };
  const body = await response.json() as { wow_accounts?: { characters?: { id?: unknown; name?: unknown; level?: unknown; realm?: { id?: unknown; name?: unknown } }[] }[] };
  const characters: BattleNetCharacterInput[] = [];
  for (const account of Array.isArray(body.wow_accounts) ? body.wow_accounts : []) {
    for (const row of Array.isArray(account.characters) ? account.characters : []) {
      if (typeof row.id !== "number" || typeof row.name !== "string") continue;
      const realmName = typeof row.realm?.name === "string" ? row.realm.name : typeof row.realm?.name === "object" && row.realm?.name ? String((row.realm.name as Record<string, unknown>)["en_US"] ?? "") : "";
      characters.push({ characterId: row.id, name: row.name.slice(0, 40), realmId: typeof row.realm?.id === "number" ? row.realm.id : 0, realm: realmName.slice(0, 60), level: typeof row.level === "number" ? row.level : null });
      if (characters.length >= 200) break;
    }
  }
  return { status: response.status, characters };
}

// --- Email -----------------------------------------------------------------------------------------------------------

export type SendEmail = (message: { to: string; subject: string; html: string; text: string }) => Promise<void>;

export function resendSender(config: { apiKey: string; from: string }, fetcher: typeof fetch = fetch): SendEmail {
  return async ({ to, subject, html, text }) => {
    const response = await fetcher("https://api.resend.com/emails", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000),
      headers: { authorization: `Bearer ${config.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ from: config.from, to: [to], subject, html, text })
    });
    if (!response.ok) throw new Error(`The email service answered ${response.status}.`);
  };
}

function signInMail(lang: Lang, url: string, purpose: "signin" | "link"): { subject: string; html: string; text: string } {
  const fr = lang === "fr";
  const subject = purpose === "link"
    ? (fr ? "Confirme ton courriel pour Guilded" : "Confirm your email for Guilded")
    : (fr ? "Ton lien de connexion Guilded" : "Your Guilded sign-in link");
  const lead = purpose === "link"
    ? (fr ? "Touche le bouton pour ajouter ce courriel à ton compte Guilded." : "Press the button to add this email to your Guilded account.")
    : (fr ? "Touche le bouton pour te connecter à Guilded." : "Press the button to sign in to Guilded.");
  const button = purpose === "link" ? (fr ? "Ajouter ce courriel" : "Add this email") : (fr ? "Me connecter" : "Sign me in");
  const note = fr
    ? `Le lien fonctionne une fois pendant ${EMAIL_LINK_MINUTES} minutes. Si tu n'as rien demandé, ignore ce courriel : rien ne change.`
    : `The link works once, for ${EMAIL_LINK_MINUTES} minutes. If you did not ask for it, ignore this email: nothing changes.`;
  const safe = escapeHtml(url);
  return {
    subject,
    text: `${lead}\n\n${url}\n\n${note}\n`,
    html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#1b1d1c"><h2 style="color:#8a6d1f">Guilded</h2><p>${escapeHtml(lead)}</p>`
      + `<p><a href="${safe}" style="display:inline-block;background:#d4a93a;color:#111312;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:bold">${escapeHtml(button)}</a></p>`
      + `<p style="color:#666;font-size:13px">${escapeHtml(note)}</p></div>`
  };
}

// --- Signed cookies --------------------------------------------------------------------------------------------------

type Pending = { kind: "battlenet"; subject: string; battleTag: string } | { kind: "email"; email: string };

function pendingCookie(secret: string, pending: Pending, now: Date): string {
  const expires = now.getTime() + STATE_MINUTES * 60_000;
  const value = pending.kind === "battlenet" ? `battlenet|${expires}|${pending.subject}|${pending.battleTag.replace(/\|/g, "")}` : `email|${expires}|${pending.email}`;
  return serializeCookie(PENDING_COOKIE, sign(secret, Buffer.from(value).toString("base64url")), STATE_MINUTES * 60);
}

export function readPending(secret: string, cookieHeader: string | undefined, now: Date): Pending | null {
  const raw = unsign(secret, parseCookies(cookieHeader)[PENDING_COOKIE]);
  if (!raw) return null;
  const [kind, expires, first, ...rest] = Buffer.from(raw, "base64url").toString().split("|");
  if (!(Number(expires) > now.getTime()) || !first) return null;
  if (kind === "battlenet") return { kind, subject: first, battleTag: rest.join("") || "Battle.net" };
  if (kind === "email") { const email = normalizeEmail(first); return email ? { kind, email } : null; }
  return null;
}

export const lastMethodCookie = (method: SignInMethod) => serializeCookie(LAST_METHOD_COOKIE, method, 365 * 86_400);
export function lastMethod(cookieHeader: string | undefined): SignInMethod | null {
  const value = parseCookies(cookieHeader)[LAST_METHOD_COOKIE];
  return value === "discord" || value === "battlenet" || value === "email" ? value : null;
}

// --- Pages -----------------------------------------------------------------------------------------------------------

export interface LinkedSignInDeps {
  config: LinkedSignInConfig;
  store: LinkedSignInStore;
  fetch?: typeof fetch;
  sendEmail?: SendEmail;
}

export interface LinkedSignIns {
  /** Battle.net or email is switched on (otherwise Discord is the only way in, as before). */
  enabled: boolean;
  route: WebRoute;
  meSection(ctx: WebContext): Promise<string>;
  /** The chooser on /auth/login, or null when Discord is the only way in (then /auth/login goes straight to Discord). */
  chooser(ctx: WebContext, kit: WebKit, returnPath: string): WebResponse | null;
  /** After a Discord sign-in: links a Battle.net account or email proven just before it in this browser. Returns cookies to set. */
  afterDiscordSignIn(ctx: WebContext, accountId: string): Promise<string[]>;
  /** POSTs that work without a session (asking for an email link, pressing it). Same-origin is still required. */
  publicPost(ctx: WebContext): boolean;
}

export function createLinkedSignIns(deps: LinkedSignInDeps): LinkedSignIns {
  const { config, store } = deps;
  const fetcher = deps.fetch ?? fetch;
  const sendEmail = deps.sendEmail ?? (config.email ? resendSender(config.email, fetcher) : null);
  const secret = config.auth.sessionSecret;
  const sentThisHour: number[] = [];

  const page = (kit: WebKit, ctx: WebContext, status: number, title: string, body: string, cookies?: string[]) =>
    kit.page(status, title, `<p class="eyebrow">Guilded</p><h1>${title}</h1>${body}`, { noindex: true, ...(cookies ? { cookies } : {}) });

  async function startSession(ctx: WebContext, kit: WebKit, accountId: string, method: SignInMethod, returnPath: string, extra: string[] = []): Promise<WebResponse> {
    const token = newToken();
    await store.createSession(accountId, hashToken(token), new Date(ctx.now.getTime() + SESSION_DAYS * 86_400_000));
    return kit.redirect(returnPath, [...extra, serializeCookie(SESSION_COOKIE, sign(secret, token), SESSION_DAYS * 86_400), lastMethodCookie(method), clearCookie(PENDING_COOKIE)]);
  }

  // "Almost there": the identity is proven, but no Guilded account has it yet. One Discord sign-in makes or finds the account
  // and links it (the guild, raids and points all hang on Discord).
  function needDiscord(ctx: WebContext, kit: WebKit, pending: Pending, returnPath: string): WebResponse {
    const { t, lang } = ctx;
    const what = pending.kind === "battlenet" ? escapeHtml(pending.battleTag) : escapeHtml(pending.email);
    return page(kit, ctx, 200, t("One more step", "Encore une étape"),
      `<p>${t("This", "Ce")} ${pending.kind === "battlenet" ? "Battle.net" : t("email", "courriel")} (<strong>${what}</strong>) ${t("is not linked to a Guilded account yet. Continue with Discord once: Guilded links it, and next time it signs you in by itself.", "n'est pas encore relié à un compte Guilded. Continue une fois avec Discord : Guilded le relie, et la prochaine fois il te connecte tout seul.")}</p>`
      + `<p class="muted">${t("Your guild, raids and points live on Discord, so every Guilded account has one Discord account.", "Ta guilde, tes raids et tes points vivent sur Discord : chaque compte Guilded a donc un compte Discord.")}</p>`
      + `<p><a class="button" href="${link("/auth/login", lang, { with: "discord", return: returnPath })}">${t("Continue with Discord", "Continuer avec Discord")}</a></p>`,
      [pendingCookie(secret, pending, ctx.now)]);
  }

  function chooser(ctx: WebContext, kit: WebKit, returnPath: string): WebResponse | null {
    if (!config.battleNet && !config.email) return null;
    const { t, lang } = ctx;
    const last = lastMethod(ctx.request.headers.cookie);
    // Returning on this browser: straight back through the method used last time (one click, as before).
    if (ctx.request.query.get("choose") !== "1") {
      if (last === "discord") return kit.redirect(link("/auth/login", lang, { with: "discord", return: returnPath }));
      if (last === "battlenet" && config.battleNet) return kit.redirect(link("/auth/battlenet", lang, { return: returnPath }));
    }
    const button = (method: SignInMethod, href: string, label: string) =>
      `<p><a class="button${last && last !== method ? " secondary" : ""}" style="min-width:16em;text-align:center" href="${href}">${label}</a></p>`;
    const emailForm = config.email ? `<form method="post" action="/auth/email"><input type="hidden" name="lang" value="${lang}"><input type="hidden" name="return" value="${escapeHtml(returnPath)}">`
      + `<p><label>${t("Or get a sign-in link by email", "Ou reçois un lien de connexion par courriel")}<input type="email" name="email" autocomplete="email" required maxlength="254" placeholder="you@example.com"${last === "email" ? " autofocus" : ""}></label></p>`
      + `<p><button class="button${last && last !== "email" ? " secondary" : ""}" type="submit">${t("Email me a link", "M'envoyer un lien")}</button></p></form>` : "";
    return page(kit, ctx, 200, t("Sign in to Guilded", "Connexion à Guilded"),
      `<p>${t("One Guilded account, whichever way you sign in. No password.", "Un seul compte Guilded, peu importe comment tu te connectes. Aucun mot de passe.")}</p>`
      + button("discord", link("/auth/login", lang, { with: "discord", return: returnPath }), t("Sign in with Discord", "Connexion avec Discord"))
      + `<p class="muted">${t("Wrong Discord account in this browser?", "Mauvais compte Discord dans ce navigateur ?")} <a href="${link("/auth/login", lang, { switch: "1", return: returnPath })}">${t("Use a different Discord account", "Utiliser un autre compte Discord")}</a></p>`
      + (config.battleNet ? button("battlenet", link("/auth/battlenet", lang, { return: returnPath }), t("Sign in with Battle.net", "Connexion avec Battle.net")) : "")
      + emailForm
      + `<p class="muted">${t("New here? Start with Discord: your guild lives there. Then add Battle.net or an email in Linked sign-ins.", "Nouveau ? Commence avec Discord : ta guilde y vit. Ajoute ensuite Battle.net ou un courriel dans Connexions liées.")}</p>`);
  }

  async function afterDiscordSignIn(ctx: WebContext, accountId: string): Promise<string[]> {
    const cookies = [lastMethodCookie("discord")];
    const pending = readPending(secret, ctx.request.headers.cookie, ctx.now);
    if (!pending) return cookies;
    cookies.push(clearCookie(PENDING_COOKIE));
    try {
      const result = pending.kind === "battlenet" ? await store.linkBattleNet(accountId, pending.subject, pending.battleTag, ctx.now) : await store.linkEmail(accountId, pending.email);
      console.info(`linked-signin method=${pending.kind} via=discord result=${result}`);
    } catch (error) { console.warn("Linking a sign-in after Discord failed", error instanceof Error ? error.message : error); }
    return cookies;
  }

  const publicPost = (ctx: WebContext) => (ctx.request.path === "/auth/email" || ctx.request.path === "/auth/email/verify")
    && Boolean(ctx.form) && sameOrigin({ origin: ctx.request.headers.origin, referer: ctx.request.headers.referer }, config.auth.siteUrl)
    // Signed in: the form must carry the session's token too (adding an email to an account).
    && (!ctx.account || checkCsrf(secret, ctx.sessionToken, ctx.form?.get("csrf") ?? undefined));

  async function battleNetRoute(ctx: WebContext, kit: WebKit): Promise<WebResponse> {
    const { t, lang } = ctx;
    const off = () => page(kit, ctx, 404, t("Not available", "Non disponible"), `<p>${t("Battle.net sign-in is not switched on yet.", "La connexion avec Battle.net n'est pas encore activée.")}</p><p><a href="${link("/auth/login", lang, { with: "discord" })}">${t("Sign in with Discord", "Connexion avec Discord")}</a></p>`);
    if (!config.battleNet) return off();
    if (ctx.request.path === "/auth/battlenet") {
      const mode = ctx.account ? "link" : "signin";
      const returnPath = mode === "link" ? link("/me/accounts", lang) : safeReturnPath(ctx.request.query.get("return"));
      const state = newToken();
      const value = sign(secret, Buffer.from(`${state}|${ctx.now.getTime() + STATE_MINUTES * 60_000}|${mode}|${ctx.account?.id ?? ""}|${returnPath}`).toString("base64url"));
      return kit.redirect(battleNetAuthorizeUrl(config, state), [serializeCookie(BNET_STATE_COOKIE, value, STATE_MINUTES * 60)]);
    }
    // /auth/battlenet/callback
    const raw = unsign(secret, parseCookies(ctx.request.headers.cookie)[BNET_STATE_COOKIE]);
    const [state, expires, mode, accountId, ...rest] = raw ? Buffer.from(raw, "base64url").toString().split("|") : [];
    const returnPath = safeReturnPath(rest.join("|"));
    const retry = `<p><a class="button" href="${link("/auth/login", lang, { choose: "1", return: returnPath })}">${t("Try again", "Réessayer")}</a></p>`;
    const failed = (text: string) => page(kit, ctx, 400, t("Sign-in did not finish", "La connexion n'a pas abouti"), `<p>${text}</p>${retry}`, [clearCookie(BNET_STATE_COOKIE)]);
    if (!raw || !state || state !== ctx.request.query.get("state") || !(Number(expires) > ctx.now.getTime())) return failed(t("The sign-in link expired or was opened in another browser.", "Le lien de connexion a expiré ou a été ouvert dans un autre navigateur."));
    const code = ctx.request.query.get("code");
    if (!code || code.length > 500) return failed(t("Battle.net did not finish signing you in (the sign-in was cancelled).", "Battle.net n'a pas terminé la connexion (elle a été annulée)."));
    let identity: BattleNetIdentityInfo;
    try { identity = await exchangeBattleNetCode(config, code, fetcher); }
    catch (error) {
      console.warn(`bnet-signin-failed reason=${error instanceof Error ? error.message : "unknown"}`);
      return page(kit, ctx, 422, t("Sign-in failed", "Échec de la connexion"), `<p>${t("Battle.net did not confirm the sign-in.", "Battle.net n'a pas confirmé la connexion.")}</p>${retry}`, [clearCookie(BNET_STATE_COOKIE)]);
    }
    const done = [clearCookie(BNET_STATE_COOKIE)];
    if (mode === "link") {
      if (!ctx.account || ctx.account.id !== accountId) return failed(t("You were signed out while Battle.net was open. Sign in and link it again.", "Tu as été déconnecté pendant que Battle.net était ouvert. Connecte-toi et relie-le de nouveau."));
      const result = await store.linkBattleNet(accountId, identity.subject, identity.battleTag, ctx.now);
      if (result === "taken") return page(kit, ctx, 409, t("Already linked elsewhere", "Déjà relié ailleurs"), `<p>${t("This Battle.net account already signs in to another Guilded account (another Discord account). Remove it there first, then link it here.", "Ce compte Battle.net connecte déjà un autre compte Guilded (un autre compte Discord). Retire-le là-bas d'abord, puis relie-le ici.")}</p><p><a href="${link("/me/accounts", lang)}">${t("Back to Linked sign-ins", "Retour aux connexions liées")}</a></p>`, done);
      const read = await readCharacters(accountId, identity.accessToken, ctx.now);
      return kit.redirect(link("/me/accounts", lang, { done: "battlenet", ...(read ? { confirmed: String(read.confirmed), listed: String(read.listed) } : {}) }), done);
    }
    const existing = await store.accountForBattleNet(identity.subject);
    if (!existing) return needDiscord(ctx, kit, { kind: "battlenet", subject: identity.subject, battleTag: identity.battleTag }, returnPath);
    await readCharacters(existing, identity.accessToken, ctx.now);
    return startSession(ctx, kit, existing, "battlenet", returnPath, done);
  }

  // Best effort: never blocks or fails a sign-in. The log line is how we learn whether Blizzard lists Forever characters,
  // and how many of them were confirmed. Null when Blizzard did not answer with a list (nothing changed).
  async function readCharacters(accountId: string, accessToken: string, now: Date): Promise<BattleNetConfirmResult | null> {
    let read: Awaited<ReturnType<typeof readForeverCharacters>>;
    try {
      read = await readForeverCharacters(accessToken, fetcher);
      if (read.characters) await store.saveBattleNetCharacters(accountId, read.characters, now);
    } catch (error) {
      console.info(`bnet-forever-profile status=error reason=${error instanceof Error ? error.message.slice(0, 80) : "unknown"}`);
      return null;
    }
    const { status, characters } = read;
    if (!characters) { console.info(`bnet-forever-profile status=${status} characters=none`); return null; }
    try {
      const result = await store.confirmBattleNetCharacters(accountId, characters, now);
      console.info(`bnet-forever-profile status=${status} characters=${characters.length} matched=${result.matched} confirmed=${result.confirmed}`);
      return result;
    } catch (error) {
      console.info(`bnet-forever-profile status=${status} characters=${characters.length} confirm=error reason=${error instanceof Error ? error.message.slice(0, 80) : "unknown"}`);
      return { listed: characters.length, matched: 0, confirmed: 0 };
    }
  }

  async function emailRoute(ctx: WebContext, kit: WebKit): Promise<WebResponse> {
    const { t, lang } = ctx;
    const path = ctx.request.path;
    if (!config.email || !sendEmail) return page(kit, ctx, 404, t("Not available", "Non disponible"), `<p>${t("Email sign-in is not switched on yet.", "La connexion par courriel n'est pas encore activée.")}</p>`);
    if (path === "/auth/email") {
      if (ctx.request.method !== "POST") return kit.redirect(link("/auth/login", lang, { choose: "1", return: safeReturnPath(ctx.request.query.get("return")) }));
      const email = normalizeEmail(ctx.form?.get("email"));
      const purpose: "signin" | "link" = ctx.account ? "link" : "signin";
      const returnPath = purpose === "link" ? link("/me/accounts", lang) : safeReturnPath(ctx.form?.get("return"));
      const back = purpose === "link" ? link("/me/accounts", lang) : link("/auth/login", lang, { choose: "1", return: returnPath });
      if (!email) return page(kit, ctx, 400, t("Check the address", "Vérifie l'adresse"), `<p>${t("That does not look like an email address.", "Ça ne ressemble pas à une adresse courriel.")}</p><p><a href="${back}">${t("Go back", "Revenir")}</a></p>`);
      if (purpose === "link") {
        const owner = await store.accountForEmail(email, ctx.now);
        if (owner === ctx.account!.id) return kit.redirect(link("/me/accounts", lang));
        if (owner) return page(kit, ctx, 409, t("Already linked elsewhere", "Déjà relié ailleurs"), `<p>${t("This email already signs in to another Guilded account. Remove it there first.", "Ce courriel connecte déjà un autre compte Guilded. Retire-le là-bas d'abord.")}</p><p><a href="${back}">${t("Go back", "Revenir")}</a></p>`);
      }
      const hourAgo = ctx.now.getTime() - 3_600_000;
      while (sentThisHour.length && sentThisHour[0]! < hourAgo) sentThisHour.shift();
      if (sentThisHour.length >= EMAIL_PER_HOUR || await store.emailsSentSince(email, new Date(ctx.now.getTime() - 15 * 60_000)) >= EMAIL_PER_ADDRESS) {
        return page(kit, ctx, 429, t("Too many links", "Trop de liens"), `<p>${t("Several links went to this address in the last minutes. Use the newest one, or try again in 15 minutes.", "Plusieurs liens sont partis vers cette adresse ces dernières minutes. Utilise le plus récent, ou réessaie dans 15 minutes.")}</p>`);
      }
      const token = newToken();
      await store.createEmailToken({ tokenHash: hashToken(token), email, purpose, accountId: ctx.account?.id ?? null, expiresAt: new Date(ctx.now.getTime() + EMAIL_LINK_MINUTES * 60_000), now: ctx.now });
      const url = `${config.auth.siteUrl}${link("/auth/email/verify", lang, { token, return: returnPath })}`;
      try { await sendEmail({ to: email, ...signInMail(lang, url, purpose) }); }
      catch (error) {
        console.warn(`email-signin-send-failed reason=${error instanceof Error ? error.message : "unknown"}`);
        return page(kit, ctx, 422, t("Email not sent", "Courriel non envoyé"), `<p>${t("The email service did not take the message. Try again in a minute, or sign in with Discord.", "Le service de courriel n'a pas pris le message. Réessaie dans une minute, ou connecte-toi avec Discord.")}</p><p><a href="${back}">${t("Go back", "Revenir")}</a></p>`);
      }
      sentThisHour.push(ctx.now.getTime());
      // The same answer whether or not the address has an account (nobody learns who uses Guilded).
      return page(kit, ctx, 200, t("Check your inbox", "Regarde tes courriels"),
        `<p>${t("We sent a link to", "Nous avons envoyé un lien à")} <strong>${escapeHtml(email)}</strong>. ${t(`Open it on any device within ${EMAIL_LINK_MINUTES} minutes.`, `Ouvre-le sur n'importe quel appareil d'ici ${EMAIL_LINK_MINUTES} minutes.`)}</p>`
        + `<p class="muted">${t("Nothing after a minute? Look in spam, or", "Rien après une minute ? Regarde dans les indésirables, ou")} <a href="${back}">${t("try again", "réessaie")}</a>.</p>`);
    }
    // /auth/email/verify: GET shows a button, POST uses the link. Mail scanners open links; only a press signs in.
    const token = (ctx.request.method === "POST" ? ctx.form?.get("token") : ctx.request.query.get("token")) ?? "";
    const returnPath = safeReturnPath((ctx.request.method === "POST" ? ctx.form?.get("return") : ctx.request.query.get("return")) ?? null);
    const expired = () => page(kit, ctx, 410, t("Link expired", "Lien expiré"), `<p>${t(`Sign-in links work once, for ${EMAIL_LINK_MINUTES} minutes.`, `Les liens de connexion fonctionnent une fois, pendant ${EMAIL_LINK_MINUTES} minutes.`)}</p><p><a class="button" href="${link("/auth/login", lang, { choose: "1", return: returnPath })}">${t("Get a new link", "Obtenir un nouveau lien")}</a></p>`);
    if (!/^[A-Za-z0-9_-]{30,60}$/.test(token)) return expired();
    if (ctx.request.method !== "POST") {
      return page(kit, ctx, 200, t("Sign in to Guilded", "Connexion à Guilded"),
        `<form method="post" action="/auth/email/verify"><input type="hidden" name="lang" value="${lang}"><input type="hidden" name="token" value="${escapeHtml(token)}"><input type="hidden" name="return" value="${escapeHtml(returnPath)}">${ctx.csrf ? `<input type="hidden" name="csrf" value="${escapeHtml(ctx.csrf)}">` : ""}`
        + `<p><button class="button" type="submit">${t("Continue", "Continuer")}</button></p></form>`);
    }
    const used = await store.takeEmailToken(hashToken(token), ctx.now);
    if (!used) return expired();
    if (used.purpose === "link") {
      if (!ctx.account || ctx.account.id !== used.accountId) return page(kit, ctx, 403, t("Sign in first", "Connecte-toi d'abord"), `<p>${t("Open this link in the browser where you are signed in to Guilded, then ask for a new one from Linked sign-ins.", "Ouvre ce lien dans le navigateur où tu es connecté à Guilded, puis demandes-en un nouveau dans Connexions liées.")}</p>`);
      const result = await store.linkEmail(ctx.account.id, used.email);
      if (result !== "linked") return page(kit, ctx, 409, t("Not added", "Non ajouté"), `<p>${result === "limit" ? t(`An account can have ${EMAIL_MAX_PER_ACCOUNT} emails. Remove one first.`, `Un compte peut avoir ${EMAIL_MAX_PER_ACCOUNT} courriels. Retires-en un d'abord.`) : t("This email already signs in to another Guilded account.", "Ce courriel connecte déjà un autre compte Guilded.")}</p><p><a href="${link("/me/accounts", lang)}">${t("Back to Linked sign-ins", "Retour aux connexions liées")}</a></p>`);
      return kit.redirect(link("/me/accounts", lang, { done: "email" }));
    }
    const accountId = await store.accountForEmail(used.email, ctx.now);
    if (!accountId) return needDiscord(ctx, kit, { kind: "email", email: used.email }, returnPath);
    return startSession(ctx, kit, accountId, "email", returnPath);
  }

  async function accountsPage(ctx: WebContext, kit: WebKit): Promise<WebResponse> {
    if (!ctx.account) return kit.signInPrompt();
    const { t, lang } = ctx;
    const account = ctx.account;
    const hidden = `<input type="hidden" name="csrf" value="${escapeHtml(ctx.csrf ?? "")}"><input type="hidden" name="lang" value="${lang}">`;
    if (ctx.request.path === "/me/accounts/remove") {
      if (ctx.request.method !== "POST") return kit.redirect(link("/me/accounts", lang));
      const kind = ctx.form?.get("kind");
      if (kind === "battlenet") await store.unlinkBattleNet(account.id);
      else if (kind === "email") await store.unlinkEmail(account.id, ctx.form?.get("id") ?? "");
      return kit.redirect(link("/me/accounts", lang, { done: "removed" }));
    }
    const methods = await store.methods(account.id);
    const done = ctx.request.query.get("done");
    const confirmedCount = Number(ctx.request.query.get("confirmed") ?? "");
    const listedCount = Number(ctx.request.query.get("listed") ?? "");
    const bnetNote = !ctx.request.query.has("listed") ? ""
      : confirmedCount > 0 ? ` ${t(`It confirmed ${confirmedCount} of your linked characters.`, `Il a confirmé ${confirmedCount} de tes personnages reliés.`)}`
      : listedCount > 0 ? ` ${t("Your characters it lists are already confirmed, or not linked in a server yet.", "Tes personnages qu'il liste sont déjà confirmés, ou pas encore reliés dans un serveur.")}`
      : ` ${t("Blizzard does not list WoW Forever characters for it yet; confirm them in game as before.", "Blizzard ne liste pas encore de personnages WoW Forever pour ce compte ; confirme-les en jeu comme avant.")}`;
    const flash = done === "battlenet" ? t("Battle.net is linked. You can sign in with it now.", "Battle.net est relié. Tu peux maintenant te connecter avec.") + bnetNote
      : done === "email" ? t("Email added. You can sign in with a link sent to it now.", "Courriel ajouté. Tu peux maintenant te connecter avec un lien envoyé à cette adresse.")
      : done === "removed" ? t("Removed.", "Retiré.") : null;
    const remove = (kind: string, id = "") => `<form class="inline" method="post" action="/me/accounts/remove">${hidden}<input type="hidden" name="kind" value="${kind}"><input type="hidden" name="id" value="${escapeHtml(id)}"><button class="link" type="submit">${t("Remove", "Retirer")}</button></form>`;
    // One line per listed character: name, realm, and whether it is linked (and confirmed) in a server.
    const statusText = (status: ListedStatus | undefined) => status === "confirmed" ? t("confirmed", "confirmé")
      : status === "linked" ? t("linked, not confirmed yet", "relié, pas encore confirmé")
      : status === "not-linked" ? t("not linked in a server yet", "pas encore relié dans un serveur") : "";
    const bnetList = (characters: { name: string; realm: string; status?: ListedStatus }[]) => `<ul>${characters.slice(0, 50).map(c => {
      const status = statusText(c.status);
      return `<li>${escapeHtml(c.name)}${c.realm ? ` <span class="muted">(${escapeHtml(c.realm)})</span>` : ""}${status ? ` · <span class="muted">${status}</span>` : ""}</li>`;
    }).join("")}</ul>`;
    const row = (title: string, detail: string, action: string) => `<section class="card"><h3>${title}</h3><p>${detail}</p>${action}</section>`;
    const discord = row("Discord", `${escapeHtml(account.displayName ?? account.username)} · <span class="muted">${t("Always linked: your guild, raids and points live on Discord.", "Toujours relié : ta guilde, tes raids et tes points vivent sur Discord.")}</span>`, "");
    const bnet = methods.battleNet
      ? row("Battle.net", `${escapeHtml(methods.battleNet.battleTag)}${methods.battleNet.characters.length ? ` · ${t("Blizzard lists", "Blizzard liste")} ${methods.battleNet.characters.length} ${t("WoW Forever characters", "personnages WoW Forever")}:</p>${bnetList(methods.battleNet.characters)}<p>` : ""}`, remove("battlenet"))
      : config.battleNet ? row("Battle.net", t("Sign in with your Battle.net account.", "Connecte-toi avec ton compte Battle.net."), `<p><a class="button" href="${link("/auth/battlenet", lang)}">${t("Link Battle.net", "Relier Battle.net")}</a></p>`) : "";
    const emails = methods.emails.map(item => row(t("Email", "Courriel"), escapeHtml(item.email), remove("email", item.id))).join("");
    const addEmail = config.email && methods.emails.length < EMAIL_MAX_PER_ACCOUNT
      ? row(t("Add an email", "Ajouter un courriel"), t("Get a sign-in link by email on any device, no password. We send one link now to confirm the address.", "Reçois un lien de connexion par courriel sur n'importe quel appareil, sans mot de passe. Un lien part maintenant pour confirmer l'adresse."),
        `<form method="post" action="/auth/email">${hidden}<p><input type="email" name="email" autocomplete="email" required maxlength="254" placeholder="you@example.com"></p><p><button class="button" type="submit">${t("Send the link", "Envoyer le lien")}</button></p></form>`)
      : "";
    const body = (flash ? `<p class="notice">${escapeHtml(flash)}</p>` : "")
      + `<p>${t("Every way below signs in to this same Guilded account, on the website, the phone app and the Windows companion.", "Chaque moyen ci-dessous connecte ce même compte Guilded, sur le site, l'appli mobile et le compagnon Windows.")}</p>`
      + `<div class="cards">${discord}${bnet}${emails}${addEmail}</div>`
      + `<p class="muted">${t("Removing a way in does not sign out your devices. To disconnect a device, use", "Retirer un moyen de connexion ne déconnecte pas tes appareils. Pour déconnecter un appareil, utilise")} <a href="${link("/me/connections", lang)}">${t("Connections", "Connexions")}</a>.</p>`;
    return page(kit, ctx, 200, t("Linked sign-ins", "Connexions liées"), body);
  }

  const route: WebRoute = async (ctx, kit) => {
    const path = ctx.request.path;
    if (path === "/auth/battlenet" || path === "/auth/battlenet/callback") return battleNetRoute(ctx, kit);
    if (path === "/auth/email" || path === "/auth/email/verify") return emailRoute(ctx, kit);
    if (path === "/me/accounts" || path === "/me/accounts/remove") return accountsPage(ctx, kit);
    return null;
  };

  const meSection = async (ctx: WebContext) => {
    if (!ctx.account) return "";
    const methods = await store.methods(ctx.account.id).catch(() => null);
    const names = ["Discord", ...(methods?.battleNet ? ["Battle.net"] : []), ...(methods?.emails.length ? [ctx.t("email", "courriel")] : [])];
    return `<h2>${ctx.t("Linked sign-ins", "Connexions liées")}</h2><p>${escapeHtml(names.join(" · "))}</p><p><a href="${link("/me/accounts", ctx.lang)}">${ctx.t("Add or remove a way to sign in", "Ajouter ou retirer un moyen de connexion")}</a></p>`;
  };

  return { enabled: Boolean(config.battleNet || config.email), route, meSection, chooser, afterDiscordSignIn, publicPost };
}

// --- Prisma store ----------------------------------------------------------------------------------------------------

const isUniqueViolation = (error: unknown) => typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";

export function prismaLinkedSignInStore(database: PrismaClient): LinkedSignInStore {
  return {
    async createSession(accountId, tokenHash, expiresAt) {
      await database.webSession.create({ data: { accountId, tokenHash, expiresAt } });
      await database.webAccount.update({ where: { id: accountId }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
    },
    async accountForBattleNet(subject) {
      return (await database.battleNetIdentity.findUnique({ where: { subject }, select: { accountId: true } }))?.accountId ?? null;
    },
    async linkBattleNet(accountId, subject, battleTag, now) {
      const owner = await database.battleNetIdentity.findUnique({ where: { subject }, select: { accountId: true } });
      if (owner && owner.accountId !== accountId) return "taken";
      try {
        await database.$transaction(async tx => {
          const current = await tx.battleNetIdentity.findUnique({ where: { accountId }, select: { id: true, subject: true } });
          // Another Battle.net account replaces the old one: its characters go with it.
          if (current && current.subject !== subject) await tx.battleNetCharacter.deleteMany({ where: { identityId: current.id } });
          await tx.battleNetIdentity.upsert({ where: { accountId }, create: { accountId, subject, battleTag, linkedAt: now }, update: { subject, battleTag, ...(current?.subject !== subject ? { linkedAt: now } : {}) } });
        });
        return "linked";
      } catch (error) { if (isUniqueViolation(error)) return "taken"; throw error; }
    },
    async saveBattleNetCharacters(accountId, characters, now) {
      const identity = await database.battleNetIdentity.findUnique({ where: { accountId }, select: { id: true } });
      if (!identity) return;
      await database.$transaction([
        database.battleNetCharacter.deleteMany({ where: { identityId: identity.id, gameEdition: "forever" } }),
        database.battleNetCharacter.createMany({ skipDuplicates: true, data: characters.map(c => ({ identityId: identity.id, region: "us", gameEdition: "forever", realmId: c.realmId, characterId: c.characterId, name: c.name, realm: c.realm, verifiedAt: now })) })
      ]);
    },
    async confirmBattleNetCharacters(accountId, characters, now) { return confirmBattleNetCharacters(database, accountId, characters, now); },
    async unlinkBattleNet(accountId) { await database.battleNetIdentity.deleteMany({ where: { accountId } }); },
    async accountForEmail(email, now) {
      const row = await database.webEmailLogin.findUnique({ where: { email }, select: { accountId: true } });
      if (row) await database.webEmailLogin.update({ where: { email }, data: { lastUsedAt: now } }).catch(() => undefined);
      return row?.accountId ?? null;
    },
    async linkEmail(accountId, email) {
      const owner = await database.webEmailLogin.findUnique({ where: { email }, select: { accountId: true } });
      if (owner) return owner.accountId === accountId ? "linked" : "taken";
      if (await database.webEmailLogin.count({ where: { accountId } }) >= EMAIL_MAX_PER_ACCOUNT) return "limit";
      try { await database.webEmailLogin.create({ data: { accountId, email } }); return "linked"; }
      catch (error) { if (isUniqueViolation(error)) return "taken"; throw error; }
    },
    async unlinkEmail(accountId, id) { await database.webEmailLogin.deleteMany({ where: { id, accountId } }); },
    async methods(accountId) {
      const [identity, emails] = await Promise.all([
        database.battleNetIdentity.findUnique({ where: { accountId }, select: { battleTag: true, characters: { where: { gameEdition: "forever" }, select: { name: true, realm: true }, orderBy: [{ name: "asc" }, { realm: "asc" }], take: 200 } } }),
        database.webEmailLogin.findMany({ where: { accountId }, select: { id: true, email: true }, orderBy: { createdAt: "asc" } })
      ]);
      if (!identity) return { battleNet: null, emails };
      // Each listed character says whether it is linked in a server (and confirmed), so the page shows why a count is low.
      const owned = identity.characters.length ? await ownedForeverCharacters(database, accountId).catch(() => null) : null;
      const statuses = owned ? listedStatuses(identity.characters, owned) : [];
      return { battleNet: { battleTag: identity.battleTag, characters: identity.characters.map((c, i) => ({ ...c, ...(statuses[i] ? { status: statuses[i] } : {}) })) }, emails };
    },
    async emailsSentSince(email, since) { return database.webEmailToken.count({ where: { email, createdAt: { gte: since } } }); },
    async createEmailToken(input) {
      // Old links are cleared as new ones are made (a day of history is kept for the per-address limit).
      await database.webEmailToken.deleteMany({ where: { expiresAt: { lt: new Date(input.now.getTime() - 86_400_000) } } });
      await database.webEmailToken.create({ data: { tokenHash: input.tokenHash, email: input.email, purpose: input.purpose, accountId: input.accountId, expiresAt: input.expiresAt, createdAt: input.now } });
    },
    async takeEmailToken(tokenHash, now) {
      const taken = await database.webEmailToken.updateMany({ where: { tokenHash, consumedAt: null, expiresAt: { gt: now } }, data: { consumedAt: now } });
      if (taken.count !== 1) return null;
      const row = await database.webEmailToken.findUnique({ where: { tokenHash }, select: { email: true, purpose: true, accountId: true } });
      return row && (row.purpose === "signin" || row.purpose === "link") ? { email: row.email, purpose: row.purpose, accountId: row.accountId } : null;
    }
  };
}

// --- In-memory store (tests) -----------------------------------------------------------------------------------------

export function memoryLinkedSignInStore() {
  const sessions: { accountId: string; tokenHash: string }[] = [];
  const bnet = new Map<string, { subject: string; battleTag: string; characters: BattleNetCharacterInput[] }>();
  const emails: { id: string; accountId: string; email: string }[] = [];
  const tokens = new Map<string, EmailToken & { expiresAt: Date; consumed: boolean; createdAt: Date }>();
  const confirmCalls: { accountId: string; names: string[] }[] = [];
  /** Tests: the person's own linked Forever characters, for the per-character status on /me/accounts. */
  const owned = new Map<string, OwnedCharacter[]>();
  let next = 1;
  const store: LinkedSignInStore = {
    async createSession(accountId, tokenHash) { sessions.push({ accountId, tokenHash }); },
    async accountForBattleNet(subject) { for (const [accountId, row] of bnet) if (row.subject === subject) return accountId; return null; },
    async linkBattleNet(accountId, subject, battleTag) {
      const owner = await store.accountForBattleNet(subject);
      if (owner && owner !== accountId) return "taken";
      const current = bnet.get(accountId);
      bnet.set(accountId, { subject, battleTag, characters: current?.subject === subject ? current.characters : [] });
      return "linked";
    },
    async saveBattleNetCharacters(accountId, characters) { const row = bnet.get(accountId); if (row) row.characters = characters; },
    async confirmBattleNetCharacters(accountId, characters) { confirmCalls.push({ accountId, names: characters.map(c => c.name) }); return { listed: characters.length, matched: 0, confirmed: 0 }; },
    async unlinkBattleNet(accountId) { bnet.delete(accountId); },
    async accountForEmail(email) { return emails.find(row => row.email === email)?.accountId ?? null; },
    async linkEmail(accountId, email) {
      const owner = emails.find(row => row.email === email);
      if (owner) return owner.accountId === accountId ? "linked" : "taken";
      if (emails.filter(row => row.accountId === accountId).length >= EMAIL_MAX_PER_ACCOUNT) return "limit";
      emails.push({ id: `e${next++}`, accountId, email });
      return "linked";
    },
    async unlinkEmail(accountId, id) { const index = emails.findIndex(row => row.id === id && row.accountId === accountId); if (index >= 0) emails.splice(index, 1); },
    async methods(accountId) {
      const row = bnet.get(accountId);
      const listed = row ? row.characters.map(c => ({ name: c.name, realm: c.realm })) : [];
      const mine = owned.get(accountId);
      const statuses = mine ? listedStatuses(listed, mine) : [];
      return { battleNet: row ? { battleTag: row.battleTag, characters: listed.map((c, i) => ({ ...c, ...(statuses[i] ? { status: statuses[i] } : {}) })) } : null, emails: emails.filter(e => e.accountId === accountId).map(({ id, email }) => ({ id, email })) };
    },
    async emailsSentSince(email, since) { return [...tokens.values()].filter(row => row.email === email && row.createdAt >= since).length; },
    async createEmailToken(input) { tokens.set(input.tokenHash, { email: input.email, purpose: input.purpose, accountId: input.accountId, expiresAt: input.expiresAt, consumed: false, createdAt: input.now }); },
    async takeEmailToken(tokenHash, now) {
      const row = tokens.get(tokenHash);
      if (!row || row.consumed || row.expiresAt <= now) return null;
      row.consumed = true;
      return { email: row.email, purpose: row.purpose, accountId: row.accountId };
    }
  };
  return { store, sessions, bnet, emails, tokens, confirmCalls, owned };
}
