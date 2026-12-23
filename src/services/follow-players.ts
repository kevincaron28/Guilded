import { escapeHtml, link } from "./web-layout.js";
import type { WebContext, WebResponse, WebRoute } from "./web-app.js";

// Website pick WP11 (23 December 2026, from phone PR #1858): follow players on the website. A ★ button on a character page and on a
// player profile saves the character in this browser's localStorage only: nothing is sent to or kept on the server, and nothing
// works without the script (the button stays hidden). The Players page lists the followed characters, each with an unfollow
// button, and "Compare" opens the duel ladder's head to head with both players' dungeon ranks.
//
// The pages run under a strict Content-Security-Policy with no script at all; a page that shows a follow button allows one
// script, this file from the site itself (script-src 'self'), never an inline one.

export const FOLLOW_SCRIPT_PATH = "/players/follow.js";
export const FOLLOW_STORAGE_KEY = "guilded.web.follow";
export const MAX_FOLLOWED = 50;

// Plain ES5 so every browser runs it. Under node:vm (tests) there is no document: it only hands its helpers back.
export const FOLLOW_SCRIPT = `(function (root) {
  "use strict";
  var KEY = ${JSON.stringify(FOLLOW_STORAGE_KEY)}, MAX = ${MAX_FOLLOWED};
  var PATH = /^\\/(?!\\/)[A-Za-z0-9._~%!'()*\\/-]{0,300}$/;
  function clean(text, max) { return typeof text === "string" ? text.replace(/[\\u0000-\\u001f]/g, "").trim().slice(0, max) : ""; }
  function same(a, b) { return a.name.toLowerCase() === b.name.toLowerCase() && a.realm.toLowerCase() === b.realm.toLowerCase(); }
  function entry(raw) {
    if (!raw || typeof raw !== "object") return null;
    var name = clean(raw.name, 60), realm = clean(raw.realm, 60), href = clean(raw.href, 300);
    return name.length >= 2 && PATH.test(href) ? { name: name, realm: realm, href: href } : null;
  }
  function parse(text) {
    var list = [];
    try { var value = JSON.parse(text || "[]"); if (Object.prototype.toString.call(value) === "[object Array]") list = value; } catch (e) { list = []; }
    var out = [];
    for (var i = 0; i < list.length && out.length < MAX; i++) {
      var item = entry(list[i]);
      if (item && !out.some(function (seen) { return same(seen, item); })) out.push(item);
    }
    return out;
  }
  function has(list, item) { return list.some(function (seen) { return same(seen, item); }); }
  function toggle(list, item) {
    if (has(list, item)) return list.filter(function (seen) { return !same(seen, item); });
    return [item].concat(list).slice(0, MAX);
  }
  function compareHref(base, a, b, lang) {
    if (!PATH.test(base) || !a || !b) return null;
    return base + "?a=" + encodeURIComponent(a.name) + "&b=" + encodeURIComponent(b.name) + (lang === "fr" ? "&lang=fr" : "") + "#compare";
  }
  function pick(picked, name) {
    var key = name.toLowerCase(), out = picked.filter(function (p) { return p.toLowerCase() !== key; });
    return out.length < picked.length ? out : out.concat([name]).slice(-2);
  }
  var api = { parse: parse, toggle: toggle, has: has, compareHref: compareHref, pick: pick, entry: entry };
  var doc = root.document;
  if (!doc) { root.guildedFollow = api; return; }
  var lang = doc.documentElement.lang === "fr" ? "fr" : "en";
  function read() { try { return parse(root.localStorage.getItem(KEY)); } catch (e) { return []; } }
  function write(list) { try { root.localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { /* private mode: nothing kept */ } }
  function withLang(href) { return lang === "fr" ? href + "?lang=fr" : href; }
  function paint(button) {
    var item = entry({ name: button.getAttribute("data-name"), realm: button.getAttribute("data-realm") || "", href: button.getAttribute("data-href") });
    if (!item) return;
    var on = has(read(), item);
    button.textContent = on ? button.getAttribute("data-on") : button.getAttribute("data-off");
    button.setAttribute("aria-pressed", on ? "true" : "false");
    button.hidden = false;
  }
  var buttons = doc.querySelectorAll("button[data-follow]");
  for (var i = 0; i < buttons.length; i++) {
    (function (button) {
      paint(button);
      button.addEventListener("click", function () {
        var item = entry({ name: button.getAttribute("data-name"), realm: button.getAttribute("data-realm") || "", href: button.getAttribute("data-href") });
        if (!item) return;
        write(toggle(read(), item));
        paint(button);
      });
    })(buttons[i]);
  }
  var box = doc.getElementById("followed");
  if (!box) return;
  var picked = [];
  function el(tag, text, cls) { var node = doc.createElement(tag); if (text) node.textContent = text; if (cls) node.className = cls; return node; }
  function render() {
    var list = read(), words = function (name) { return box.getAttribute("data-" + name) || ""; };
    picked = picked.filter(function (name) { return list.some(function (item) { return item.name.toLowerCase() === name.toLowerCase(); }); });
    while (box.firstChild) box.removeChild(box.firstChild);
    box.hidden = false;
    box.appendChild(el("h2", words("title")));
    if (!list.length) { box.appendChild(el("p", words("empty"), "muted")); return; }
    var ul = el("ul", "", "followed-list");
    list.forEach(function (item) {
      var li = el("li"), a = el("a", item.name);
      a.href = withLang(item.href);
      li.appendChild(a);
      if (item.realm) li.appendChild(el("span", " · " + item.realm, "muted"));
      var label = el("label", "", "followed-pick"), box2 = el("input");
      box2.type = "checkbox";
      box2.checked = picked.some(function (name) { return name.toLowerCase() === item.name.toLowerCase(); });
      box2.addEventListener("change", function () { picked = pick(picked, item.name); render(); });
      label.appendChild(box2);
      label.appendChild(doc.createTextNode(" " + words("pick")));
      li.appendChild(label);
      var drop = el("button", "\\u2715", "link followed-drop");
      drop.type = "button";
      drop.setAttribute("aria-label", words("unfollow") + " " + item.name);
      drop.addEventListener("click", function () {
        if (!root.confirm || root.confirm(words("confirm") + " " + item.name)) { write(toggle(read(), item)); render(); }
      });
      li.appendChild(drop);
      ul.appendChild(li);
    });
    box.appendChild(ul);
    var chosen = picked.map(function (name) { return list.filter(function (item) { return item.name.toLowerCase() === name.toLowerCase(); })[0]; });
    var href = chosen.length === 2 ? compareHref(box.getAttribute("data-compare-href") || "", chosen[0], chosen[1], lang) : null;
    if (href) { var go = el("a", words("compare") + ": " + chosen[0].name + " / " + chosen[1].name, "button"); go.href = href; box.appendChild(el("p")).appendChild(go); }
    else if (list.length > 1) box.appendChild(el("p", words("hint"), "muted"));
  }
  render();
})(this);
`;

/** /players/follow.js: the script above, cached a day (it changes only with a bot update). */
export const followScriptRoute: WebRoute = async (ctx) => {
  if (ctx.request.path !== FOLLOW_SCRIPT_PATH) return null;
  if (!["GET", "HEAD"].includes(ctx.request.method)) return { status: 405, headers: { allow: "GET, HEAD" }, body: "" };
  return { status: 200, headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" }, body: ctx.request.method === "HEAD" ? "" : FOLLOW_SCRIPT };
};

/** Lets a page run the follow script: one external script from the site itself (no inline script), loaded at the end of the body. */
export function withFollowScript(response: WebResponse): WebResponse {
  if (typeof response.body !== "string" || (!response.body.includes("data-follow") && !response.body.includes('id="followed"'))) return response;
  const headers = { ...response.headers };
  const csp = headers["content-security-policy"];
  if (typeof csp === "string" && !/(?:^|;)\s*script-src\b/.test(csp)) headers["content-security-policy"] = `${csp}; script-src 'self'`;
  const tag = `<script src="${FOLLOW_SCRIPT_PATH}" defer></script>`;
  const body = response.body.includes("</body>") ? response.body.replace("</body>", `${tag}</body>`) : response.body + tag;
  return { ...response, headers, body };
}

/** The ★ button for one character. Hidden until the script shows it, so a visitor without scripts never sees a dead button. */
export function followButton(ctx: Pick<WebContext, "t" | "lang">, character: { name: string; realm: string | null; path: string }): string {
  const { t } = ctx;
  return `<button type="button" class="button follow-btn" data-follow="1" data-name="${escapeHtml(character.name.slice(0, 60))}" data-realm="${escapeHtml((character.realm ?? "").slice(0, 60))}"`
    + ` data-href="${escapeHtml(link(character.path, "en"))}" data-on="${escapeHtml(t("★ Following", "★ Suivi"))}" data-off="${escapeHtml(t("☆ Follow", "☆ Suivre"))}"`
    + ` aria-pressed="false" title="${escapeHtml(t("Saved in this browser only", "Enregistré dans ce navigateur seulement"))}" hidden>${t("☆ Follow", "☆ Suivre")}</button>`;
}

export const FOLLOW_CSS = `<style>.follow-btn{margin:0 0 0 12px;padding:4px 12px;font-size:14px;vertical-align:middle}.follow-btn[aria-pressed=true]{background:var(--gold);color:#111}
.followed-list{list-style:none;padding:0;margin:8px 0}.followed-list li{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line)}
.followed-list label.followed-pick{display:inline-flex;gap:6px;align-items:center;margin:0;font-size:13px}.followed-list .followed-drop{margin-left:auto}</style>`;

/** The Players page's "Players you follow" box: empty and hidden in the HTML, filled by the script from this browser's list. */
export function followedBox(ctx: Pick<WebContext, "t" | "lang">): string {
  const { t } = ctx;
  const words: Record<string, string> = {
    title: t("Players you follow", "Joueurs que vous suivez"),
    empty: t("No one yet. Press ☆ Follow on a character page or a player profile: the list stays in this browser only.", "Personne pour l'instant. Appuyez sur ☆ Suivre sur la page d'un personnage ou d'un joueur : la liste reste dans ce navigateur seulement."),
    pick: t("compare", "comparer"),
    hint: t("Tick two players to compare their dungeon ranks and duels.", "Cochez deux joueurs pour comparer leurs rangs en donjon et leurs duels."),
    compare: t("Compare", "Comparer"),
    unfollow: t("Unfollow", "Ne plus suivre"),
    confirm: t("Stop following", "Ne plus suivre")
  };
  return FOLLOW_CSS + `<section id="followed" hidden data-compare-href="${escapeHtml(link("/leaderboards/duels/", "en"))}"`
    + Object.entries(words).map(([key, value]) => ` data-${key}="${escapeHtml(value)}"`).join("") + `></section>`;
}
