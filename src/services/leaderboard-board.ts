import { escapeHtml } from "./web-layout.js";

// The shape every ranking page shares (leaderboards upgrade 2, Kevin, 31 December 2026: "Build all five"): a slim header, one row of
// pickers with the other filters folded behind a button, then the ranking, with each score right beside its name. What explains the page
// goes under the list. No script: the pickers are <details> full of links, the filters a plain GET form. Pure: strings in, strings out.

type T = (en: string, fr: string) => string;
export type BoardArt = "dungeons" | "players" | "duels" | "guilds" | "pvp" | "raids";

export const BOARD_CSS = `<style>
.board-head{position:relative;overflow:hidden;margin:0 0 12px;padding:12px 16px 14px;border:1px solid var(--line);border-radius:12px;background:var(--panel)}.board-head h1{margin:2px 0 0;font-size:clamp(23px,3.4vw,32px);line-height:1.15}.board-head .facts{margin:4px 0 0;color:#d8dcd4;font-size:15px}.board-head>*{position:relative}.board-head .bh-art{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.5}.board-head .bh-shade{position:absolute;inset:0;background:linear-gradient(90deg,rgba(14,11,8,.94) 20%,rgba(14,11,8,.35))}
.board-bar{position:relative;z-index:5;display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}.pick>summary{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 12px;border:1px solid var(--line);border-radius:8px;background:var(--panel);cursor:pointer;font-size:15px;list-style:none;white-space:nowrap}.pick>summary::-webkit-details-marker{display:none}.pick>summary::after{content:"";width:6px;height:6px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:translateY(-2px) rotate(45deg)}.pick[open]>summary{border-color:var(--gold);color:var(--gold)}.pick.set>summary{border-color:var(--gold);background:var(--gold);color:#111}
.pick-menu{position:absolute;z-index:6;margin-top:6px;min-width:210px;max-height:60vh;overflow-y:auto;padding:6px;border:1px solid var(--line);border-radius:10px;background:#181c1a;box-shadow:0 18px 40px #0009}.pick-menu a{display:flex;align-items:center;min-height:44px;padding:0 12px;border-radius:6px;text-decoration:none;color:var(--text)}.pick-menu a:hover{background:#ffffff0d}.pick-menu a.on{color:var(--gold);font-weight:700}
.pick-panel{position:absolute;z-index:6;left:0;right:0;top:100%;margin-top:6px;padding:14px;border:1px solid var(--line);border-radius:10px;background:#181c1a;box-shadow:0 18px 40px #0009}
table.rank-list{font-size:15px}table.rank-list td{padding:9px 8px;vertical-align:middle}table.rank-list td:first-child,table.rank-list th:first-child{width:38px;white-space:nowrap}table.rank-list td.v,table.rank-list th.v{width:1%}.pick-panel .filters input,.pick-panel .filters select{height:44px}table.rank-list .sub{display:block;font-size:13px;line-height:1.45;font-weight:400;color:var(--muted)}table.rank-list .sub.m{display:none}table.rank-list td.v{font-size:20px;font-weight:700;white-space:nowrap}table.rank-list td.v .tag{font-size:13px;font-weight:400}table.rank-list td.v:not([class*="st-"]){color:var(--gold)}table.rank-list .best-runs a{white-space:nowrap}table.rank-list tr.art td:first-child{width:76px}table.rank-list tr.art .dthumb{margin:0}table.rank-list .skipped{color:#e8a94f}main h2.first{margin-top:18px}
@media(min-width:760px){table.rank-list th.v,table.rank-list td.v{padding-right:22px}}
@media(max-width:759px){.board-bar{gap:6px}.pick>summary{padding:0 9px;gap:6px;font-size:14px}.pick-menu{left:0;right:0;top:100%}table.rank-list td:first-child .arrow{display:block;min-width:0;font-size:11px;line-height:1.2}table.rank-list .x{display:none}table.rank-list .sub.m{display:block}table.rank-list td:first-child,table.rank-list th:first-child{padding-left:6px}}
.board-notes{margin-top:28px}</style>`;

/** The slim page header: the season (or section) in small caps, the page's one title, and its painting as a quiet background. */
export function boardHead(art: BoardArt | null, eyebrow: string, title: string): string {
  const picture = art ? `<img class="bh-art" src="/images/web/header-${art}-800.webp" srcset="/images/web/header-${art}-800.webp 800w, /images/web/header-${art}-1600.webp 1600w" sizes="(max-width:1100px) 100vw, 1100px" alt="" width="1600" height="360" loading="eager" decoding="async"><span class="bh-shade"></span>` : "";
  return `<header class="board-head">${picture}<p class="eyebrow">${eyebrow}</p><h1>${title}</h1></header>`;
}

export interface PickItem { label: string; href: string; on: boolean; nofollow?: boolean; /** What the closed picker says when this choice is on, when shorter than its label ("Role" for "All roles"). */ short?: string }
/** One picker ("Level 60 ▾"): the choice made is its label, the other choices are links under it. Nothing to pick shows nothing. */
export function pickMenu(what: string, items: readonly PickItem[], changed = false): string {
  if (items.length < 2) return "";
  const current = items.find((item) => item.on) ?? items[0]!;
  return `<details class="pick${changed ? " set" : ""}" name="board-pick"><summary aria-label="${escapeHtml(`${what}: ${current.label}`)}">${escapeHtml(current.short ?? current.label)}</summary><nav class="pick-menu" aria-label="${escapeHtml(what)}">`
    + items.map((item) => `<a href="${item.href}"${item === current ? ' class="on" aria-current="true"' : ""}${item.nofollow ? ' rel="nofollow"' : ""}>${escapeHtml(item.label)}</a>`).join("") + `</nav></details>`;
}
/** The "Filters" button: the page's filter form (or search) folded behind it, with how many are in use. */
export function filterFold(t: T, form: string, active = 0): string {
  return `<details class="pick${active ? " set" : ""}" name="board-pick"><summary>${t("Filters", "Filtres")}${active ? ` · ${active}` : ""}</summary><div class="pick-panel">${form}</div></details>`;
}
export const boardBar = (...parts: string[]): string => parts.some(Boolean) ? `<div class="board-bar">${parts.join("")}</div>` : "";

export interface RankRow {
  /** The place, already drawn (a medal, a number, a dash). */
  rank: string;
  /** The name (HTML, escaped), what stands under it, and a second line only a phone shows, for what its hidden columns say. */
  main: string; sub?: string; phone?: string;
  /** The number the list is ranked by, and an extra class for its colour. */
  value: string; valueClass?: string;
  /** The further columns: a wide screen only. */
  extra?: string[]; rowClass?: string;
}
/** The ranking itself: place, name, score, side by side at every width; the other columns only where there is room. */
export function rankList(heads: { /** The first column's heading, "#" when not given. */ first?: string; name: string; value: string; extra?: { label: string; num?: boolean }[] }, rows: readonly RankRow[]): string {
  const extra = heads.extra ?? [];
  const cell = (index: number) => `x${extra[index]?.num === false ? "" : " num"}`;
  return `<div class="table-wrap"><table class="rank-list"><thead><tr><th>${heads.first ?? "#"}</th><th>${heads.name}</th><th class="num v">${heads.value}</th>${extra.map((head, i) => `<th class="${cell(i)}">${head.label}</th>`).join("")}</tr></thead><tbody>`
    + rows.map((row) => `<tr${row.rowClass ? ` class="${row.rowClass}"` : ""}><td>${row.rank}</td><td class="wrap">${row.main}${row.sub ? `<span class="sub">${row.sub}</span>` : ""}${row.phone ? `<span class="sub m">${row.phone}</span>` : ""}</td><td class="num v${row.valueClass ? ` ${row.valueClass}` : ""}">${row.value}</td>`
      + (row.extra ?? []).map((value, i) => `<td class="${cell(i)}${extra[i]?.num === false ? " wrap" : ""}">${value}</td>`).join("") + `</tr>`).join("")
    + `</tbody></table></div>`;
}

/**
 * The level range a board opens on: the one asked for, else level 60 as soon as somebody is ranked there, else the range with the most
 * ranked rows (a season's first days), else the first. `ranked` counts the rows of a range.
 */
export function openBracket<B extends { key: string; max: number }>(brackets: readonly B[], asked: string | null | undefined, ranked: (key: string) => number): B | null {
  const wanted = brackets.find((bracket) => bracket.key === asked);
  if (wanted) return wanted;
  const cap = brackets.find((bracket) => bracket.max === 60 && bracket.key === "60");
  if (cap && ranked(cap.key) > 0) return cap;
  return brackets.reduce<B | null>((best, bracket) => !best || ranked(bracket.key) > ranked(best.key) ? bracket : best, null);
}
