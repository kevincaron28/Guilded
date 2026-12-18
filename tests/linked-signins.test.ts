import { describe, expect, it } from "vitest";
import { createWebApp, type WebResponse } from "../src/services/web-app.js";
import { csrfToken, hashToken, SESSION_COOKIE, stateCookie } from "../src/services/web-auth.js";
import { createLinkedSignIns, linkedSignInConfig, memoryLinkedSignInStore, normalizeEmail, PENDING_COOKIE } from "../src/services/linked-signins.js";
import { memoryWebStore } from "./helpers/memory-web-store.js";

const NOW = new Date("2026-12-07T18:00:00Z");
const SITE = "https://guildedwow.com";
const SECRET = "s".repeat(40);
const auth = { clientId: "1", clientSecret: "x", siteUrl: SITE, sessionSecret: SECRET };

type Jar = Map<string, string>;
function remember(jar: Jar, response: WebResponse) {
  const raw = response.headers["set-cookie"];
  for (const line of Array.isArray(raw) ? raw : raw ? [raw] : []) {
    const [pair] = line.split(";");
    const index = pair!.indexOf("=");
    const name = pair!.slice(0, index), value = pair!.slice(index + 1);
    if (/Max-Age=0/i.test(line)) jar.delete(name); else jar.set(name, value);
  }
}
const cookieHeader = (jar: Jar) => [...jar].map(([name, value]) => `${name}=${value}`).join("; ");

function setup(options: { battleNet?: boolean; email?: boolean; profile?: { status: number; body?: unknown } } = {}) {
  const web = memoryWebStore().store;
  const linked = memoryLinkedSignInStore();
  const sent: { to: string; subject: string; text: string }[] = [];
  let bnetUser = { sub: "111", battletag: "Kev#1234" };
  let discordUser: { id: string; username: string; global_name: string | null } = { id: "123456789012345678", username: "kev", global_name: "Kev" };
  const fetcher = (async (input: string | URL) => {
    const url = String(input);
    if (url === "https://discord.com/api/v10/oauth2/token" || url === "https://oauth.battle.net/token") return new Response(JSON.stringify({ access_token: "tok" }), { status: 200 });
    if (url === "https://discord.com/api/v10/users/@me") return new Response(JSON.stringify(discordUser), { status: 200 });
    if (url === "https://oauth.battle.net/userinfo") return new Response(JSON.stringify(bnetUser), { status: 200 });
    if (url.startsWith("https://us.api.blizzard.com/profile/user/wow")) return new Response(JSON.stringify(options.profile?.body ?? {}), { status: options.profile?.status ?? 404 });
    throw new Error(`unexpected fetch ${url}`);
  }) as typeof fetch;
  const config = linkedSignInConfig(auth, {
    ...(options.battleNet === false ? {} : { BATTLENET_SIGNIN: "on", BATTLENET_CLIENT_ID: "bnet", BATTLENET_CLIENT_SECRET: "secret" }),
    ...(options.email === false ? {} : { RESEND_API_KEY: "re_test_key", SIGNIN_EMAIL_FROM: "Guilded <signin@guildedwow.com>" })
  })!;
  const signIns = createLinkedSignIns({ config, store: { ...linked.store, createSession: web.createSession }, fetch: fetcher, sendEmail: async (mail) => { sent.push(mail); } });
  const app = createWebApp({ store: web, auth, allows: () => true, postApplication: async () => null, now: () => NOW, fetch: fetcher, routes: [signIns.route], linkedSignIns: signIns });
  async function call(method: "GET" | "POST", target: string, jar: Jar, form?: Record<string, string>, origin: string | null = SITE): Promise<WebResponse> {
    const url = new URL(target, SITE);
    const body = form ? new URLSearchParams(form).toString() : undefined;
    const response = (await app.respond({ method, path: url.pathname, query: url.searchParams, ...(body ? { body } : {}),
      headers: { cookie: cookieHeader(jar), ...(form ? { "content-type": "application/x-www-form-urlencoded" } : {}), ...(origin && method === "POST" ? { origin } : {}) } }))!;
    remember(jar, response);
    return response;
  }
  async function discordSignIn(jar: Jar, returnPath = "/me/"): Promise<WebResponse> {
    jar.set("__Host-guilded_oauth", stateCookie(auth, "st", returnPath, NOW).split(";")[0]!.split("=").slice(1).join("="));
    return call("GET", "/auth/callback?state=st&code=abc", jar);
  }
  async function bnetSignIn(jar: Jar): Promise<WebResponse> {
    const start = await call("GET", "/auth/battlenet?return=%2Fme%2F", jar);
    const state = new URL(start.headers["location"] as string).searchParams.get("state")!;
    return call("GET", `/auth/battlenet/callback?state=${state}&code=xyz`, jar);
  }
  async function accountOf(jar: Jar) {
    const token = jar.get(SESSION_COOKIE);
    if (!token) return null;
    const raw = decodeURIComponent(token);
    return web.sessionAccount(hashToken(raw.slice(0, raw.lastIndexOf("."))), NOW);
  }
  return { app, call, discordSignIn, bnetSignIn, accountOf, linked, sent, web,
    setBnet: (user: typeof bnetUser) => { bnetUser = user; }, setDiscord: (user: typeof discordUser) => { discordUser = user; } };
}

const tokenFrom = (text: string) => new URL(/https:\S+/.exec(text)![0]).searchParams.get("token")!;
const csrfOf = (jar: Jar) => { const raw = decodeURIComponent(jar.get(SESSION_COOKIE)!); return csrfToken(SECRET, raw.slice(0, raw.lastIndexOf("."))); };

describe("linked sign-ins", () => {
  it("keeps the one-click Discord sign-in when nothing else is switched on", async () => {
    const t = setup({ battleNet: false, email: false });
    const response = await t.call("GET", "/auth/login", new Map());
    expect(response.status).toBe(302);
    expect(String(response.headers["location"])).toMatch(/^https:\/\/discord\.com\/oauth2\/authorize/);
  });

  it("shows the chooser, then remembers the last method on this browser", async () => {
    const t = setup();
    const jar: Jar = new Map();
    const chooser = await t.call("GET", "/auth/login?return=%2Fme%2F", jar);
    expect(chooser.status).toBe(200);
    expect(chooser.body).toContain("Sign in with Discord");
    expect(chooser.body).toContain("Sign in with Battle.net");
    expect(chooser.body).toContain('action="/auth/email"');
    // A browser signed in to the wrong Discord account can switch: switch=1 skips the chooser and Discord shows its account.
    expect(chooser.body).toContain("Use a different Discord account");
    const switching = await t.call("GET", "/auth/login?switch=1&return=%2Fme%2F", jar);
    expect(new URL(String(switching.headers["location"])).searchParams.get("prompt")).toBe("consent");
    await t.discordSignIn(jar);
    jar.delete(SESSION_COOKIE);
    const again = await t.call("GET", "/auth/login?return=%2Fme%2F", jar);
    expect(String(again.headers["location"])).toContain("with=discord");
    expect((await t.call("GET", "/auth/login?choose=1", jar)).status).toBe(200);
  });

  it("links a first-time Battle.net sign-in through one Discord sign-in, then signs in with Battle.net alone", async () => {
    const t = setup();
    const jar: Jar = new Map();
    const first = await t.bnetSignIn(jar);
    expect(first.body).toContain("One more step");
    expect(first.body).toContain("Kev#1234");
    expect(jar.has(PENDING_COOKIE)).toBe(true);
    expect(jar.has(SESSION_COOKIE)).toBe(false);
    await t.discordSignIn(jar);
    expect(jar.has(PENDING_COOKIE)).toBe(false);
    const account = await t.accountOf(jar);
    expect(account?.discordUserId).toBe("123456789012345678");
    expect(t.linked.bnet.get(account!.id)?.subject).toBe("111");

    const other: Jar = new Map();
    const second = await t.bnetSignIn(other);
    expect(second.status).toBe(302);
    expect(second.headers["location"]).toBe("/me/");
    expect((await t.accountOf(other))?.id).toBe(account!.id);
  });

  it("refuses a Battle.net account that already signs in to another Guilded account", async () => {
    const t = setup();
    const a: Jar = new Map();
    await t.discordSignIn(a);
    await t.bnetSignIn(a); // signed in: links
    expect(t.linked.bnet.size).toBe(1);
    t.setDiscord({ id: "223456789012345678", username: "other", global_name: null });
    const b: Jar = new Map();
    await t.discordSignIn(b);
    const taken = await t.bnetSignIn(b);
    expect(taken.status).toBe(409);
    expect(t.linked.bnet.size).toBe(1);
  });

  it("saves the WoW Forever characters when Blizzard lists them, and never fails the sign-in when it does not", async () => {
    const t = setup({ profile: { status: 200, body: { wow_accounts: [{ characters: [{ id: 9, name: "Aria", level: 42, realm: { id: 5, name: "Forever" } }] }] } } });
    const jar: Jar = new Map();
    await t.discordSignIn(jar);
    expect((await t.bnetSignIn(jar)).headers["location"]).toContain("/me/accounts");
    const account = await t.accountOf(jar);
    expect(t.linked.bnet.get(account!.id)?.characters.map(c => c.name)).toEqual(["Aria"]);
    const page = await t.call("GET", "/me/accounts", jar);
    expect(page.body).toContain("Aria");
    expect(page.body).toContain("Kev#1234");
    // Auto-confirm is asked with exactly what Blizzard listed (battlenet-confirm.ts does the matching).
    expect(t.linked.confirmCalls).toEqual([{ accountId: account!.id, names: ["Aria"] }]);
    // Each character shows its realm and whether it is linked (and confirmed) in a server.
    expect(page.body).toContain("Aria <span class=\"muted\">(Forever)</span></li>");
    t.linked.owned.set(account!.id, []);
    expect((await t.call("GET", "/me/accounts", jar)).body).toContain("(Forever)</span> · <span class=\"muted\">not linked in a server yet</span>");
    t.linked.owned.set(account!.id, [{ id: "c1", memberId: "m1", name: "Aria", realm: "", linkEvidence: "battlenet", confirmedAt: NOW }]);
    expect((await t.call("GET", "/me/accounts", jar)).body).toContain("<span class=\"muted\">confirmed</span>");
  });

  it("keeps the manual confirm when Blizzard lists no Forever characters, and says so after linking", async () => {
    const t = setup({ profile: { status: 404 } });
    const jar: Jar = new Map();
    await t.discordSignIn(jar);
    const linked = await t.bnetSignIn(jar);
    expect(String(linked.headers["location"])).toContain("done=battlenet");
    expect(String(linked.headers["location"])).not.toContain("listed=");
    expect(t.linked.confirmCalls).toEqual([]);
    const listedNone = await t.call("GET", "/me/accounts?done=battlenet&confirmed=0&listed=0", jar);
    expect(listedNone.body).toContain("confirm them in game as before");
    const confirmed = await t.call("GET", "/me/accounts?done=battlenet&confirmed=2&listed=3", jar);
    expect(confirmed.body).toContain("It confirmed 2 of your linked characters.");
  });

  it("signs in with a one-time email link, pressed (not just opened), once", async () => {
    const t = setup();
    // Signed out, same site: allowed without a session.
    const jar: Jar = new Map();
    const asked = await t.call("POST", "/auth/email", jar, { email: "Kev@Example.com", return: "/me/" });
    expect(asked.body).toContain("Check your inbox");
    expect(t.sent).toHaveLength(1);
    expect(t.sent[0]!.to).toBe("kev@example.com");
    const token = tokenFrom(t.sent[0]!.text);
    // Opening the link (a mail scanner) does not use it.
    expect((await t.call("GET", `/auth/email/verify?token=${token}`, jar)).body).toContain("Continue");
    const first = await t.call("POST", "/auth/email/verify", jar, { token, return: "/me/" });
    expect(first.body).toContain("One more step");
    await t.discordSignIn(jar);
    const account = await t.accountOf(jar);
    expect(t.linked.emails).toEqual([{ id: expect.any(String), accountId: account!.id, email: "kev@example.com" }]);
    // The used link is dead.
    expect((await t.call("POST", "/auth/email/verify", new Map(), { token })).status).toBe(410);
    // A new link now signs straight in.
    const phone: Jar = new Map();
    await t.call("POST", "/auth/email", phone, { email: "kev@example.com" });
    const signedIn = await t.call("POST", "/auth/email/verify", phone, { token: tokenFrom(t.sent[1]!.text), return: "/me/" });
    expect(signedIn.status).toBe(303);
    expect((await t.accountOf(phone))?.id).toBe(account!.id);
  });

  it("refuses an email form sent from another site, and limits links per address", async () => {
    const t = setup();
    expect((await t.call("POST", "/auth/email", new Map(), { email: "a@example.com" }, "https://evil.example")).status).toBe(401);
    expect(t.sent).toHaveLength(0);
    for (let i = 0; i < 3; i++) await t.call("POST", "/auth/email", new Map(), { email: "a@example.com" });
    expect((await t.call("POST", "/auth/email", new Map(), { email: "a@example.com" })).status).toBe(429);
    expect(t.sent).toHaveLength(3);
  });

  it("adds and removes sign-in methods from Linked sign-ins; Discord stays", async () => {
    const t = setup();
    const jar: Jar = new Map();
    await t.discordSignIn(jar);
    const csrf = csrfOf(jar);
    // Adding needs the session's form token.
    expect((await t.call("POST", "/auth/email", jar, { email: "kev@example.com" })).status).toBe(403);
    await t.call("POST", "/auth/email", jar, { email: "kev@example.com", csrf });
    const token = tokenFrom(t.sent[0]!.text);
    expect(t.sent[0]!.subject).toContain("Confirm");
    // The link only adds the address in the browser of the account that asked.
    expect((await t.call("POST", "/auth/email/verify", new Map(), { token })).status).toBe(403);
    await t.call("POST", "/auth/email", jar, { email: "kev@example.com", csrf });
    expect((await t.call("POST", "/auth/email/verify", jar, { token: tokenFrom(t.sent[1]!.text), csrf })).headers["location"]).toContain("done=email");
    const page = await t.call("GET", "/me/accounts", jar);
    expect(page.body).toContain("kev@example.com");
    expect(page.body).toContain("Always linked");
    expect(page.body).toContain("Link Battle.net");
    const id = t.linked.emails[0]!.id;
    await t.call("POST", "/me/accounts/remove", jar, { kind: "email", id, csrf });
    expect(t.linked.emails).toHaveLength(0);
  });

  it("checks addresses", () => {
    expect(normalizeEmail(" Kev@Example.COM ")).toBe("kev@example.com");
    for (const bad of ["kev", "kev@", "@x.com", "a@b", "a b@c.com", "a@-x.com", "a@x..com", "a@b@c.com"]) expect(normalizeEmail(bad), bad).toBeNull();
  });
});
