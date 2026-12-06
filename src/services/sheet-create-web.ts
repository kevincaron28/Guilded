import type { Fetch, SheetsClient } from "./google-sheets.js";
import { clearCookie, newToken, parseCookies, serializeCookie, sign, unsign } from "./web-auth.js";
import { escapeHtml } from "./web-layout.js";
import type { WebRoute } from "./web-app.js";
import {
  createLinkedSheet, exchangeGoogleCode, googleAuthorizeUrl, readSheetTicket, SHEET_CREATE_CALLBACK_PATH, SHEET_CREATE_COOKIE, SHEET_CREATE_PATH,
  type GoogleOAuthConfig
} from "./sheet-create.js";
import { SHEET_TEMPLATE_COPY_URL } from "./sheet-sync.js";

// The two pages behind /core sheet action:create (services/sheet-create.ts):
//   /auth/google-sheet?t=<ticket>  checks the ticket, remembers it in a short cookie with a state, sends the officer to Google
//   /auth/google-sheet/callback    checks the state, makes the sheet in the officer's Drive, links it, says where it is

const STATE_MINUTES = 15;
type Db = Parameters<typeof createLinkedSheet>[0];

export function createSheetCreateWeb(db: Db, config: GoogleOAuthConfig | null, client: () => SheetsClient | null, fetcher: Fetch = fetch as unknown as Fetch): { route: WebRoute } {
  const route: WebRoute = async (ctx, kit) => {
    const path = ctx.request.path;
    if (path !== SHEET_CREATE_PATH && path !== SHEET_CREATE_CALLBACK_PATH) return null;
    const { t } = ctx;
    const done = (status: number, title: string, text: string) =>
      kit.page(status, title, `<h1>${title}</h1>${text}`, { noindex: true, cookies: [clearCookie(SHEET_CREATE_COOKIE)] });
    const fallback = `<p>${t("You can still copy the template by hand", "Vous pouvez toujours copier le modèle vous-même")}: <a href="${SHEET_TEMPLATE_COPY_URL}">${t("make a copy", "faire une copie")}</a>, ${t("then link it with /core sheet action:link.", "puis la lier avec /core sheet action:link.")}</p>`;
    const sheets = client();
    // Never a 502/503/504: the website Worker swaps those for its "Back in a moment" page and the officer sees no reason.
    if (!config || !sheets) return done(422, t("Not available", "Non disponible"), `<p>${t("Creating a sheet is not set up on this bot yet.", "La création de feuille n'est pas encore configurée sur ce bot.")}</p>${fallback}`);

    if (path === SHEET_CREATE_PATH) {
      const ticket = ctx.request.query.get("t");
      if (!readSheetTicket(config, ticket, ctx.now)) {
        return done(400, t("Link expired", "Lien expiré"), `<p>${t("This link expired or is not valid. Run /core sheet action:create again in Discord.", "Ce lien a expiré ou n'est pas valide. Relancez /core sheet action:create dans Discord.")}</p>`);
      }
      const state = newToken();
      const cookie = serializeCookie(SHEET_CREATE_COOKIE, sign(config.sessionSecret, `${state}|${ctx.now.getTime() + STATE_MINUTES * 60_000}|${ticket}`), STATE_MINUTES * 60);
      return kit.redirect(googleAuthorizeUrl(config, state), [cookie]);
    }

    const saved = unsign(config.sessionSecret, parseCookies(ctx.request.headers.cookie)[SHEET_CREATE_COOKIE]);
    // state|expiry|ticket (a ticket is base64url and a dot: never a "|").
    const [state, expires, ticketValue] = saved?.split("|") ?? [];
    const ticket = readSheetTicket(config, ticketValue, ctx.now);
    if (!saved || !state || state !== ctx.request.query.get("state") || Number(expires) <= ctx.now.getTime() || !ticket) {
      return done(400, t("Sign-in did not finish", "La connexion n'a pas abouti"), `<p>${t("The link expired or was opened in another browser. Run /core sheet action:create again in Discord.", "Le lien a expiré ou a été ouvert dans un autre navigateur. Relancez /core sheet action:create dans Discord.")}</p>`);
    }
    const code = ctx.request.query.get("code");
    if (!code || code.length > 1000) {
      return done(400, t("No sheet made", "Aucune feuille créée"), `<p>${t("Google did not send an approval. Try again and allow Guilded to create the sheet in your Drive.", "Google n'a pas envoyé d'approbation. Réessayez et autorisez Guilded à créer la feuille dans votre Drive.")}</p>${fallback}`);
    }
    try {
      const token = await exchangeGoogleCode(config, code, fetcher);
      const made = await createLinkedSheet(db, sheets, token, ticket, fetcher, ctx.now);
      const url = escapeHtml(made.url);
      return done(200, t("Your raid sheet is ready", "Votre feuille de raid est prête"),
        `<p><a class="button" href="${url}">${t("Open the sheet", "Ouvrir la feuille")}</a></p>`
        + `<p>${t("It is in your Google Drive and belongs to you. The Guilded bot can edit it and fills it every 15 minutes with your raid cores, attendance, loot and boss kills. It never touches Notes columns or formulas.", "Elle est dans votre Google Drive et vous appartient. Le bot Guilded peut la modifier et la remplit toutes les 15 minutes avec vos noyaux de raid, présences, butin et boss. Il ne touche jamais aux colonnes Notes ni aux formules.")}</p>`
        + (made.syncError ? `<p>${t("The first fill did not finish", "Le premier remplissage n'a pas abouti")}: ${escapeHtml(made.syncError)}. ${t("The bot tries again in 15 minutes.", "Le bot réessaie dans 15 minutes.")}</p>` : ""));
    } catch (error) {
      const raw = error instanceof Error ? error.message : String(error);
      console.warn(`sheet-create-failed guild=${ticket.guildId} reason=${raw.slice(0, 300)}`);
      const message = escapeHtml(raw);
      return done(422, t("No sheet made", "Aucune feuille créée"), `<p>${message}</p>${fallback}`);
    }
  };
  return { route };
}
