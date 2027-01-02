import type { RouteTimes, NextStep } from "./score-times.js";
import { formatDuration } from "./dungeon-rules.js";
import { SCORE_MAX } from "./score-explain.js";
import { CROWN_PLACES, TITLES, nextTitle, titleDef, titleGoals, titleName, type PlayerTitle, type TitleDef, type TitleKey } from "./season-titles.js";
import { escapeHtml } from "./web-layout.js";

// How the season titles look on the website (season-titles.ts), and the two answers to "how do I get a higher score?" (score-times.ts):
// each dungeon's times and a run's next step. Pure: values in, HTML out. The badges are the painted frames and emblems the achievements use.

type T = (en: string, fr: string) => string;
type Lang = "en" | "fr";

/** The colours are the score tiers' own (site/design-tokens.css). */
export const TITLE_CSS = `<style>.tt-bronze{--tt:#d49a62}.tt-silver{--tt:#cfd5da}.tt-gold{--tt:#f0c85a}.tt-epic{--tt:#c58cff}.tt-legendary{--tt:#ff9a4d}
.tt-badge{position:relative;display:inline-block;flex:none;line-height:0;vertical-align:middle}.tt-badge img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}.tt-badge .em{inset:20%;width:60%;height:60%}a.char+.tt-badge{margin-left:6px}
.tt-name{color:var(--tt);font-weight:700}
.ptitle{display:flex;gap:14px;align-items:center;margin:0 0 14px;padding:14px 16px;border:1px solid var(--line);border-left:4px solid var(--tt,var(--line));border-radius:12px;background:var(--panel)}.ptitle>div{flex:1;min-width:0}.ptitle p{margin:0}.ptitle .tt-name{display:block;font-size:24px;line-height:1.2}.ptitle .eyebrow{margin:0 0 2px}.ptitle .off{filter:grayscale(1);opacity:.55}
.tt-bar{display:block;height:6px;margin:8px 0 6px;border-radius:3px;background:linear-gradient(90deg,var(--tt) var(--w),rgba(128,128,128,.25) var(--w))}
.tt-past{display:flex;flex-wrap:wrap;gap:8px;list-style:none;margin:0 0 14px;padding:0}.tt-past li{display:inline-flex;align-items:center;gap:8px;padding:4px 12px 4px 6px;border:1px solid var(--line);border-radius:999px;background:var(--panel);font-size:14px}
.tt-list{list-style:none;max-width:560px;margin:0 0 14px;padding:0}.tt-list li{display:flex;gap:12px;align-items:center;padding:10px 0;border-top:1px solid var(--line)}.tt-list li>span:last-child{min-width:0}.tt-list .muted{display:block;font-size:15px}
.hs{margin:0 0 16px;padding:12px 14px;border:1px solid var(--line);border-radius:12px;background:var(--panel)}.hs h2{margin:0 0 2px;font-size:19px}.hs p{margin:0;font-size:14px}.hs ol{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;list-style:none;margin:10px 0;padding:0}.hs li{min-width:0;padding:7px 2px;border-radius:8px;background:rgba(128,128,128,.13);text-align:center;font-variant-numeric:tabular-nums}.hs li b{display:block;color:var(--gold);font-size:18px;line-height:1.2}.hs li span{font-size:15px}
.next-step{padding:10px 12px;border-left:3px solid var(--gold);border-radius:0 8px 8px 0;background:rgba(232,196,124,.08)}</style>`;

/** The painted badge of a title at `size` pixels. `label` is what a screen reader says and a mouse shows; empty when the name stands beside it. */
export function titleBadge(def: TitleDef, size: number, label = "", off = false): string {
  const pixels = size > 64 ? 256 : 128;
  const image = (src: string, cls = "") => `<img${cls} src="${src}" alt="" loading="lazy" decoding="async">`;
  // The crown is a painting of its own, without a frame.
  const art = def.emblem ? image(`/badge-art/frames/${def.tier}-${pixels}.webp`) + image(`/badge-art/emblems/${def.emblem}-${pixels}.webp`, ' class="em"') : image("/podium-art/crown.webp");
  return `<span class="tt-badge${off ? " off" : ""}" style="width:${size}px;height:${size}px"${label ? ` role="img" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"` : ' aria-hidden="true"'}>${art}</span>`;
}
/** The small badge beside a name in a list; nothing without a title. */
export function titleMark(key: TitleKey | null, lang: Lang): string {
  const def = key && titleDef(key);
  return def ? ` ${titleBadge(def, 26, titleName(def, lang))}` : "";
}

const number = (value: number, lang: Lang) => String(value).replace(/\B(?=(\d{3})+$)/g, lang === "fr" ? " " : ",");

/** The title on a player's page: the one held in this level range, and what the next one needs. Empty for a range without titles. */
export function titlePanel(t: T, lang: Lang, view: { title: TitleKey | null; bracket: string; points: number; /** The level range in words. */ range: string }): string {
  if (!titleGoals(view.bracket).length) return "";
  const held = view.title ? titleDef(view.title)! : null;
  const next = nextTitle(view.bracket, view.points, view.title), nextDef = next && titleDef(next.title)!;
  const shown = held ?? nextDef!;
  const gap = next ? next.points - view.points : 0;
  const step = next && nextDef
    ? `<span class="tt-bar tt-${nextDef.tier}" style="--w:${Math.max(0, Math.min(100, Math.round(100 * view.points / next.points)))}%"></span><p>${t(`<b>${escapeHtml(nextDef.en)}</b> at ${number(next.points, lang)}: ${number(gap, lang)} more ${gap === 1 ? "point" : "points"}.`, `<b>${escapeHtml(nextDef.fr)}</b> à ${number(next.points, lang)} : encore ${number(gap, lang)} ${gap === 1 ? "point" : "points"}.`)}</p>`
    : `<p class="muted">${view.bracket === "60" ? t(`The highest title of the season. The top ${CROWN_PLACES} at its end also get the ${TITLES.at(-1)!.en}.`, `Le plus haut titre de la saison. Les ${CROWN_PLACES} premiers à la fin reçoivent aussi la ${TITLES.at(-1)!.fr}.`)
      : t("The highest title of this level range.", "Le plus haut titre de cette tranche de niveaux.")}</p>`;
  return `<section class="ptitle${held ? ` tt-${held.tier}` : ""}">${titleBadge(shown, 76, "", !held)}<div><p class="eyebrow">${t("Season title", "Titre de saison")} · ${escapeHtml(view.range)}</p>`
    + `<span class="tt-name">${held ? escapeHtml(titleName(held, lang)) : `<span class="muted">${t("No title yet", "Pas encore de titre")}</span>`}</span>${step}</div></section>`;
}

/** The titles of the seasons gone by: "Timetamer, Season 3", with the level range when it is not 60 and the place of a crown. */
export function pastTitles(t: T, lang: Lang, titles: readonly PlayerTitle[], rangeName: (bracket: string) => string): string {
  if (!titles.length) return "";
  return `<ul class="tt-past" aria-label="${t("Titles of earlier seasons", "Titres des saisons passées")}">${titles.map((row) => {
    const def = titleDef(row.title)!;
    const more = [row.place ? t(`place ${row.place}`, `${row.place}${row.place === 1 ? "re" : "e"} place`) : "", row.bracket === "60" ? "" : rangeName(row.bracket)].filter(Boolean).map((text) => `, ${escapeHtml(text)}`).join("");
    return `<li class="tt-${def.tier}">${titleBadge(def, 30)}<span><span class="tt-name">${escapeHtml(titleName(def, lang))}</span>, ${t("Season", "Saison")} ${row.season}${more}</span></li>`;
  }).join("")}</ul>`;
}

/** "How titles work" on the scoring page: each title with its goal in every level range, ranges with the same goal together. */
export function titleGuide(t: T, lang: Lang, brackets: readonly string[]): string {
  const ranges = [...brackets].filter((bracket) => titleGoals(bracket).length).sort((a, b) => parseInt(b, 10) - parseInt(a, 10));
  const levels = (keys: string[]) => keys.map((key) => key.replace("-", "–")).reverse().join(t(" and ", " et "));
  const goals = (def: TitleDef) => {
    const byPoints = new Map<number, string[]>();
    for (const bracket of ranges) { const points = titleGoals(bracket).find((goal) => goal.title === def.key)?.points; if (points) byPoints.set(points, [...byPoints.get(points) ?? [], bracket]); }
    if (byPoints.size === 1 && [...byPoints.values()][0]!.length > 1) return number([...byPoints.keys()][0]!, lang) + t(" in every level range", " dans chaque tranche de niveaux");
    return [...byPoints].map(([points, keys]) => t(`${keys.length === 1 && keys[0] === "60" ? "level" : "levels"} ${levels(keys)}: <b>${number(points, lang)}</b>`, `${keys.length === 1 && keys[0] === "60" ? "niveau" : "niveaux"} ${levels(keys)} : <b>${number(points, lang)}</b>`)).join(" · ");
  };
  return `<h2 id="titles">${t("Season titles", "Titres de saison")}</h2><p>${t("Reach a season score and the title is yours for the whole season. It stays on your page afterwards, and the next season starts from zero.", "Atteins un score de saison et le titre est à toi pour toute la saison. Il reste ensuite sur ta page, et la saison suivante repart de zéro.")}</p>`
    + `<ul class="tt-list">${TITLES.map((def) => `<li class="tt-${def.tier}">${titleBadge(def, 52)}<span><span class="tt-name">${escapeHtml(titleName(def, lang))}</span><span class="muted">${def.key === "crown" ? t(`The top ${CROWN_PLACES} of level 60 when the season ends`, `Les ${CROWN_PLACES} premiers du niveau 60 à la fin de la saison`) : goals(def)}</span></span></li>`).join("")}</ul>`
    + `<p class="muted">${t("Nobody else's runs can take a title away, and neither can a change of rules. Only a run removed as fake can.", "Les essais des autres ne peuvent pas t'enlever un titre, et un changement de règles non plus. Seul un essai retiré parce qu'il est faux le peut.")}</p>`;
}

/** "How do I get a higher score?" on a dungeon's page: the time each score needs, right above its ranking. `wings`: pick one first. */
export function higherScore(t: T, times: RouteTimes | null, wings: boolean, more: string): string {
  const head = `<section class="hs" id="higher-score"><h2>${t("How do I get a higher score?", "Comment avoir un meilleur score?")}</h2>`;
  if (!times) return wings ? `${head}<p class="muted">${t("Pick a wing above to see the time each score needs.", "Choisis une aile ci-dessus pour voir le temps qu'il faut pour chaque score.")} ${more}</p></section>` : "";
  const levels = times.min === times.max ? t(`at level ${times.max}`, `au niveau ${times.max}`) : t(`at levels ${times.min} to ${times.max}`, `aux niveaux ${times.min} à ${times.max}`);
  const checked = times.times.find((row) => row.review);
  return `${head}<p class="muted">${t(`Finish in this time or faster, ${levels} with every required boss killed:`, `Termine dans ce temps ou plus vite, ${levels} avec tous les boss requis tués :`)}</p>`
    + `<ol>${times.times.map((row) => `<li><b>${row.points}</b><span>${formatDuration(row.seconds)}</span></li>`).join("")}</ol>`
    + `<p class="muted">${times.estimate ? `${t("These times are estimates until more groups have finished it.", "Ces temps sont des estimations tant que peu de groupes l'ont terminé.")} ` : ""}`
    + `${checked ? `${t(`A run worth ${checked.points}${checked.points < SCORE_MAX ? " or more" : ""} is so fast that somebody checks it before it counts.`, `Un essai à ${checked.points}${checked.points < SCORE_MAX ? " ou plus" : ""} est si rapide que quelqu'un le vérifie avant qu'il compte.`)} ` : ""}${more}</p></section>`;
}

/** A run's next step in words: "Next step: 250." and "Finish 2:10 faster, in 36:00..."; null when there is none to give. */
export function nextStepWords(t: T, points: number, step: NextStep | null): { lead: string; text: string } | null {
  if (points >= SCORE_MAX) return { lead: t("400 is the highest score there is.", "400 est le plus haut score possible."), text: "" };
  if (!step) return null;
  const [faster, time] = [formatDuration(step.fasterBy), formatDuration(step.seconds)];
  return { lead: t(`Next step: ${step.points}.`, `Prochaine étape : ${step.points}.`),
    text: t(`Finish ${faster} faster, in ${time}, with the same levels and bosses.`, `Termine ${faster} plus vite, en ${time}, avec les mêmes niveaux et les mêmes boss.`)
      + (step.review ? t(" A run that fast is checked before it counts.", " Un essai aussi rapide est vérifié avant de compter.") : "") };
}
export function nextStepLine(t: T, points: number, step: NextStep | null): string {
  const words = nextStepWords(t, points, step);
  return words ? `<p class="next-step"><b>${words.lead}</b>${words.text ? ` ${words.text}` : ""}</p>` : "";
}

/** The titles for the phone app: each with its goal in every level range (boards.json and scoring.json). */
export const appTitle = (key: TitleKey | null, lang: Lang) => { const def = key && titleDef(key); return def ? { key: def.key, name: titleName(def, lang) } : null; };
export const appTitleGoals = (lang: Lang, brackets: readonly { key: string; name: string }[]) => TITLES.map((def) => ({
  key: def.key, name: titleName(def, lang), goals: brackets.flatMap((b) => titleGoals(b.key).filter((goal) => goal.title === def.key).map((goal) => ({ bracket: b.name, points: goal.points })))
}));
