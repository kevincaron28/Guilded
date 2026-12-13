import { localizedHref } from "../../site/nav.mjs";
import type { WebContext } from "./web-app.js";

// Marketing plan step 10 (12 December 2026): character, guild and raid pages show a short call to action near the top,
// right under the page title. It is plain server-rendered HTML with a fixed height, so it never shifts the page and it
// is no ad. The fuller "how to" blocks further down each page stay as they are.
export function joinStrip(ctx: Pick<WebContext, "t" | "lang">): string {
  const { t, lang } = ctx;
  return `<aside class="join-strip"><p><strong>${t("Get your guild on this board", "Mettez votre guilde sur ce classement")}</strong> `
    + `<span class="muted">${t("A free addon and Discord bot for your guild's dungeon runs, duels and raid kills.", "Un addon et un bot Discord gratuits pour les essais, les duels et les boss tués de votre guilde.")}</span></p>`
    + `<a class="button" href="${localizedHref("/download/", lang)}">${t("Download Guilded", "Télécharger Guilded")}</a></aside>`;
}
