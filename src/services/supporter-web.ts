import { redeemCode, type CodeDeps } from "./supporter-codes.js";
import { isActiveSupporter, type SupporterStore } from "./supporters.js";
import { escapeHtml, link } from "./web-layout.js";
import type { WebContext, WebRoute } from "./web-app.js";

// The website's side of supporters (supporters.ts, supporter-codes.ts): the supporter status and a Redeem box on /me/ (Account).
// The form's CSRF token and origin are checked by the web app before any route sees the POST. The same redeem is
// /character supporter code: in Discord. After a redeem the redirect's own page view sets the no-ads cookie (web-app.ts).

export function createSupporterWeb(deps: { supporters: Pick<SupporterStore, "get">; codes: CodeDeps | null; now?: () => Date }): { route: WebRoute; meSection: (ctx: WebContext) => Promise<string> } {
  const now = deps.now ?? (() => new Date());
  const route: WebRoute = async (ctx, kit) => {
    if (ctx.request.path !== "/me/supporter" || ctx.request.method !== "POST" || !ctx.account) return null;
    if (!deps.codes) return kit.redirect(link("/me/", ctx.lang, { done: "code-off" }));
    const result = await redeemCode(deps.codes, ctx.account.discordUserId, ctx.form?.get("code") ?? "", now());
    return kit.redirect(link("/me/", ctx.lang, { done: result.ok ? "code-ok" : result.reason === "limited" ? "code-limited" : "code-bad" }) + "#supporter");
  };
  async function meSection(ctx: WebContext): Promise<string> {
    if (!ctx.account) return "";
    const { t, lang } = ctx;
    const row = await deps.supporters.get(ctx.account.discordUserId).catch(() => null);
    const active = isActiveSupporter(row, ctx.now);
    const when = (at: Date) => at.toLocaleDateString(lang === "fr" ? "fr-CA" : "en-CA", { timeZone: "UTC", dateStyle: "long" });
    const done = ctx.request.query.get("done");
    const notice = done === "code-ok" ? t("Thank you! Your code was redeemed.", "Merci ! Votre code a été utilisé.")
      : done === "code-bad" ? t("This code is invalid or already used.", "Ce code est invalide ou déjà utilisé.")
        : done === "code-limited" ? t("Too many tries. Try again in an hour.", "Trop d'essais. Réessayez dans une heure.")
          : done === "code-off" ? t("Supporter codes are not set up yet.", "Les codes de soutien ne sont pas encore activés.") : null;
    const status = active
      ? (row!.until ? t(`You are a supporter until ${when(row!.until)}: no ads on this website while you are signed in.`, `Vous soutenez Guilded jusqu'au ${when(row!.until)} : aucune publicité sur ce site quand vous êtes connecté.`)
        : t("You are a supporter: no ads on this website while you are signed in.", "Vous soutenez Guilded : aucune publicité sur ce site quand vous êtes connecté."))
      : t("Supporters see no ads on this website.", "Les membres qui soutiennent Guilded ne voient aucune publicité sur ce site.") + ` <a href="${link("/supporter/", lang)}">${t("How to become one", "Comment soutenir Guilded")}</a>`;
    return `<h2 id="supporter">${t("Supporter", "Soutien")}</h2>${notice ? `<p class="notice">${escapeHtml(notice)}</p>` : ""}<p>${status}</p>`
      + `<details class="me-fold"${done?.startsWith("code-") && done !== "code-ok" ? " open" : ""}><summary>${t("Redeem a supporter code", "Utiliser un code de soutien")}</summary><form method="post" action="/me/supporter"><input type="hidden" name="csrf" value="${escapeHtml(ctx.csrf ?? "")}"><input type="hidden" name="lang" value="${lang}">`
      + `<label for="supporter-code">${t("Redeem a supporter code", "Utiliser un code de soutien")}</label> <input id="supporter-code" name="code" maxlength="20" autocomplete="off" placeholder="GLD-XXXX-XXXX" required> `
      + `<button class="button" type="submit">${t("Redeem", "Utiliser")}</button></form></details>`;
  }
  return { route, meSection };
}
