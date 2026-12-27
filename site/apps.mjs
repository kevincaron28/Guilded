// "Our games and apps": a small block that points readers to the creator's other free apps (Kevin, 27 December 2026,
// ROADMAP.md "Earn from the website"). It goes on the home page, the guides and the articles only, never on a leaderboard or other page that
// shows game data: Blizzard's API terms (2.8) forbid using that data to promote our own products.
//
// TRASH_PULL_SIGNUPS_OPEN is the switch for Trash Pull's link. Keep it false until Trash Pull's Google Play listing takes
// sign-ups, so nobody is sent to a page they can't use; while it is false the card says "coming soon" and has no link.
// Set it to true (one line) and rebuild the site to turn the link on.
export const TRASH_PULL_SIGNUPS_OPEN = false;

export const APPS = [
  {
    id: "goldcandle",
    name: "GoldCandle",
    en: "WoW Forever auction house prices as charts, with price alerts on your phone.",
    fr: "Les prix de l’hôtel des ventes de WoW Forever en graphiques, avec des alertes de prix sur votre téléphone.",
    href: "https://play.google.com/store/apps/details?id=top.kcaron.goldline",
    cta: { en: "Get it on Google Play", fr: "L’obtenir sur Google Play" },
    live: true
  },
  {
    id: "trashpull",
    name: "Trash Pull",
    en: "A fast dungeon game for your phone: pull the trash, beat the bosses and team up with friends in co-op raids.",
    fr: "Un jeu de donjon rapide pour votre téléphone : tirez les monstres, battez les boss et faites équipe avec vos amis en raid coopératif.",
    href: "https://play.google.com/store/apps/details?id=top.kcaron.trashpull",
    cta: { en: "Sign up on Google Play", fr: "S’inscrire sur Google Play" },
    soon: { en: "Coming soon to Google Play", fr: "Bientôt sur Google Play" },
    live: TRASH_PULL_SIGNUPS_OPEN
  }
];

const esc = text => String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");

/**
 * The block's HTML. `mode` is "bilingual" (one page holds both languages and the language switch picks), "en" or "fr".
 * A card whose app isn't open yet shows its "soon" line and no link.
 */
export function appsBlock(mode = "bilingual") {
  const say = (en, fr) => mode === "bilingual" ? (en === fr ? esc(en) : `<span data-en="${esc(en)}" data-fr="${esc(fr)}">${esc(en)}</span>`) : esc(mode === "fr" ? fr : en);
  const cards = APPS.map(app => {
    const action = app.live
      ? `<a class="text-link" href="${esc(app.href)}" rel="noopener">${say(app.cta.en, app.cta.fr)} <span aria-hidden="true">→</span></a>`
      : `<p class="small apps-soon">${say(app.soon.en, app.soon.fr)}</p>`;
    return `<article data-app="${app.id}"><h3>${esc(app.name)}</h3><p>${say(app.en, app.fr)}</p>${action}</article>`;
  }).join("");
  return `<aside class="our-apps" aria-label="${mode === "fr" ? "Nos jeux et applis" : "Our games and apps"}"><p class="eyebrow">${say("FROM THE MAKER OF GUILDED", "DU CRÉATEUR DE GUILDED")}</p><h2>${say("Our games and apps", "Nos jeux et applis")}</h2><p class="small">${say("Free, made by the same person as Guilded. Not affiliated with Blizzard Entertainment.", "Gratuits, faits par la même personne que Guilded. Sans affiliation avec Blizzard Entertainment.")}</p><div class="apps-grid">${cards}</div></aside>`;
}

/** Pages that get the block: the guides and the articles (the home page adds it itself). Never a leaderboard page. */
export const showsApps = path => /^(?:guide|articles)\//.test(path);
