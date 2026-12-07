import { randomBytes, timingSafeEqual } from "node:crypto";
import { hashCompanionSecret } from "./character-pairing.js";
import type { WebRoute } from "./web-app.js";
import { escapeHtml, link } from "./web-layout.js";
import type { WebAccountView } from "./web-store.js";
import { switchAccountHint } from "./web-auth.js";

// The companion asks for a
// sign-in request, opens /me/companion?request=… in a browser, and asks again every few seconds.
// On that page the signed-in member chooses a server (or the public leaderboards); the next poll
// then returns the same answer a pairing code would. Requests live 20 minutes in memory (a member
// may join their guild's Discord in between); a bot restart loses them, and the companion then
// starts a new one by itself.
//
// The page must not approve a request someone else started and sent as a link. Two proofs:
// - the Windows app listens on 127.0.0.1 and gives its port; after approval the page sends the
//   browser there with a one-time proof, and the poll only answers with that proof, so a request
//   started on another PC never gets the credential (nothing to type, and nothing is issued
//   before the proof arrives);
// - the phone app (Android, 0.12.0) sends appReturn: after approval the page sends the browser back to
//   the app (guilded://sign-in, an Android intent naming the app's package) with the same kind of one-time proof;
// - otherwise the member types the short code the companion shows.
//
// DEPRECATED: the typed code. A page that asks for a code can be phished (someone sends their own link and code), so
// it is to go. It cannot yet: phone app builds before appReturn (0.11.0 and older), the phone's web build, the command-line
// companion and the Windows app when its local port does not open all depend on it. Retiring it needs those to return the
// proof another way, then N-2 releases before this path is removed.
// Each typed-code approval is logged, so its use can be counted first. Add no new caller.

export const SIGN_IN_LIFETIME_MS = 20 * 60_000;
const MAX_PENDING = 2_000;
// No 0/O or 1/I: the code is read from one screen and compared on another.
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** The Guild Sync phone app: its link scheme and Android package (mobile/app.json). */
export const PHONE_APP_SCHEME = "guilded";
export const PHONE_APP_PACKAGE = "top.kcaron.guilded";

/**
 * Where the page sends the browser with the proof after a phone sign-in. On Android an intent link that names the
 * app's package, so no other app that claims the scheme can receive it; elsewhere the plain app link.
 */
export function phoneReturnUrl(proof: string, userAgent: string | undefined): string {
  const query = `sign-in?proof=${encodeURIComponent(proof)}`;
  return /Android/.test(userAgent ?? "")
    ? `intent://${query}#Intent;scheme=${PHONE_APP_SCHEME};package=${PHONE_APP_PACKAGE};end`
    : `${PHONE_APP_SCHEME}://${query}`;
}

/** What the companion receives: the same fields as POST /api/v1/addon-pairings. */
/** personalChosen: the member picked "public leaderboards only" knowing it replaces guild sync; a companion keeps its guild sync without it. */
export type SignInGrant = { companionCredential: string; personal: true; personalChosen?: true } | { companionCredential: string; personal?: false; guildDiscordId: string; wowGuildId?: string; gameEdition?: string; wowGuildName?: string };

interface Pending {
  confirm: string; expiresAt: number; grant: SignInGrant | null; approving?: boolean; failures?: number;
  /** The Windows app's 127.0.0.1 port: approval waits for the proof that comes back through it. */
  loopback?: number;
  /** The phone app: approval sends the proof back through an app link instead of asking for the code. */
  app?: true;
  proofHash?: string;
  /** Issues the grant once the proof arrives (Windows app and phone app). */
  issue?: () => Promise<SignInGrant | null>;
  /** Zero-setup companion: the Guild row its device key syncs to, picked first on the page. */
  prefer?: string;
  /** The in-game guild of the saved file the companion found (name or name-realm): servers that know it are listed first. */
  guildKey?: string;
}

export function confirmCode(bytes = randomBytes(6)): string {
  const letters = [...bytes].map((byte) => LETTERS[byte % LETTERS.length]).join("");
  return `${letters.slice(0, 3)}-${letters.slice(3, 6)}`;
}

export function createCompanionSignIn(options: { now?: () => number } = {}) {
  const now = options.now ?? Date.now;
  const pending = new Map<string, Pending>();

  function sweep() {
    const at = now();
    for (const [key, entry] of pending) if (entry.expiresAt <= at) pending.delete(key);
  }
  const find = (requestId: unknown) => {
    if (typeof requestId !== "string" || requestId.length < 32 || requestId.length > 100) return null;
    const entry = pending.get(hashCompanionSecret(requestId));
    return entry && entry.expiresAt > now() ? entry : null;
  };

  return {
    /** A new request. requestId is the companion's secret; only its hash is kept. */
    start(options: { loopback?: unknown; appReturn?: unknown; prefer?: string | null; guildKey?: unknown } = {}): { requestId: string; confirm: string; expiresAt: Date } | null {
      sweep();
      if (pending.size >= MAX_PENDING) return null;
      const requestId = randomBytes(32).toString("base64url");
      const confirm = confirmCode();
      const expiresAt = now() + SIGN_IN_LIFETIME_MS;
      const loopback = typeof options.loopback === "number" && Number.isInteger(options.loopback) && options.loopback >= 1024 && options.loopback <= 65535 ? options.loopback : undefined;
      const guildKey = typeof options.guildKey === "string" ? options.guildKey.trim().slice(0, 120) : "";
      // A port wins: only the Windows app sends one.
      const app = !loopback && options.appReturn === true;
      pending.set(hashCompanionSecret(requestId), { confirm, expiresAt, grant: null, ...(loopback ? { loopback } : {}), ...(app ? { app: true as const } : {}), ...(options.prefer ? { prefer: options.prefer } : {}), ...(guildKey ? { guildKey } : {}) });
      return { requestId, confirm, expiresAt: new Date(expiresAt) };
    },
    /** The Windows app's port when it gave one: the page then sends the proof there instead of asking for the code. */
    loopbackFor(requestId: unknown): number | null {
      return find(requestId)?.loopback ?? null;
    },
    /** True when the phone app started this request with appReturn: the page sends the proof back to the app. */
    appReturnFor(requestId: unknown): boolean {
      return find(requestId)?.app === true;
    },
    /** The server the companion's device key already syncs to (a Guild row ID or Discord ID), if any. */
    preferFor(requestId: unknown): string | null {
      return find(requestId)?.prefer ?? null;
    },
    /** The saved file's in-game guild the companion sent when it started this sign-in, if any. */
    guildKeyFor(requestId: unknown): string | null {
      return find(requestId)?.guildKey ?? null;
    },
    /** Internal code lookup; never render this code on the approval page. */
    confirmFor(requestId: unknown): string | null {
      const entry = find(requestId);
      return entry && !entry.grant && !entry.approving ? entry.confirm : null;
    },
    /** True when the typed code matches the one the companion shows (case and hyphen ignored). */
    verifyConfirm(requestId: unknown, typed: unknown): boolean {
      const entry = find(requestId);
      if (!entry || entry.grant || entry.approving) return false;
      const valid = typeof typed === "string" && /^[A-Za-z0-9]{3}-?[A-Za-z0-9]{3}$/.test(typed);
      const clean = (value: string) => value.toUpperCase().replace("-", "");
      const a = Buffer.from(valid ? clean(typed) : "");
      const b = Buffer.from(clean(entry.confirm));
      if (a.length === b.length && timingSafeEqual(a, b)) return true;
      entry.failures = (entry.failures ?? 0) + 1;
      if (entry.failures >= 5) pending.delete(hashCompanionSecret(requestId as string));
      return false;
    },
    beginApproval(requestId: unknown): boolean {
      const entry = find(requestId);
      if (!entry || entry.grant || entry.approving) return false;
      entry.approving = true;
      return true;
    },
    endApproval(requestId: unknown): void {
      const entry = find(requestId);
      if (entry) entry.approving = false;
    },
    /** Stores the answer for the companion. Only once per request. */
    approve(requestId: unknown, grant: SignInGrant): boolean {
      const entry = find(requestId);
      if (!entry || entry.grant || entry.issue) return false;
      entry.grant = grant;
      return true;
    },
    /** Windows app and phone app: approved, but nothing is issued until the poll brings the returned proof. */
    approveWithProof(requestId: unknown, issue: () => Promise<SignInGrant | null>): string | null {
      const entry = find(requestId);
      if (!(entry?.loopback || entry?.app) || entry.grant || entry.issue) return null;
      const proof = randomBytes(24).toString("base64url");
      entry.proofHash = hashCompanionSecret(proof);
      entry.issue = issue;
      return proof;
    },
    /** "pending" until approved; the grant is handed out once, then forgotten. */
    async poll(requestId: unknown, proof?: unknown): Promise<SignInGrant | "pending" | "expired"> {
      const entry = find(requestId);
      if (!entry) return "expired";
      if (entry.issue) {
        // Without the proof the answer stays "pending": a request started elsewhere learns nothing.
        if (typeof proof !== "string" || proof.length > 100 || !entry.proofHash) return "pending";
        const a = Buffer.from(hashCompanionSecret(proof)), b = Buffer.from(entry.proofHash);
        if (a.length !== b.length || !timingSafeEqual(a, b)) return "pending";
        const issue = entry.issue;
        pending.delete(hashCompanionSecret(requestId as string));
        return (await issue()) ?? "expired";
      }
      if (!entry.grant) return "pending";
      pending.delete(hashCompanionSecret(requestId as string));
      return entry.grant;
    }
  };
}
export type CompanionSignIn = ReturnType<typeof createCompanionSignIn>;

/** "Windows PC (Chrome)": a name the member never has to type, from the browser that approves. */
export function defaultDeviceName(userAgent: string | undefined, lang: "en" | "fr"): string {
  const agent = userAgent ?? "";
  const system = /Windows/.test(agent) ? "Windows" : /Mac OS X|Macintosh/.test(agent) ? "Mac" : /Android/.test(agent) ? "Android"
    : /iPhone|iPad/.test(agent) ? "iPhone/iPad" : /Linux/.test(agent) ? "Linux" : "";
  const browser = /Edg\//.test(agent) ? "Edge" : /Firefox\//.test(agent) ? "Firefox" : /Chrome\//.test(agent) ? "Chrome" : /Safari\//.test(agent) ? "Safari" : "";
  const base = system === "Windows" ? (lang === "fr" ? "PC Windows" : "Windows PC") : system || (lang === "fr" ? "Mon compagnon" : "My companion");
  return browser ? `${base} (${browser})` : base;
}

/** The page for an expired or unknown request. The companion starts a new one by itself and opens it. */
function expiredBody(t: (en: string, fr: string) => string): string {
  return `<h1>${t("This sign-in expired", "Cette connexion a expiré")}</h1><p>${t("Go back to your Guilded companion: it opens a new sign-in page by itself. If it does not, choose Sign in with Discord again.", "Revenez au compagnon Guilded : il ouvre lui-même une nouvelle page de connexion. Sinon, choisissez de nouveau Connexion avec Discord.")}</p>`;
}

// --- /me/companion: the page the companion opens -------------------------------------------------

export interface SignInPageDeps {
  signIn: CompanionSignIn;
  /** Approved servers with the Guilded bot where this Discord user is a member right now. */
  servers(discordUserId: string): Promise<{ discordId: string; name: string; wowGuildId?: string; gameEdition?: string }[]>;
  /** A guild companion credential, or null when the user is not (or no longer) an active member. */
  issueGuild(account: WebAccountView, guildDiscordId: string, wowGuildId?: string, deviceName?: string): Promise<string | null>;
  /** Does this server know the in-game guild of the companion's saved file? Used to list the right servers first. */
  knowsGuild?(server: { discordId: string; wowGuildId?: string }, guildKey: string): Promise<boolean>;
  /** Is this Discord user an officer (or owner) of this server? Officers stay free to pick a server that does not know the guild yet (they may set it up). */
  isOfficer?(account: WebAccountView, server: { discordId: string; wowGuildId?: string }): Promise<boolean>;
  issuePersonal(accountId: string, deviceName?: string): Promise<string>;
}

export function companionSignInRoute(deps: SignInPageDeps): WebRoute {
  return async (ctx, kit) => {
    if (ctx.request.path !== "/me/companion") return null;
    const { t, lang } = ctx;
    const requestId = (ctx.request.method === "POST" ? ctx.form?.get("request") : ctx.request.query.get("request")) ?? "";
    const title = t("Connect your companion", "Relier votre compagnon");
    const confirm = deps.signIn.confirmFor(requestId);
    if (!confirm) {
      return kit.page(410, title, expiredBody(t), { noindex: true });
    }
    // "Not you? Switch" in the companion: sign in again even with a website session, and let
    // Discord show which account it is (its consent screen has "Not you?").
    const returnsProof = deps.signIn.loopbackFor(requestId) !== null || deps.signIn.appReturnFor(requestId);
    if (ctx.request.method === "GET" && ctx.request.query.get("switch") === "1" && returnsProof) {
      return kit.redirect(link("/auth/login", lang, { return: `/me/companion?request=${encodeURIComponent(requestId)}&lang=${lang}`, switch: "1" }));
    }
    if (!ctx.account) {
      const back = `/me/companion?request=${encodeURIComponent(requestId)}&lang=${lang}`;
      // Opened by the Windows app (it gave its 127.0.0.1 port) or the phone app: go straight to Discord's sign-in
      // instead of asking for a second click. Safe: nothing is approved before the member presses
      // Connect on this page afterwards, and only the app that started the request gets the proof.
      if (returnsProof) return kit.redirect(link("/auth/login", lang, { return: back }));
      return kit.page(401, title, `<h1>${title}</h1><p>${t("Sign in with your Discord account to connect the Guilded companion. Guilded only reads your Discord name and ID.", "Connectez-vous avec votre compte Discord pour relier le compagnon Guilded. Guilded ne lit que votre nom et votre identifiant Discord.")}</p><p><a class="button" href="${link("/auth/login", lang, { return: back })}">${t("Sign in with Discord", "Connexion avec Discord")}</a></p>`, { noindex: true });
    }
    // A zero-setup companion already syncs to one server: that one comes first (and is checked).
    const prefer = deps.signIn.preferFor(requestId);
    const listed = await deps.servers(ctx.account.discordUserId);
    const sorted = prefer ? [...listed].sort((a, b) => Number([b.wowGuildId, b.discordId].includes(prefer)) - Number([a.wowGuildId, a.discordId].includes(prefer))) : listed;
    // T1 (10 Nov 2026): the saved file's in-game guild decides which servers come first; the others wait under "Other choices".
    // When none matches (or nothing was sent) every server stays in the main list, as before.
    const guildKey = deps.signIn.guildKeyFor(requestId);
    let servers = sorted;
    let others: typeof listed = [];
    // Linking improvement (16 Nov 2026): with a server that knows the guild, only matching servers are offered; a server that does not know it
    // stays listed (under "Other choices") only for its officers and owner, who may be setting it up. When none matches everything stays, with a note.
    let refused: typeof listed = [];
    let noneMatch = false;
    if (guildKey && deps.knowsGuild && sorted.length > 0) {
      const flags = await Promise.all(sorted.map((server) => deps.knowsGuild!(server, guildKey).catch(() => false)));
      const matching = sorted.filter((_, index) => flags[index]);
      if (matching.length) {
        servers = matching;
        const rest = sorted.filter((_, index) => !flags[index]);
        const officer = await Promise.all(rest.map((server) => (deps.isOfficer ? deps.isOfficer(ctx.account!, server).catch(() => false) : Promise.resolve(true))));
        others = rest.filter((_, index) => officer[index]);
        refused = rest.filter((_, index) => !officer[index]);
      } else noneMatch = true;
    }
    const selectable = [...servers, ...others];
    const loopback = deps.signIn.loopbackFor(requestId);
    const needsCode = !returnsProof;
    if (ctx.request.method === "POST") {
      if (needsCode && !deps.signIn.verifyConfirm(requestId, ctx.form?.get("code"))) {
        return kit.page(400, title, `<h1>${t("The code does not match", "Le code ne correspond pas")}</h1><p>${t("Type the code shown on your own companion.", "Tapez le code affiché sur votre propre compagnon.")}</p><p><a href="${link("/me/companion", lang, { request: requestId })}">${t("Go back and try again", "Revenir et réessayer")}</a></p>`, { noindex: true });
      }
      const choice = ctx.form?.get("personalOnly") ? "personal" : ctx.form?.get("choice") ?? "";
      if (!deps.signIn.beginApproval(requestId)) return kit.page(410, title, expiredBody(t), { noindex: true });
      try {
      const account = ctx.account;
      const deviceName = (ctx.form?.get("deviceName") || defaultDeviceName(ctx.request.headers["user-agent"], lang)).slice(0, 80);
      const selected = selectable.find(server => (server.wowGuildId ?? server.discordId) === choice);
      const notAvailable = () => kit.page(400, title, `<h1>${t("That choice is not available", "Ce choix n'est pas disponible")}</h1><p><a href="${link("/me/companion", lang, { request: requestId })}">${t("Go back and choose again", "Revenir et choisir de nouveau")}</a></p>`, { noindex: true });
      const expired = () => kit.page(410, title, expiredBody(t), { noindex: true });
      if (choice !== "personal" && !selected && refused.some((server) => (server.wowGuildId ?? server.discordId) === choice)) {
        return kit.page(403, title, `<h1>${t("That server does not know your guild", "Ce serveur ne connaît pas votre guilde")}</h1><p>${t("The characters in your saved game files belong to a guild this Discord server has not set up. Go back and pick the server of your guild. If your guild has no server yet, ask an officer to run /setup there.", "Les personnages de vos fichiers de jeu appartiennent à une guilde que ce serveur Discord n'a pas configurée. Revenez en arrière et choisissez le serveur de votre guilde. Si votre guilde n'en a pas encore, demandez à un officier de lancer /setup.")}</p><p><a href="${link("/me/companion", lang, { request: requestId })}">${t("Go back and choose again", "Revenir et choisir de nouveau")}</a></p>`, { noindex: true });
      }
      if (choice !== "personal" && !selected) return notAvailable();
      // Preselected because nothing else is listed is not a choice; picked next to a server, or after the warning below, is.
      const personalChosen = selectable.length > 0 || Boolean(prefer);
      const issue = async (): Promise<SignInGrant | null> => {
        if (choice === "personal") return { companionCredential: await deps.issuePersonal(account.id, deviceName), personal: true, ...(personalChosen ? { personalChosen } : {}) };
        const credential = selected ? await deps.issueGuild(account, selected.discordId, selected.wowGuildId, deviceName) : null;
        return credential && selected ? { companionCredential: credential, guildDiscordId: selected.discordId,
          ...(selected.wowGuildId ? { wowGuildId: selected.wowGuildId, wowGuildName: selected.name } : {}), ...(selected.gameEdition ? { gameEdition: selected.gameEdition } : {}) } : null;
      };
      const where = choice === "personal" ? t("the public dungeon leaderboards", "les classements publics des donjons") : escapeHtml(selected?.name ?? "");
      const connected = `<p class="eyebrow">${t("Guilded companion", "Compagnon Guilded")}</p><h1>${t("Companion connected", "Compagnon relié")}</h1><p>${t("Your companion is now linked to", "Votre compagnon est maintenant relié à")} <strong>${where}</strong>. ${t("You can close this tab and go back to the companion.", "Vous pouvez fermer cet onglet et revenir au compagnon.")}</p>`;
      if (!loopback && returnsProof) {
        const proof = deps.signIn.approveWithProof(requestId, issue);
        if (!proof) return expired();
        // Back to the phone app. The meta refresh may be refused without a tap on some browsers: the button is the sure way.
        const back = phoneReturnUrl(proof, ctx.request.headers["user-agent"]);
        const pending = `<h1>${t("Finish connecting in the Guilded app", "Terminez la connexion dans l'application Guilded")}</h1><p>${t("Your account choice is approved. Go back to the Guilded app on this phone to finish.", "Votre choix de compte est approuvé. Revenez à l'application Guilded sur ce téléphone pour terminer.")}</p>`;
        return kit.page(200, title, `<meta http-equiv="refresh" content="0;url=${escapeHtml(back)}">${pending}<p><a class="button" href="${escapeHtml(back)}">${t("Open the Guilded app", "Ouvrir l'application Guilded")}</a></p>`, { noindex: true });
      }
      if (loopback) {
        const proof = deps.signIn.approveWithProof(requestId, issue);
        if (!proof) return expired();
        // Back to the app on this PC. A meta refresh, because a redirect after a form post would break form-action 'self'.
        const back = `http://127.0.0.1:${loopback}/guilded-sign-in?proof=${encodeURIComponent(proof)}`;
        const pending = `<h1>${t("Finish connecting in Guilded Companion", "Terminez la connexion dans Guilded Companion")}</h1><p>${t("Your account choice is approved. Return to the companion to complete and verify this device’s connection.", "Votre choix de compte est approuvé. Revenez au compagnon pour terminer et vérifier la connexion de cet appareil.")}</p>`;
        return kit.page(200, title, `<meta http-equiv="refresh" content="0;url=${escapeHtml(back)}">${pending}<p><a class="button" href="${escapeHtml(back)}">${t("Back to Guilded Companion", "Retour à Guilded Companion")}</a></p>`, { noindex: true });
      }
      const grant = await issue();
      if (!grant) return notAvailable();
      if (!deps.signIn.approve(requestId, grant)) return expired();
      // Counts the deprecated path (no account, code or request in the line).
      console.log("Companion sign-in approved with a typed code (deprecated).");
      return kit.page(200, title, connected, { noindex: true });
      } finally { deps.signIn.endApproval(requestId); }
    }
    const radio = (value: string, label: string, hint: string, checked: boolean) =>
      `<label class="choice"><input type="radio" name="choice" value="${escapeHtml(value)}"${checked ? " checked" : ""}> <strong>${label}</strong><br><span class="muted">${hint}</span></label>`;
    // A companion that already syncs a guild (device key) and an account in no server: leaderboards only would end that sync,
    // so it is not preselected and the page says what to do instead.
    const endsGuildSync = Boolean(prefer) && servers.length === 0;
    const personalRadio = radio("personal", t("Public dungeon leaderboards only", "Classements publics des donjons seulement"), t("No guild needed: your finished dungeon runs (Guilded Dungeons or Guilded) go to the public leaderboards.", "Aucune guilde requise : vos donjons terminés (Guilded Dungeons ou Guilded) vont aux classements publics."), servers.length === 0 && !endsGuildSync);
    // Then it must be picked: the browser asks for it instead of the page answering "not available".
    const personal = endsGuildSync ? personalRadio.replace('type="radio"', 'type="radio" required') : personalRadio;
    // One server (the usual case) is chosen already; the leaderboards-only choice waits under "Other choices".
    const choices = servers.length === 1 && !others.length
      ? `<input type="hidden" name="choice" value="${escapeHtml(servers[0]!.wowGuildId ?? servers[0]!.discordId)}"><p class="choice"><strong>${escapeHtml(servers[0]!.name)}</strong><br><span class="muted">${t("Your guild's addon data and standings sync with this Discord server.", "Les données de l'addon et les classements de guilde se synchronisent avec ce serveur Discord.")}</span></p>`
      : servers.map((server, index) => radio(server.wowGuildId ?? server.discordId, escapeHtml(server.name), t("Sync your guild's addon data and standings with this Discord server.", "Synchronisez les données de l'addon et les classements de guilde avec ce serveur Discord."), index === 0)).join("") + personal;
    const otherServers = others.length
      ? `<p class="muted">${t("These servers do not know the guild of your saved game files. Pick one only if you are sure:", "Ces serveurs ne connaissent pas la guilde de vos fichiers de jeu. Choisissez-en un seulement si vous en êtes certain :")}</p>`
        + others.map((server) => radio(server.wowGuildId ?? server.discordId, escapeHtml(server.name), t("Sync your guild's addon data and standings with this Discord server.", "Synchronisez les données de l'addon et les classements de guilde avec ce serveur Discord."), false)).join("")
      : "";
    const device = defaultDeviceName(ctx.request.headers["user-agent"], lang);
    const body = `<style>.choice{display:block;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:12px 14px;margin:10px 0;color:var(--text);font-size:16px}.choice input{width:auto}</style>`
      + `<p class="eyebrow">${t("Guilded companion", "Compagnon Guilded")}</p><h1>${title}</h1>`
      // The website session may belong to another Discord account than the one this person means to connect.
      + `<p>${t("Connecting as", "Connexion en tant que")} <strong>${escapeHtml(ctx.account.displayName ?? ctx.account.username)}</strong>${ctx.account.displayName && ctx.account.displayName !== ctx.account.username ? ` (@${escapeHtml(ctx.account.username)})` : ""}. ${switchAccountHint(t, escapeHtml(returnsProof
        ? link("/me/companion", lang, { request: requestId, switch: "1" })
        : link("/auth/login", lang, { return: `/me/companion?request=${encodeURIComponent(requestId)}&lang=${lang}`, switch: "1" })))}</p>`
      + (needsCode
        ? `<p>${t("Type the code your companion shows. It proves this sign-in is yours.", "Tapez le code affiché par votre compagnon. Il prouve que cette connexion est la vôtre.")}</p>`
          + `<p class="notice">${t("Only continue if it is the same code, on your own companion. If someone sent you this link, close the page.", "Continuez seulement si c'est le même code, sur votre propre compagnon. Si quelqu'un vous a envoyé ce lien, fermez la page.")}</p>`
        : `<p class="notice">${t("Only continue if you just chose Sign in with Discord in your own Guilded companion or phone app. If someone sent you this link, close the page.", "Continuez seulement si vous venez de choisir Connexion avec Discord dans votre propre compagnon Guilded ou votre application Guilded. Si quelqu'un vous a envoyé ce lien, fermez la page.")}</p>`)
      + `<form method="post" action="/me/companion"><input type="hidden" name="csrf" value="${escapeHtml(ctx.csrf ?? "")}"><input type="hidden" name="lang" value="${lang}"><input type="hidden" name="request" value="${escapeHtml(requestId)}">`
      + (needsCode ? `<p><label>${t("Code from your companion", "Code de votre compagnon")}<br><input name="code" autocomplete="off" required maxlength="7" pattern="[A-Za-z0-9]{3}-?[A-Za-z0-9]{3}" placeholder="ABC-DEF" style="width:9em;font-size:20px;text-transform:uppercase"></label></p>` : "")
      + (endsGuildSync ? `<p class="notice">${t("Your companion already syncs your guild, and this Discord account is in no server that uses Guilded. Connecting it to the public leaderboards would stop that guild sync. Close this page to keep it, or sign in with the Discord account that is in your guild's server.", "Votre compagnon synchronise déjà votre guilde, et ce compte Discord n'est dans aucun serveur qui utilise Guilded. Le relier aux classements publics arrêterait cette synchronisation. Fermez cette page pour la garder, ou connectez-vous avec le compte Discord qui est dans le serveur de votre guilde.")}</p>` : "")
      + `<h2>${t("Link it to", "Le relier à")}</h2>${noneMatch ? `<p class="notice">${t("None of your Discord servers has set up the guild of your saved game files yet. Pick the one you are sure about, or ask an officer of your guild to run /setup.", "Aucun de vos serveurs Discord n'a encore configuré la guilde de vos fichiers de jeu. Choisissez celui dont vous êtes certain, ou demandez à un officier de votre guilde de lancer /setup.")}</p>` : ""}${choices}`
      + `<details><summary>${t("Other choices", "Autres choix")}</summary>${otherServers}${servers.length === 1 ? `<p class="muted">${t("Pick this instead of your server to send only your own dungeon runs:", "Choisissez ceci au lieu de votre serveur pour n'envoyer que vos propres donjons :")}</p>${personal.replace('type="radio"', 'type="checkbox"').replace('name="choice"', 'name="personalOnly"')}` : ""}`
      + `<p><label>${t("Device name", "Nom de l'appareil")}<input name="deviceName" maxlength="80" value="${escapeHtml(device)}"></label></p></details>`
      + `<p class="muted">${t("Your other devices stay connected. Manage devices in", "Vos autres appareils restent connectés. Gérez les appareils dans")} <a href="/me/connections">${t("Connections", "Connexions")}</a>.</p>`
      + (servers.length ? "" : `<p class="muted">${t("No Discord server with the Guilded bot lists you as a member. Addon-only guilds don't need one: the addon syncs in game.", "Aucun serveur Discord avec le bot Guilded ne vous compte comme membre. Les guildes sans Discord n'en ont pas besoin : l'addon se synchronise en jeu.")}</p>`)
      + `<p><button class="button" type="submit">${t("Connect", "Relier")}</button></p></form>`;
    return kit.page(200, title, body, { noindex: true });
  };
}
