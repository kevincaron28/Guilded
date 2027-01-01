import { existsSync } from 'node:fs';
import { editionSection } from './nav.mjs';

// Guilded supports WoW Forever only (docs/plans/FOREVER_ONLY_REMOVAL.md). Release versions come from
// releases.json, never package.json.
export const WOW_EDITIONS = [
  {
    id: 'forever', name: 'WoW Forever', label: ['Forever', 'Forever'],
    family: ['GAME VERSION 1.60', 'VERSION DU JEU 1.60'],
    summary: ['The dedicated WoW Forever build.', 'La version dédiée à WoW Forever.'],
    folder: ['Follow the install guide for the right game folder. The beta used a different folder; use the one beside the Forever game you launch.', 'Suivez le guide d’installation pour le bon dossier de jeu. La bêta en utilisait un autre; prenez celui à côté du jeu Forever que vous lancez.'],
    detail: ['Guild standings, EP/GP, loot, crafting and dungeon recording for the Forever client, with free public dungeon leaderboards.', 'Classements, EP/GP, butin, artisanat et enregistrement des donjons pour le client Forever, avec des classements de donjons publics et gratuits.']
  }
];

const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const text = (en, fr) => `<span data-en="${escape(en)}" data-fr="${escape(fr)}">${escape(en)}</span>`;
const pair = ([en, fr]) => text(en, fr);
const pageHref = edition => `/editions/${edition.id}/`;
// Each edition's own section of the website (site/nav.mjs): its hub page and data pages.
const hubHref = edition => `/${editionSection(edition.id).slug}/`;

/** WoW Forever's card. hubs: link to its hub (the home page); otherwise to its download page. */
export function editionCards({ hubs = false } = {}) {
  return `<div class="edition-grid${hubs ? ' edition-chooser' : ''}">${WOW_EDITIONS.map(edition => {
    const featured = hubs && edition.id === 'forever';
    const action = hubs ? text('Leaderboard, guilds & download', 'Classement, guildes et téléchargement') : text('Addons & setup', 'Addons et installation');
    return `<a class="edition-card edition-${edition.id}${featured ? ' featured' : ''}" href="${hubs ? hubHref(edition) : pageHref(edition)}">${featured ? `<span class="edition-badge">${text('Live now', 'En ligne')}</span>` : ''}<span class="edition-family">${pair(edition.family)}</span><h3>${pair(edition.label)}</h3><p>${pair(edition.summary)}</p><span class="edition-card-action">${action} <span aria-hidden="true">→</span></span></a>`;
  }).join('')}</div>`;
}

// The download button serves the zip from this site (site/downloads, copied by scripts/build-site.mjs) when it is there,
// and falls back to the GitHub release otherwise.
function hostedZip(addon, version, editionId) {
  const name = `${addon}-v${version}-${editionId}.zip`;
  return existsSync(new URL(`./downloads/${name}`, import.meta.url)) ? `/downloads/${escape(name)}` : `https://github.com/kevincaron28/Guilded/releases/download/v${escape(version)}/${escape(name)}`;
}
// The addon downloads (its download page and its hub). Guilded Duels (docs/plans/GUILDED_DUELS_ADDON.md) is listed only once the
// release put its zip on this site (site/downloads), so the page never links a file that is not published yet.
const ADDON_DOWNLOADS = [
  { addon: 'Guilded', title: 'Guilded', key: 'guilded', label: ['Guild tools', 'Outils de guilde'], description: ['Standings, EP/GP, loot and crafting, with dungeon recording included.', 'Classements, EP/GP, butin et artisanat, avec enregistrement des donjons inclus.'] },
  { addon: 'GuildedDungeons', title: 'Guilded Dungeons', key: 'dungeons', label: ['Dungeons only', 'Donjons seulement'], description: ['The separate addon for players who only want dungeon tools. Install Guilded or Guilded Dungeons; both can coexist if you already use them.', 'L’addon séparé pour les joueurs qui veulent seulement les outils de donjons. Installez Guilded ou Guilded Dungeons; les deux peuvent coexister si vous les utilisez déjà.'] },
  { addon: 'GuildedDuels', title: 'Guilded Duels', key: 'duels', hostedOnly: true, label: ['Duels only', 'Duels seulement'], description: ['The separate addon for players who only want duels: results, a rating from 1000, head-to-head records and the end-of-duel card. Guilded already includes it.', 'L’addon séparé pour les joueurs qui veulent seulement les duels : résultats, cote qui part de 1000, bilans face à face et carte de fin de duel. Guilded l’inclut déjà.'] }
];
const hosted = (addon, version, editionId) => existsSync(new URL(`./downloads/${addon}-v${version}-${editionId}.zip`, import.meta.url));
function downloadCards(edition, version, curseforge) {
  const files = curseforge.version === version ? curseforge.editions?.[edition.id] : null;
  return ADDON_DOWNLOADS.filter(({ addon, hostedOnly }) => !hostedOnly || hosted(addon, version, edition.id)).map(({ addon, title, key, label, description }) => `<article class="edition-download"><p class="eyebrow">${pair(label)}</p><h3>${title} <small>${escape(version)}</small></h3><p>${pair(description)}</p><a class="button${addon !== 'Guilded' ? ' secondary' : ''}" href="${hostedZip(addon, version, edition.id)}">${text(`Download ${title} for ${edition.label[0]}`, `Télécharger ${title} pour ${edition.label[1]}`)} ↓</a>${files?.[key] ? `<p class="small"><a href="${escape(files[key])}">CurseForge · ${escape(version)} ↗</a></p>` : ''}<p class="small"><code>${addon}-v${escape(version)}-${edition.id}.zip</code> · <a href="https://github.com/kevincaron28/Guilded/releases/download/v${escape(version)}/${addon}-v${escape(version)}-${edition.id}.zip">${text('GitHub mirror', 'Miroir GitHub')}</a></p></article>`).join('');
}

// WoW Forever's launch calendar and checklists (the former /forever/ page, now in its hub).
const foreverLaunch = `<section aria-labelledby="dates-title"><h2 id="dates-title">${text('Key dates', 'Dates clés')}</h2><div class="table-wrap"><table><thead><tr><th>${text('When', 'Quand')}</th><th>${text('What happens', 'Ce qui se passe')}</th></tr></thead><tbody>`
  + `<tr><td><strong>${text('4 November 2026, 3 p.m. Pacific', '4 novembre 2026, 15 h (heure du Pacifique)')}</strong></td><td>${text('WoW Forever launched. Guilded’s dungeon Season 1 started at the same time.', 'Lancement de WoW Forever. La saison 1 des donjons de Guilded a commencé au même moment.')}</td></tr>`
  + `<tr><td><strong>${text('9 December 2026', '9 décembre 2026')}</strong></td><td>${text('The first raids opened: Barrow Deeps (10 players), Hyjal Summit (20) and Onyxia’s Lair (40). Guilded’s Season 2 started the same day.', 'Ouverture des premiers raids : Barrow Deeps (10 joueurs), Hyjal Summit (20) et Onyxia’s Lair (40). La saison 2 de Guilded a commencé le même jour.')}</td></tr></tbody></table></div>`
  + `<p><a class="text-link" href="/articles/forever-raids/">${text('What is in each raid', 'Ce que contient chaque raid')} →</a> <a class="text-link" href="/leaderboards/raids/">${text('Raid progress', 'Progression des raids')} →</a></p></section>`
  + `<section aria-labelledby="raids-title"><h2 id="raids-title">${text('Raiding with your guild: for officers', 'Raider avec votre guilde : pour les officiers')}</h2><ol>`
  + `<li>${text('Add the bot and run /setup start in your Discord, or stay addon-only if your guild prefers.', 'Ajoutez le bot et lancez /setup start dans votre Discord, ou restez avec l’addon seul si votre guilde le préfère.')} <a href="/guide/officers/">${text('Officer guide', 'Guide des officiers')}</a></li>`
  + `<li>${text('Create your raid cores for your 10- and 20-player teams with /core setup, and set GP prices with /core items.', 'Créez vos cores de raid pour vos équipes de 10 et 20 joueurs avec /core setup, et fixez les prix en GP avec /core items.')}</li>`
  + `<li>${text('Review the editable preset for the first raids on the Windows companion’s Raid prices page. Enabling it is an explicit officer choice; existing pools keep their rules.', 'Consultez le préréglage modifiable des premiers raids dans la page Prix de raid du compagnon Windows. Son activation exige un choix explicite d’un officier; les réserves existantes conservent leurs règles.')} <a href="/companion/">${text('Get the companion', 'Obtenir le compagnon')}</a> · <a href="/forever/leaderboards/">${text('Leaderboards', 'Classements')}</a></li>`
  + `<li>${text('Share the member install guide so everyone has the addon before raid night.', 'Partagez le guide d’installation des membres pour que tout le monde ait l’addon avant le soir de raid.')} <a href="/guide/install/">${text('Install guide', 'Guide d’installation')}</a></li>`
  + `<li>${text('Recruit: publish your guild page (/mod page create, then /mod page publish) and open recruitment with /mod recruit set.', 'Recrutez : publiez la page de votre guilde (/mod page create, puis /mod page publish) et ouvrez le recrutement avec /mod recruit set.')}</li></ol></section>`;

/** The WoW Forever hub page (/forever/): its leaderboard first, then its download, guilds and first steps. */
export function editionHubs(version, curseforge = {}) {
  return WOW_EDITIONS.map(edition => {
    const { slug } = editionSection(edition.id);
    const name = edition.label;
    const board = `/${slug}/leaderboards/`;
    const heading = `<div class="edition-heading edition-${edition.id}"><p class="eyebrow">${pair(edition.family)}</p><h1>${text(`Guilded for ${edition.name}`, `Guilded pour ${edition.name}`)}</h1><p class="lead">${pair(edition.summary)}</p><div class="actions"><a class="button" href="${board}">${text(`Open the ${name[0]} leaderboard`, `Ouvrir le classement ${name[1]}`)} →</a><a class="text-link" href="#download">${text(`Download for ${name[0]}`, `Télécharger pour ${name[1]}`)} ↓</a></div></div>`;
    // Filled in by site.js from the bot's public numbers for this edition (no player names).
    const live = `<section class="live-strip hub-board" aria-labelledby="board-title" data-live-summary="${board}summary.json"><div class="section-heading"><div><p class="eyebrow">${text('LEADERBOARD', 'CLASSEMENT')}</p><h2 id="board-title">${text(`${name[0]} dungeon leaderboard`, `Classement des donjons ${name[1]}`)}</h2></div><a class="text-link" href="${board}">${text('Full leaderboard', 'Classement complet')} →</a></div>`
      + `<div class="live-grid" data-live="numbers" hidden><p class="live-stat"><strong data-live="runs"></strong> ${text('rated dungeon runs this week', 'donjons classés cette semaine')}</p><p class="live-stat"><strong data-live="guilds"></strong> ${text('guilds on the leaderboards', 'guildes dans les classements')}</p><div class="live-runs"><h3>${text('Top runs this week', 'Meilleurs essais de la semaine')}</h3><ol data-live="top"></ol><p class="small" data-live="score-note">${text('The score compares a run with its dungeon’s target time: 200 is right on the target, 400 is the most.', 'Le score compare un essai au temps cible du donjon : 200 correspond à la cible, 400 est le maximum.')} <a href="/leaderboards/scoring/">${text('How scores work', 'Comment les scores sont calculés')}</a></p><p class="small" data-live="empty" hidden>${text('No rated run yet this week. Be the first on the board.', 'Aucun essai classé cette semaine. Soyez le premier au classement.')}</p></div></div>`
      + `<p class="path-links"><a href="${board}?period=week">${text('This week', 'Cette semaine')}</a><a href="${board}guilds/">${text('Guild rankings', 'Classement des guildes')}</a><a href="/${slug}/players/">${text('Players', 'Joueurs')}</a></p></section>`;
    const download = `<section id="download" class="edition-downloads" aria-labelledby="download-title"><h2 id="download-title">${text(`Download for ${name[0]}`, `Télécharger pour ${name[1]}`)}</h2><div class="edition-download-grid">${downloadCards(edition, version, curseforge)}</div><p><a href="${pageHref(edition)}">${text('Which game folder? Install steps for this version', 'Quel dossier de jeu ? Étapes d’installation pour cette version')} →</a></p></section>`;
    const community = `<section aria-labelledby="community-title"><h2 id="community-title">${text(`${name[0]} guilds and players`, `Guildes et joueurs ${name[1]}`)}</h2><div class="path-grid">`
      + `<article class="path-card"><h3>${text('Find a guild', 'Trouver une guilde')}</h3><p>${text('Guilds on this version with a public page, recruiting or not.', 'Les guildes de cette version avec une page publique, qu’elles recrutent ou non.')}</p><a class="text-link" href="/${slug}/recruitment/guilds/">${text('Browse guilds', 'Parcourir les guildes')} →</a></article>`
      + `<article class="path-card"><h3>${text('Recruitment board', 'Tableau de recrutement')}</h3><p>${text('Open raid spots and player cards for this version.', 'Places de raid ouvertes et fiches de joueurs pour cette version.')}</p><a class="text-link" href="/${slug}/recruitment/">${text('Open the board', 'Ouvrir le tableau')} →</a></article>`
      + `<article class="path-card"><h3>${text('Players', 'Joueurs')}</h3><p>${text('Public player profiles and their best runs.', 'Profils publics des joueurs et leurs meilleurs essais.')}</p><a class="text-link" href="/${slug}/players/">${text('See players', 'Voir les joueurs')} →</a></article></div></section>`;
    const start = `<section aria-labelledby="start-title"><h2 id="start-title">${text('Get on the board in three steps', 'Au classement en trois étapes')}</h2><ol>`
      + `<li>${text(`Install Guilded (or the lighter Guilded Dungeons) for ${name[0]}, in the folder beside the game you launch.`, `Installez Guilded (ou Guilded Dungeons, plus léger) pour ${name[1]}, dans le dossier à côté du jeu que vous lancez.`)}</li>`
      + `<li>${text('Play dungeons with your group. Runs are recorded in game, even without a connection.', 'Faites des donjons en groupe. Les essais sont enregistrés en jeu, même sans connexion.')}</li>`
      + `<li>${text('Sign in with Discord in the companion and sync after playing: your best runs count on this leaderboard.', 'Connectez-vous avec Discord dans le compagnon et synchronisez après avoir joué : vos meilleurs essais comptent dans ce classement.')} <a href="/companion/">${text('Get the companion', 'Obtenir le compagnon')}</a></li></ol>`
      + `<p>${text('Running a guild?', 'Vous gérez une guilde ?')} <a href="/guide/officers/">${text('Guide for officers', 'Guide des officiers')} →</a></p></section>`;
    const title = edition.id === 'forever' ? 'WoW Forever guild addon and dungeon leaderboard · Guilded' : `${edition.name} guild addon and dungeon leaderboard · Guilded`;
    const titleFr = edition.id === 'forever' ? 'Addon de guilde et classement des donjons WoW Forever · Guilded' : `Addon de guilde et classement des donjons ${edition.name} · Guilded`;
    return { gameEdition: edition.id, hub: true, path: `${slug}/`, title, titleFr, description: `The ${edition.name} section of Guilded: its dungeon leaderboard, guilds, recruitment and the free addon download.`, descriptionFr: `La section ${edition.name} de Guilded : son classement des donjons, ses guildes, son recrutement et l’addon gratuit.`, lang: 'en', bilingual: true, body: heading + live + download + (edition.id === 'forever' ? foreverLaunch : '') + community + start };
  });
}

export function editionPages(version, curseforge = {}) {
  const shared = `<section class="edition-shared" aria-labelledby="companion-title"><h2 id="companion-title">${text('One companion for your guild.', 'Un compagnon pour votre guilde.')}</h2><p>${text('Guilded works in game on its own. Add the optional Windows companion to sync with Discord and the website, with a separate connection for each guild.', 'Guilded fonctionne seul en jeu. Ajoutez le compagnon Windows facultatif pour synchroniser avec Discord et le site, avec une connexion par guilde.')}</p><div class="actions"><a class="button secondary" href="https://apps.microsoft.com/detail/9N680XX3QFL9">${text('Windows · Microsoft Store', 'Windows · Microsoft Store')} ↗</a><a class="text-link" href="/companion/">${text('Companion download page', 'Page de téléchargement du compagnon')} →</a></div><p><a href="/docs/HOSTED_PILOT.html">${text('Connect the Discord bot', 'Connecter le bot Discord')}</a> · <a href="/downloads/Guilded.Companion.Setup.exe">${text('Direct download (unsigned)', 'Téléchargement direct (non signé)')}</a></p></section>`;
  const pages = WOW_EDITIONS.map(edition => {
    const title = `Guilded for ${edition.name}`;
    const titleFr = `Guilded pour ${edition.name}`;
    const downloads = downloadCards(edition, version, curseforge);
    // Same downloads as /download/ and the hub: linked for its folder steps, but kept out of search (24 Dec 2026).
    return { gameEdition: edition.id, path: `editions/${edition.id}/`, noindex: true, title, titleFr, description: `Download Guilded and Guilded Dungeons for ${edition.name}, with matching setup instructions and optional companion sync.`, descriptionFr: `Téléchargez Guilded et Guilded Dungeons pour ${edition.name}, avec les instructions adaptées et le compagnon facultatif.`, lang: 'en', bilingual: true, body: `<div class="edition-heading edition-${edition.id}"><p class="eyebrow">${pair(edition.family)}</p><h1>${text(title, titleFr)}</h1><p class="lead">${pair(edition.detail)}</p><p><a href="${hubHref(edition)}">${text(`${edition.label[0]} leaderboard, guilds and recruitment`, `Classement, guildes et recrutement ${edition.label[1]}`)} →</a></p></div><section class="edition-downloads" aria-labelledby="download-title"><h2 id="download-title">${text('Download', 'Télécharger')}</h2><div class="edition-download-grid">${downloads}</div><p class="small">${text('Prefer CurseForge? Pick the WoW Forever file.', 'Vous préférez CurseForge ? Choisissez le fichier WoW Forever.')} <a href="https://www.curseforge.com/wow/addons/guilded">Guilded ↗</a> · <a href="https://www.curseforge.com/wow/addons/guilded-dungeons">Guilded Dungeons ↗</a></p></section><section aria-labelledby="install-title"><h2 id="install-title">${text('Install in the right game folder', 'Installer dans le bon dossier de jeu')}</h2><ol><li>${pair(edition.folder)}</li><li>${text('Close WoW, then follow the install guide. Keep your existing WTF/SavedVariables data when updating.', 'Fermez WoW, puis suivez le guide d’installation. Conservez les données WTF/SavedVariables lors d’une mise à jour.')} <a href="/guide/install/">${text('Install guide', 'Guide d’installation')}</a></li><li>${text('Open WoW Forever, enable the addon and enter the game. Open Guilded with /guilded or the gold minimap coin. Use /gdungeons for the separate dungeon addon.', 'Ouvrez WoW Forever, activez l’addon et entrez en jeu. Ouvrez Guilded avec /guilded ou la pièce dorée sur la minicarte. Utilisez /gdungeons pour l’addon de donjons séparé.')}</li></ol><p><a href="/docs/MEMBER_INSTALL.html">${text('Full installation & troubleshooting guide', 'Guide complet d’installation et de dépannage')} →</a></p></section>${shared}<aside class="note"><p>${text('Something not working? Tell us with /report bug in your Discord, or on our support server. Every report helps.', 'Quelque chose ne fonctionne pas ? Dites-le-nous avec /report bug dans votre Discord, ou sur notre serveur d’aide. Chaque signalement aide.')}</p><a href="https://discord.gg/YjzFwtP64V">${text('Support & bug reports', 'Aide et signalement de bugs')} ↗</a></aside>` };
  });
  return [{ path: 'editions/', title: 'Get the addon · Guilded', titleFr: 'Obtenir l’addon · Guilded', description: 'Find the Guilded addon build for WoW Forever.', descriptionFr: 'Trouvez Guilded pour WoW Forever.', lang: 'en', bilingual: true, body: `<p class="eyebrow">WORLD OF WARCRAFT</p><h1>${text('Get the Guilded addon', 'Obtenir l’addon Guilded')}</h1><p class="lead">${text('Guilded supports WoW Forever only. Download the addons and follow the setup guide.', 'Guilded prend en charge WoW Forever uniquement. Téléchargez les addons et suivez le guide d’installation.')}</p>${editionCards()}${shared}` }, ...pages];
}
