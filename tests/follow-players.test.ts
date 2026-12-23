import { describe, expect, it } from "vitest";
import { runInNewContext } from "node:vm";
import { FOLLOW_SCRIPT, FOLLOW_SCRIPT_PATH, FOLLOW_STORAGE_KEY, followButton, followedBox, followScriptRoute, MAX_FOLLOWED, withFollowScript } from "../src/services/follow-players.js";
import type { WebContext, WebKit } from "../src/services/web-app.js";

// Website pick WP11 (23 December 2026): following players is kept in the browser only. The shipped script is run here as is:
// under node:vm without a document it hands back its helpers, and with a small fake page it paints the buttons and the list.

interface Api {
  parse(text: string | null): { name: string; realm: string; href: string }[];
  toggle(list: unknown[], item: unknown): { name: string; realm: string; href: string }[];
  has(list: unknown[], item: unknown): boolean;
  compareHref(base: string, a: unknown, b: unknown, lang: string): string | null;
  pick(picked: string[], name: string): string[];
}
// Answers are copied out of the script's own realm (plain JSON) so the comparisons below see ordinary arrays and objects.
const api = (() => {
  const ctx: { guildedFollow?: Api } = {};
  runInNewContext(FOLLOW_SCRIPT, ctx);
  const inner = ctx.guildedFollow!;
  const plain = <T>(value: T): T => value === undefined ? value : JSON.parse(JSON.stringify(value)) as T;
  return { parse: (text) => plain(inner.parse(text)), toggle: (list, item) => plain(inner.toggle(list, item)), has: (list, item) => inner.has(list, item),
    compareHref: (base, a, b, lang) => inner.compareHref(base, a, b, lang), pick: (picked, name) => plain(inner.pick(picked, name)) } satisfies Api;
})();
const kev = { name: "Kev Galemorne", realm: "Doomhowl", href: "/forever/leaderboards/character/Kev-Doomhowl" };
const amy = { name: "Amy", realm: "", href: "/forever/leaderboards/character/Amy" };
const t = (en: string) => en;
const ctx = (path: string) => ({ request: { method: "GET", path, query: new URLSearchParams(), headers: {} }, lang: "en", t } as unknown as WebContext);

class El {
  children: El[] = []; attrs: Record<string, string> = {}; listeners: Record<string, (() => void)[]> = {};
  hidden = false; textContent = ""; className = ""; href = ""; type = ""; checked = false;
  constructor(public tag: string) {}
  get firstChild(): El | null { return this.children[0] ?? null; }
  appendChild(child: El) { this.children.push(child); return child; }
  removeChild(child: El) { this.children = this.children.filter((c) => c !== child); return child; }
  getAttribute(name: string) { return name in this.attrs ? this.attrs[name]! : null; }
  setAttribute(name: string, value: string) { this.attrs[name] = String(value); }
  addEventListener(type: string, fn: () => void) { (this.listeners[type] ??= []).push(fn); }
  fire(type: string) { for (const fn of this.listeners[type] ?? []) fn(); }
  all(tag: string): El[] { return [...(this.tag === tag ? [this] : []), ...this.children.flatMap((c) => c.all(tag))]; }
  text(): string { return this.textContent + this.children.map((c) => c.text()).join(""); }
}
function page(stored: string | null, withBox: boolean) {
  const button = new El("button");
  Object.assign(button.attrs, { "data-follow": "1", "data-name": kev.name, "data-realm": kev.realm, "data-href": kev.href, "data-on": "★ Following", "data-off": "☆ Follow" });
  button.hidden = true;
  const box = new El("section");
  Object.assign(box.attrs, { "data-title": "Players you follow", "data-empty": "No one yet.", "data-pick": "compare", "data-compare": "Compare", "data-compare-href": "/forever/leaderboards/duels/", "data-hint": "Tick two", "data-unfollow": "Unfollow", "data-confirm": "Stop following" });
  box.hidden = true;
  const storage = new Map<string, string>(stored === null ? [] : [[FOLLOW_STORAGE_KEY, stored]]);
  const document = {
    documentElement: { lang: "en" },
    querySelectorAll: (selector: string) => selector === "button[data-follow]" ? [button] : [],
    getElementById: (id: string) => id === "followed" && withBox ? box : null,
    createElement: (tag: string) => new El(tag),
    createTextNode: (text: string) => Object.assign(new El("#text"), { textContent: text })
  };
  const window = { document, localStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => { storage.set(k, v); } }, confirm: () => true };
  runInNewContext(FOLLOW_SCRIPT, window);
  return { button, box, stored: () => JSON.parse(storage.get(FOLLOW_STORAGE_KEY) ?? "[]") as unknown[] };
}

describe("follow players (browser only)", () => {
  it("keeps a clean list: valid site paths only, each character once, at most the cap", () => {
    const raw = JSON.stringify([kev, { name: "x", href: "/a" }, { name: "Bad", href: "//evil.example" }, { name: "Js", href: "javascript:alert(1)" }, { ...kev, realm: "DOOMHOWL", href: "/b" }, 42]);
    expect(api.parse(raw)).toEqual([kev]);
    expect(api.parse("not json")).toEqual([]);
    expect(api.parse(null)).toEqual([]);
    const many = JSON.stringify(Array.from({ length: 80 }, (_, i) => ({ name: `Player${i}`, realm: "", href: `/p/${i}` })));
    expect(api.parse(many)).toHaveLength(MAX_FOLLOWED);
  });

  it("follows newest first and unfollows on a second press; any case is the same character", () => {
    let list = api.toggle([], kev);
    list = api.toggle(list, amy);
    expect(list.map((item) => item.name)).toEqual(["Amy", "Kev Galemorne"]);
    expect(api.has(list, { name: "kev galemorne", realm: "doomhowl" })).toBe(true);
    expect(api.toggle(list, { ...kev, name: "KEV GALEMORNE" }).map((item) => item.name)).toEqual(["Amy"]);
  });

  it("builds the compare address of the duel ladder, and picks at most two", () => {
    expect(api.compareHref("/forever/leaderboards/duels/", kev, amy, "fr")).toBe("/forever/leaderboards/duels/?a=Kev%20Galemorne&b=Amy&lang=fr#compare");
    expect(api.compareHref("//evil.example/", kev, amy, "en")).toBeNull();
    expect(api.pick(["A", "B"], "C")).toEqual(["B", "C"]);
    expect(api.pick(["A", "B"], "a")).toEqual(["B"]);
  });

  it("shows the hidden button, saves a press in this browser and paints it as followed", () => {
    const { button, stored } = page(null, false);
    expect(button.hidden).toBe(false);
    expect(button.textContent).toBe("☆ Follow");
    button.fire("click");
    expect(stored()).toEqual([kev]);
    expect(button.textContent).toBe("★ Following");
    expect(button.getAttribute("aria-pressed")).toBe("true");
    button.fire("click");
    expect(stored()).toEqual([]);
  });

  it("lists the followed players with an unfollow button, and links two picked players to the compare", () => {
    const { box, stored } = page(JSON.stringify([kev, amy]), true);
    expect(box.hidden).toBe(false);
    expect(box.text()).toContain("Players you follow");
    expect(box.all("a").map((a) => a.href)).toEqual([kev.href, amy.href]);
    expect(box.text()).toContain("Tick two");
    for (const input of box.all("input")) input.fire("change");
    const compare = box.all("a").find((a) => a.className === "button");
    expect(compare?.href).toBe("/forever/leaderboards/duels/?a=Kev%20Galemorne&b=Amy#compare");
    box.all("button").find((b) => b.className.includes("followed-drop"))!.fire("click");
    expect(stored()).toEqual([amy]);
    expect(box.all("a").find((a) => a.className === "button")).toBe(undefined);
  });

  it("says the list is empty when nothing is followed", () => {
    const { box } = page(null, true);
    expect(box.text()).toContain("No one yet.");
  });

  it("serves the script, and lets only pages with a follow button run it (one external script, no inline one)", async () => {
    const kit = {} as WebKit;
    const res = await followScriptRoute(ctx(FOLLOW_SCRIPT_PATH), kit);
    expect(res?.headers["content-type"]).toBe("text/javascript; charset=utf-8");
    expect(res?.body).toBe(FOLLOW_SCRIPT);
    expect(await followScriptRoute(ctx("/players/other.js"), kit)).toBeNull();
    const strict = "default-src 'none'; style-src 'unsafe-inline'";
    const plain = withFollowScript({ status: 200, headers: { "content-security-policy": strict }, body: "<body><p>hi</p></body>" });
    expect(plain.headers["content-security-policy"]).toBe(strict);
    expect(plain.body).not.toContain("<script");
    const button = followButton({ t, lang: "en" }, { name: "Kev <b>", realm: "Doomhowl", path: "/leaderboards/character/Kev-Doomhowl" });
    expect(button).toContain(" hidden>");
    expect(button).toContain("Kev &lt;b&gt;");
    const withButton = withFollowScript({ status: 200, headers: { "content-security-policy": strict }, body: `<body>${button}</body>` });
    expect(withButton.headers["content-security-policy"]).toBe(`${strict}; script-src 'self'`);
    expect(withButton.body).toContain(`<script src="${FOLLOW_SCRIPT_PATH}" defer></script></body>`);
    expect(withFollowScript({ status: 200, headers: { "content-security-policy": strict }, body: `<body>${followedBox({ t, lang: "en" })}</body>` }).body).toContain(FOLLOW_SCRIPT_PATH);
  });
});
