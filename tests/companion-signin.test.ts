import { afterEach, describe, expect, it, vi } from "vitest";
import { companionSignInRoute, defaultDeviceName, confirmCode, createCompanionSignIn, phoneReturnUrl } from "../src/services/companion-signin.js";
import { createRequire } from "node:module";
import { createWebApp, type WebRequest, type WebResponse } from "../src/services/web-app.js";
import { startSignIn, waitForSignIn, leaveServer } from "../companion/engine.mjs";
import { memoryWebStore } from "./helpers/memory-web-store.js";

const SITE = "https://guilded.kcaron.top";
const NOW = new Date("2026-11-10T20:00:00Z");

const { startSignInLoopback } = createRequire(import.meta.url)("../companion-app/sign-in-loopback.cjs") as { startSignInLoopback: (options?: { onProof?: (proof: string) => void }) => { ready: Promise<number>; proof: () => string | undefined; close: () => void } };

afterEach(() => { vi.unstubAllGlobals(); });

describe("companion sign-in requests", () => {
  it("hands the grant out once, after approval, and expires after 20 minutes", async () => {
    let now = NOW.getTime();
    const signIn = createCompanionSignIn({ now: () => now });
    const started = signIn.start()!;
    expect(started.confirm).toMatch(/^[A-HJ-NP-Z2-9]{3}-[A-HJ-NP-Z2-9]{3}$/);
    expect(await signIn.poll(started.requestId)).toBe("pending");
    expect(await signIn.poll("x".repeat(43))).toBe("expired");
    expect(signIn.confirmFor(started.requestId)).toBe(started.confirm);
    const grant = { companionCredential: "c".repeat(43), guildDiscordId: "111" };
    expect(signIn.approve(started.requestId, grant)).toBe(true);
    expect(signIn.approve(started.requestId, { companionCredential: "d".repeat(43), personal: true })).toBe(false);
    expect(signIn.confirmFor(started.requestId)).toBeNull();
    expect(await signIn.poll(started.requestId)).toEqual(grant);
    expect(await signIn.poll(started.requestId)).toBe("expired");
    const late = signIn.start()!;
    // 20 minutes: long enough to join the guild's Discord in between (8.5 fresh-PC test).
    now += 15 * 60_000;
    expect(await signIn.poll(late.requestId)).toBe("pending");
    now += 5 * 60_000 + 1;
    expect(await signIn.poll(late.requestId)).toBe("expired");
    expect(signIn.approve(late.requestId, grant)).toBe(false);
  });

  it("reads codes without look-alike letters", () => {
    expect(confirmCode(Buffer.from([0, 1, 2, 3, 4, 5]))).toBe("ABC-DEF");
    expect(confirmCode(Buffer.from([31, 31, 31, 31, 31, 31]))).toBe("999-999");
  });
  it("accepts only the displayed code format and expires after five failed attempts", async () => {
    const signIn = createCompanionSignIn();
    const started = signIn.start()!;
    expect(signIn.verifyConfirm(started.requestId, started.confirm.toLowerCase().replace("-", ""))).toBe(true);
    for (const code of ["", null, started.confirm + "!", started.confirm.repeat(1000), "---"]) {
      expect(signIn.verifyConfirm(started.requestId, code)).toBe(false);
    }
    expect(signIn.verifyConfirm(started.requestId, started.confirm)).toBe(false);
    expect(await signIn.poll(started.requestId)).toBe("expired");
  });
});

describe("/me/companion", () => {
  function setup(servers: { discordId: string; name: string; wowGuildId?: string }[] = [{ discordId: "111", name: "Quebec Gold" }], beforeIssue = async () => {}, knowsGuild?: (server: { discordId: string; wowGuildId?: string }, key: string) => Promise<boolean>, isOfficer?: (server: { discordId: string; wowGuildId?: string }) => Promise<boolean>) {
    const signIn = createCompanionSignIn({ now: () => NOW.getTime() });
    const issued: string[] = [];
    const route = companionSignInRoute({
      signIn,
      servers: async () => servers,
      ...(knowsGuild ? { knowsGuild } : {}),
      ...(isOfficer ? { isOfficer: async (_account: unknown, server: { discordId: string; wowGuildId?: string }) => isOfficer(server) } : {}),
      issueGuild: async (account, guildDiscordId) => { await beforeIssue(); issued.push(`${account.discordUserId}@${guildDiscordId}`); return "g".repeat(43); },
      issuePersonal: async (accountId) => { issued.push(`personal:${accountId}`); return "p".repeat(43); }
    });
    const app = createWebApp({
      store: memoryWebStore().store, auth: { clientId: "1", clientSecret: "x", siteUrl: SITE, sessionSecret: "s".repeat(40) }, allows: () => true, postApplication: async () => null,
      routes: [route], now: () => NOW,
      fetch: (async (url: string) => String(url).endsWith("/token") ? Response.json({ access_token: "t" }) : Response.json({ id: "222222222222222222", username: "kev" })) as unknown as typeof fetch
    });
    const request = (method: string, target: string, headers: WebRequest["headers"] = {}, body?: string) => {
      const url = new URL(target, SITE);
      return app.respond({ method, path: url.pathname, query: url.searchParams, headers, ...(body !== undefined ? { body } : {}) }) as Promise<WebResponse>;
    };
    async function signedIn(returnPath: string) {
      const login = await request("GET", `/auth/login?return=${encodeURIComponent(returnPath)}`);
      const state = new URL(String(login.headers["location"])).searchParams.get("state");
      const callback = await request("GET", `/auth/callback?code=c&state=${state}`, { cookie: String((login.headers["set-cookie"] as string[])[0]).split(";")[0] });
      const cookie = (callback.headers["set-cookie"] as string[]).find((c) => c.startsWith("__Host-guilded_session="))!.split(";")[0]!;
      return { cookie, location: String(callback.headers["location"]) };
    }
    return { signIn, request, signedIn, issued };
  }

  it("sends a request from the Windows app straight to Discord sign-in, with no extra click", async () => {
    const { signIn, request } = setup();
    const started = signIn.start({ loopback: 50123 })!;
    const page = await request("GET", `/me/companion?request=${started.requestId}&lang=fr`);
    expect(page.status).toBe(302);
    const location = new URL(String(page.headers["location"]), SITE);
    expect(location.pathname).toBe("/auth/login");
    expect(location.searchParams.get("return")).toBe(`/me/companion?request=${encodeURIComponent(started.requestId)}&lang=fr`);
    const expired = await request("GET", "/me/companion?request=" + "x".repeat(43) + "&lang=fr");
    expect(expired.status).toBe(410);
    expect(expired.body).toContain("il ouvre lui-même une nouvelle page de connexion");
  });

  it("Not you? Switch: signs in again through Discord's account screen, even with a website session", async () => {
    const { signIn, request, signedIn } = setup();
    const started = signIn.start({ loopback: 50123 })!;
    const back = `/me/companion?request=${encodeURIComponent(started.requestId)}&lang=en`;
    const { cookie } = await signedIn(back);
    const page = await request("GET", `/me/companion?request=${started.requestId}&switch=1`, { cookie });
    expect(page.status).toBe(302);
    const login = new URL(String(page.headers["location"]), SITE);
    expect(login.pathname).toBe("/auth/login");
    expect(login.searchParams.get("switch")).toBe("1");
    const discord = await request("GET", login.pathname + login.search);
    expect(new URL(String(discord.headers["location"])).searchParams.get("prompt")).toBe("consent");
    // A request typed by hand (no app port) never switches by link.
    const typed = signIn.start()!;
    expect((await request("GET", `/me/companion?request=${typed.requestId}&switch=1`, { cookie })).status).toBe(200);
  });

  it("names the Discord account on the connect page, with a link to use a different one", async () => {
    const { signIn, request, signedIn } = setup();
    const started = signIn.start({ loopback: 50123 })!;
    const { cookie } = await signedIn(`/me/companion?request=${encodeURIComponent(started.requestId)}&lang=en`);
    const page = await request("GET", `/me/companion?request=${started.requestId}`, { cookie });
    expect(page.status).toBe(200);
    expect(page.body).toContain("Connecting as");
    expect(page.body).toContain("Use a different Discord account");
    expect(page.body).toContain(`switch=1`);
    // A typed-code request links to the sign-in itself, which comes back to the same request.
    const typed = signIn.start()!;
    const typedPage = await request("GET", `/me/companion?request=${typed.requestId}`, { cookie });
    expect(typedPage.body).toMatch(/href="\/auth\/login\?[^"]*switch=1/);
  });

  it("asks for Discord sign-in, then returns to the same request", async () => {
    const { signIn, request, signedIn } = setup();
    const started = signIn.start()!;
    const page = await request("GET", `/me/companion?request=${started.requestId}`);
    expect(page.status).toBe(401);
    const login = /href="(\/auth\/login\?[^"]+)"/.exec(page.body)![1]!.replaceAll("&amp;", "&");
    const back = new URL(login, SITE).searchParams.get("return")!;
    const { location } = await signedIn(back);
    expect(location).toBe(back);
    expect((await request("GET", "/me/companion?request=nope")).status).toBe(410);
  });

  it("links the chosen server after the member checks the code, once", async () => {
    const { signIn, request, signedIn, issued } = setup();
    const started = signIn.start()!;
    const target = `/me/companion?request=${started.requestId}`;
    const { cookie } = await signedIn(target);
    const page = await request("GET", target, { cookie });
    expect(page.status).toBe(200);
    expect(page.body).not.toContain(started.confirm);
    expect(page.body).toContain("Quebec Gold");
    expect(page.body).toContain('value="personal"');
    const csrf = /name="csrf" value="([^"]+)"/.exec(page.body)![1]!;
    const form = { cookie, origin: SITE, "content-type": "application/x-www-form-urlencoded" };
    const body = (choice: string) => `csrf=${encodeURIComponent(csrf)}&request=${encodeURIComponent(started.requestId)}&choice=${choice}&code=${started.confirm.toLowerCase().replace("-", "")}`;
    const noCode = `csrf=${encodeURIComponent(csrf)}&request=${encodeURIComponent(started.requestId)}&choice=111`;
    expect((await request("POST", "/me/companion", form, noCode)).status).toBe(400);
    expect((await request("POST", "/me/companion", form, `${noCode}&code=ZZZ-ZZZ`)).status).toBe(400);
    expect(issued).toEqual([]);
    expect((await request("POST", "/me/companion", { ...form, origin: "https://evil.example" }, body("111"))).status).toBe(403);
    expect((await request("POST", "/me/companion", form, body("999"))).status).toBe(400);
    const done = await request("POST", "/me/companion", form, body("111"));
    expect(done.status).toBe(200);
    expect(done.body).toContain("Companion connected");
    expect(issued).toEqual(["222222222222222222@111"]);
    expect(await signIn.poll(started.requestId)).toEqual({ companionCredential: "g".repeat(43), guildDiscordId: "111" });
    expect((await request("POST", "/me/companion", form, body("111"))).status).toBe(410);
  });

  it("keeps the deprecated typed code working for clients with no local port, and counts each use", async () => {
    // The phone app and the command-line companion start a sign-in with no port: the code must keep working for them.
    const { signIn, request, signedIn } = setup();
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const connect = async (loopback?: number) => {
      const started = signIn.start(loopback ? { loopback } : {})!;
      const target = `/me/companion?request=${started.requestId}`;
      const { cookie } = await signedIn(target);
      const page = await request("GET", target, { cookie });
      const csrf = /name="csrf" value="([^"]+)"/.exec(page.body)![1]!;
      const done = await request("POST", "/me/companion", { cookie, origin: SITE, "content-type": "application/x-www-form-urlencoded" },
        new URLSearchParams({ csrf, request: started.requestId, choice: "111", code: started.confirm }).toString());
      expect(done.status).toBe(200);
      return started;
    };
    try {
      await connect(50123);
      expect(log).not.toHaveBeenCalled();
      const typed = await connect();
      expect(log.mock.calls).toEqual([["Companion sign-in approved with a typed code (deprecated)."]]);
      expect(String(log.mock.calls[0])).not.toContain(typed.confirm);
    } finally { log.mockRestore(); }
  });

  it("lists the servers that know the saved file's guild first and keeps the others under Other choices", async () => {
    const servers = [{ discordId: "111", wowGuildId: "g1", name: "Wrong Server" }, { discordId: "222", wowGuildId: "g2", name: "Quebec Gold" }];
    const { signIn, request, signedIn, issued } = setup(servers, async () => {}, async (server, key) => key === "Quebec Gold" && server.wowGuildId === "g2");
    const started = signIn.start({ guildKey: "Quebec Gold" })!;
    expect(signIn.guildKeyFor(started.requestId)).toBe("Quebec Gold");
    const target = `/me/companion?request=${started.requestId}`;
    const { cookie } = await signedIn(target);
    const page = await request("GET", target, { cookie });
    const main = page.body.slice(0, page.body.indexOf("<details>"));
    expect(main).toContain("Quebec Gold");
    expect(main).not.toContain("Wrong Server");
    const other = page.body.slice(page.body.indexOf("<details>"));
    expect(other).toContain("Wrong Server");
    expect(other).toContain("do not know the guild");
    // Still choosable on purpose.
    const csrf = /name="csrf" value="([^"]+)"/.exec(page.body)![1]!;
    const done = await request("POST", "/me/companion", { cookie, origin: SITE, "content-type": "application/x-www-form-urlencoded" },
      `csrf=${encodeURIComponent(csrf)}&request=${encodeURIComponent(started.requestId)}&choice=g1&code=${started.confirm}`);
    expect(done.status).toBe(200);
    expect(issued).toEqual(["222222222222222222@111"]);
  });

  describe("only servers that know the saved file's guild (16 Nov 2026)", () => {
    const servers = [{ discordId: "111", wowGuildId: "g1", name: "Wrong Server" }, { discordId: "222", wowGuildId: "g2", name: "Quebec Gold" }];
    const knows = async (server: { wowGuildId?: string }, key: string) => key === "Quebec Gold" && server.wowGuildId === "g2";
    async function open(isOfficer: (server: { discordId: string }) => Promise<boolean>, list = servers, knowsFn = knows, key = "Quebec Gold") {
      const { signIn, request, signedIn, issued } = setup(list, async () => {}, knowsFn, isOfficer);
      const started = signIn.start({ guildKey: key })!;
      const target = `/me/companion?request=${started.requestId}`;
      const { cookie } = await signedIn(target);
      const page = await request("GET", target, { cookie });
      const csrf = /name="csrf" value="([^"]+)"/.exec(page.body)![1]!;
      const choose = (choice: string) => request("POST", "/me/companion", { cookie, origin: SITE, "content-type": "application/x-www-form-urlencoded" },
        `csrf=${encodeURIComponent(csrf)}&request=${encodeURIComponent(started.requestId)}&choice=${choice}&code=${started.confirm}`);
      return { page, choose, issued };
    }

    it("hides a server that does not know the guild from a member who is not its officer, and refuses it with a reason", async () => {
      const { page, choose, issued } = await open(async () => false);
      expect(page.body).toContain("Quebec Gold");
      expect(page.body).not.toContain("Wrong Server");
      const refused = await choose("g1");
      expect(refused.status).toBe(403);
      expect(refused.body).toContain("That server does not know your guild");
      expect(issued).toEqual([]);
      expect((await choose("g2")).status).toBe(200);
      expect(issued).toEqual(["222222222222222222@222"]);
    });

    it("keeps the server of an officer or owner choosable (they may be setting it up)", async () => {
      const { page, choose, issued } = await open(async (server) => server.discordId === "111");
      expect(page.body.slice(page.body.indexOf("<details>"))).toContain("Wrong Server");
      expect((await choose("g1")).status).toBe(200);
      expect(issued).toEqual(["222222222222222222@111"]);
    });

    it("explains why when no server knows the guild, and still lets the member continue", async () => {
      const { page, choose, issued } = await open(async () => false, servers, async () => false, "Nowhere");
      expect(page.body).toContain("None of your Discord servers has set up the guild");
      expect(page.body).toContain("Wrong Server");
      expect((await choose("g1")).status).toBe(200);
      expect(issued).toHaveLength(1);
    });

    it("also filters a member who belongs to a single server that does not match", async () => {
      const { page } = await open(async () => false, [servers[0]!], knows);
      expect(page.body).toContain("None of your Discord servers has set up the guild");
    });
  });

  it("keeps every server listed when none knows the guild, or the companion sent none", async () => {
    const servers = [{ discordId: "111", wowGuildId: "g1", name: "Alpha" }, { discordId: "222", wowGuildId: "g2", name: "Beta" }];
    for (const knows of [async () => false, undefined]) {
      const { signIn, request, signedIn } = setup(servers, async () => {}, knows);
      const started = signIn.start({ guildKey: "Nowhere" })!;
      const target = `/me/companion?request=${started.requestId}`;
      const { cookie } = await signedIn(target);
      const page = await request("GET", target, { cookie });
      const main = page.body.slice(0, page.body.indexOf("<details>"));
      expect(main).toContain("Alpha");
      expect(main).toContain("Beta");
    }
  });

  it("chooses a member's only server and names the device by itself", async () => {
    const { signIn, request, signedIn, issued } = setup();
    const started = signIn.start()!;
    const target = `/me/companion?request=${started.requestId}`;
    const { cookie } = await signedIn(target);
    const agent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
    const page = await request("GET", target, { cookie, "user-agent": agent });
    expect(page.body).toContain('<input type="hidden" name="choice" value="111">');
    expect(page.body).not.toContain('type="radio"');
    expect(page.body).toContain('value="Windows PC (Chrome)"');
    const csrf = /name="csrf" value="([^"]+)"/.exec(page.body)![1]!;
    // The leaderboards-only box under "Other choices" wins over the preselected server.
    await request("POST", "/me/companion", { cookie, origin: SITE, "content-type": "application/x-www-form-urlencoded" },
      `csrf=${encodeURIComponent(csrf)}&request=${encodeURIComponent(started.requestId)}&choice=111&personalOnly=personal&code=${started.confirm}`);
    expect(issued[0]).toMatch(/^personal:/);
  });

  it.each([
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15", "en", "Mac (Safari)"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 Edg/130.0", "fr", "PC Windows (Edge)"],
    [undefined, "en", "My companion"]
  ] as const)("names a device from its browser: %s", (agent, lang, name) => {
    expect(defaultDeviceName(agent, lang)).toBe(name);
  });

  it("offers the public leaderboards when the member is in no Guilded server", async () => {
    const { signIn, request, signedIn, issued } = setup([]);
    const started = signIn.start()!;
    const target = `/me/companion?request=${started.requestId}&lang=fr`;
    const { cookie } = await signedIn(target);
    const page = await request("GET", target, { cookie });
    expect(page.body).toContain("Classements publics des donjons seulement");
    expect(page.body).toContain('value="personal" checked');
    const csrf = /name="csrf" value="([^"]+)"/.exec(page.body)![1]!;
    await request("POST", "/me/companion", { cookie, origin: SITE, "content-type": "application/x-www-form-urlencoded" }, `csrf=${encodeURIComponent(csrf)}&request=${encodeURIComponent(started.requestId)}&choice=personal&lang=fr&code=${started.confirm}`);
    expect(issued[0]).toMatch(/^personal:/);
    expect(await signIn.poll(started.requestId)).toEqual({ companionCredential: "p".repeat(43), personal: true });
  });
  it("does not preselect leaderboards only when that would end a companion's guild sync", async () => {
    const { signIn, request, signedIn } = setup([]);
    const started = signIn.start({ prefer: "Quebec Gold" })!;
    const target = `/me/companion?request=${started.requestId}&lang=en`;
    const { cookie } = await signedIn(target);
    const page = await request("GET", target, { cookie });
    expect(page.body).toContain('value="personal"');
    expect(page.body).not.toContain('value="personal" checked');
    expect(page.body).toContain("Your companion already syncs your guild");
    const csrf = /name="csrf" value="([^"]+)"/.exec(page.body)![1]!;
    await request("POST", "/me/companion", { cookie, origin: SITE, "content-type": "application/x-www-form-urlencoded" }, `csrf=${encodeURIComponent(csrf)}&request=${encodeURIComponent(started.requestId)}&choice=personal&code=${started.confirm}`);
    // Picked after the warning: the grant says so, and the companion applies it.
    expect(await signIn.poll(started.requestId)).toEqual({ companionCredential: "p".repeat(43), personal: true, personalChosen: true });
  });
  it("issues only one credential when two approval requests overlap", async () => {
    let release!: () => void, entered!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    const issuing = new Promise<void>(resolve => { entered = resolve; });
    const beforeIssue = vi.fn(async () => { entered(); await waiting; });
    const { signIn, request, signedIn, issued } = setup(undefined, beforeIssue);
    const started = signIn.start()!;
    const target = `/me/companion?request=${started.requestId}`;
    const { cookie } = await signedIn(target);
    const page = await request("GET", target, { cookie });
    const csrf = /name="csrf" value="([^"]+)"/.exec(page.body)![1]!;
    const form = { cookie, origin: SITE, "content-type": "application/x-www-form-urlencoded" };
    const body = new URLSearchParams({ csrf, request: started.requestId, choice: "111", code: started.confirm }).toString();
    const first = request("POST", "/me/companion", form, body);
    await issuing;
    expect((await request("POST", "/me/companion", form, body)).status).toBe(410);
    release();
    expect((await first).status).toBe(200);
    expect(beforeIssue).toHaveBeenCalledOnce();
    expect(issued).toHaveLength(1);
    expect(await signIn.poll(started.requestId)).toMatchObject({ companionCredential: "g".repeat(43) });
  });
});

describe("/me/companion without a code", () => {
  function setup() {
    const signIn = createCompanionSignIn({ now: () => NOW.getTime() });
    const issued: string[] = [];
    const route = companionSignInRoute({
      signIn,
      servers: async () => [{ discordId: "111", name: "Quebec Gold" }],
      issueGuild: async (account, guildDiscordId) => { issued.push(`${account.discordUserId}@${guildDiscordId}`); return "g".repeat(43); },
      issuePersonal: async (accountId) => { issued.push(`personal:${accountId}`); return "p".repeat(43); }
    });
    const app = createWebApp({
      store: memoryWebStore().store, auth: { clientId: "1", clientSecret: "x", siteUrl: SITE, sessionSecret: "s".repeat(40) }, allows: () => true, postApplication: async () => null,
      routes: [route], now: () => NOW,
      fetch: (async (url: string) => String(url).endsWith("/token") ? Response.json({ access_token: "t" }) : Response.json({ id: "222222222222222222", username: "kev" })) as unknown as typeof fetch
    });
    const request = (method: string, target: string, headers: WebRequest["headers"] = {}, body?: string) => {
      const url = new URL(target, SITE);
      return app.respond({ method, path: url.pathname, query: url.searchParams, headers, ...(body !== undefined ? { body } : {}) }) as Promise<WebResponse>;
    };
    async function session(target: string) {
      const login = await request("GET", `/auth/login?return=${encodeURIComponent(target)}`);
      const state = new URL(String(login.headers["location"])).searchParams.get("state");
      const callback = await request("GET", `/auth/callback?code=c&state=${state}`, { cookie: String((login.headers["set-cookie"] as string[])[0]).split(";")[0] });
      return (callback.headers["set-cookie"] as string[]).find((c) => c.startsWith("__Host-guilded_session="))!.split(";")[0]!;
    }
    const form = (cookie: string, fields: Record<string, string>) => request("POST", "/me/companion", { cookie, origin: SITE, "content-type": "application/x-www-form-urlencoded" }, new URLSearchParams(fields).toString());
    const csrfOf = (body: string) => /name="csrf" value="([^"]+)"/.exec(body)![1]!;
    return { signIn, request, session, form, csrfOf, issued };
  }

  it("asks for the code when no Windows app started the request", async () => {
    const { signIn, request, session, form, csrfOf, issued } = setup();
    const theirs = signIn.start()!;
    const target = `/me/companion?request=${theirs.requestId}`;
    const cookie = await session(target);
    const page = await request("GET", target, { cookie });
    expect(page.body).toContain('name="code"');
    expect((await form(cookie, { csrf: csrfOf(page.body), request: theirs.requestId, choice: "111" })).status).toBe(400);
    expect(issued).toEqual([]);
  });

  it("sends the Windows app its proof through 127.0.0.1 and issues nothing until the app brings it", async () => {
    const { signIn, request, session, form, csrfOf, issued } = setup();
    const started = signIn.start({ loopback: 49152 })!;
    const target = `/me/companion?request=${started.requestId}`;
    const cookie = await session(target);
    const page = await request("GET", target, { cookie });
    expect(page.body).not.toContain('name="code"');
    const done = await form(cookie, { csrf: csrfOf(page.body), request: started.requestId, choice: "111" });
    expect(done.status).toBe(200);
    const back = /content="0;url=(http:\/\/127\.0\.0\.1:49152\/guilded-sign-in\?proof=[^"]+)"/.exec(done.body)![1]!.replaceAll("&amp;", "&");
    const proof = new URL(back).searchParams.get("proof")!;
    // Someone who started this request elsewhere polls without the proof: nothing, and nothing issued.
    expect(await signIn.poll(started.requestId)).toBe("pending");
    expect(await signIn.poll(started.requestId, "x".repeat(32))).toBe("pending");
    expect(issued).toEqual([]);
    expect(await signIn.poll(started.requestId, proof)).toMatchObject({ companionCredential: "g".repeat(43), guildDiscordId: "111" });
    expect(issued).toEqual(["222222222222222222@111"]);
    expect(await signIn.poll(started.requestId, proof)).toBe("expired");
  });

  it("sends the phone app its proof through an app link: no code, and nothing issued until the phone brings it", async () => {
    const { signIn, request, session, csrfOf, issued } = setup();
    const started = signIn.start({ appReturn: true })!;
    expect(signIn.appReturnFor(started.requestId)).toBe(true);
    const target = `/me/companion?request=${started.requestId}`;
    // Signed out: straight to Discord, like the Windows app.
    const first = await request("GET", target);
    expect(first.status).toBe(302);
    expect(new URL(String(first.headers["location"]), SITE).pathname).toBe("/auth/login");
    const cookie = await session(target);
    const page = await request("GET", target, { cookie });
    expect(page.body).not.toContain('name="code"');
    expect(page.body).not.toContain(started.confirm);
    const android = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
    const done = await request("POST", "/me/companion", { cookie, origin: SITE, "content-type": "application/x-www-form-urlencoded", "user-agent": android },
      new URLSearchParams({ csrf: csrfOf(page.body), request: started.requestId, choice: "111" }).toString());
    expect(done.status).toBe(200);
    expect(done.body).toContain("Open the Guilded app");
    const back = /content="0;url=([^"]+)"/.exec(done.body)![1]!.replaceAll("&amp;", "&");
    expect(back).toMatch(/^intent:\/\/sign-in\?proof=[A-Za-z0-9_-]{32}#Intent;scheme=guilded;package=top\.kcaron\.guilded;end$/);
    const proof = /proof=([A-Za-z0-9_-]+)/.exec(back)![1]!;
    // Whoever started the request elsewhere (a link sent to someone) polls without the proof: nothing, and nothing issued.
    expect(await signIn.poll(started.requestId)).toBe("pending");
    expect(await signIn.poll(started.requestId, "x".repeat(32))).toBe("pending");
    expect(issued).toEqual([]);
    expect(await signIn.poll(started.requestId, proof)).toMatchObject({ companionCredential: "g".repeat(43), guildDiscordId: "111" });
    expect(issued).toEqual(["222222222222222222@111"]);
    expect(await signIn.poll(started.requestId, proof)).toBe("expired");
  });

  it("takes appReturn only as true, and lets a Windows port win", () => {
    const signIn = createCompanionSignIn();
    for (const appReturn of ["true", 1, null, undefined, false]) expect(signIn.appReturnFor(signIn.start({ appReturn })!.requestId)).toBe(false);
    const both = signIn.start({ loopback: 49152, appReturn: true })!;
    expect(signIn.appReturnFor(both.requestId)).toBe(false);
    expect(signIn.loopbackFor(both.requestId)).toBe(49152);
    expect(phoneReturnUrl("a".repeat(32), "Mozilla/5.0 (Windows NT 10.0)")).toBe(`guilded://sign-in?proof=${"a".repeat(32)}`);
  });

  it("ignores a loopback port that is not a plain local port number", () => {
    const signIn = createCompanionSignIn();
    for (const loopback of [80, 70000, "49152", 1.5, null]) expect(signIn.loopbackFor(signIn.start({ loopback })!.requestId)).toBeNull();
  });
});

describe("companion engine sign-in", () => {
  const reply = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body });

  it("starts at the hosted bot when no address is set and checks the page address", async () => {
    const fetch = vi.fn().mockResolvedValue(reply(200, { requestId: "r".repeat(43), confirm: "ABC-DEF", url: `${SITE}/me/companion?request=x` }));
    vi.stubGlobal("fetch", fetch);
    const started = await startSignIn({ uploadUrl: "" });
    expect(started).toMatchObject({ ok: true, confirm: "ABC-DEF", uploadUrl: `${SITE}/api/v1/addon-imports` });
    expect(String(fetch.mock.calls[0]![0])).toBe(`${SITE}/api/v1/companion/sign-in`);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(404, { error: "Not found" })));
    expect((await startSignIn({ uploadUrl: "" })).message).toContain("pairing code");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(200, { requestId: "r".repeat(43), confirm: "ABC-DEF", url: "http://evil.example/" })));
    expect((await startSignIn({ uploadUrl: "" })).ok).toBe(false);
  });

  it("waits while pending and returns the same result as a pairing code", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(reply(202, { status: "pending" }))
      .mockResolvedValueOnce(reply(200, { companionCredential: "c".repeat(43), guildDiscordId: "111" }));
    vi.stubGlobal("fetch", fetch);
    const result = await waitForSignIn({ uploadUrl: "" }, "r".repeat(43), { sleep: async () => {} });
    expect(result).toMatchObject({ ok: true, personal: false, companionCredential: "c".repeat(43), guildDiscordId: "111", uploadUrl: `${SITE}/api/v1/addon-imports` });
    expect(fetch).toHaveBeenCalledTimes(2);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(410, { error: "This sign-in expired." })));
    // 410 (expired, or forgotten by a bot restart) is flagged so the app starts a new request by itself.
    expect(await waitForSignIn({ uploadUrl: "" }, "r".repeat(43), { sleep: async () => {} })).toMatchObject({ ok: false, expired: true, message: expect.stringContaining("expired") });
  });

  it("passes on that leaderboards only was the member's own choice", async () => {
    const body = { status: "approved", personal: true, companionCredential: "p".repeat(43) };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(200, { ...body, personalChosen: true })));
    expect(await waitForSignIn({ uploadUrl: "" }, "r".repeat(43))).toMatchObject({ ok: true, personal: true, personalChosen: true });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(200, body)));
    expect(await waitForSignIn({ uploadUrl: "" }, "r".repeat(43))).not.toHaveProperty("personalChosen");
  });

  it("stops waiting at the request's own expiry and passes it on (8.5 fresh-PC test)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(200, { requestId: "r".repeat(43), confirm: "ABC-DEF", url: `${SITE}/me/companion?request=x`, expiresAt: "2026-11-06T18:20:00.000Z" })));
    expect(await startSignIn({ uploadUrl: "" })).toMatchObject({ expiresAt: "2026-11-06T18:20:00.000Z" });
    const pending = vi.fn().mockResolvedValue(reply(202, { status: "pending" }));
    vi.stubGlobal("fetch", pending);
    const expiresAt = new Date(Date.now() - 10_000).toISOString();
    expect(await waitForSignIn({ uploadUrl: "" }, "r".repeat(43), { sleep: async () => {}, expiresAt })).toMatchObject({ ok: false, expired: true });
    expect(pending).not.toHaveBeenCalled();
  });

  it("gives the bot the app's local port and brings back the proof once it arrives", async () => {
    const fetch = vi.fn().mockResolvedValue(reply(200, { requestId: "r".repeat(43), confirm: "ABC-DEF", url: `${SITE}/me/companion?request=x` }));
    vi.stubGlobal("fetch", fetch);
    expect(await startSignIn({ uploadUrl: "" }, { loopback: 49152 })).toMatchObject({ automatic: false });
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual({ loopback: 49152 });
    fetch.mockResolvedValue(reply(200, { requestId: "r".repeat(43), confirm: "ABC-DEF", url: `${SITE}/me/companion?request=x`, loopbackAccepted: true }));
    expect(await startSignIn({ uploadUrl: "" }, { loopback: 49152 })).toMatchObject({ automatic: true });
    expect(await startSignIn({ uploadUrl: "" })).toMatchObject({ automatic: false });
    let proof: string | undefined;
    const polls = vi.fn()
      .mockImplementationOnce(async () => { proof = "p".repeat(32); return reply(202, { status: "pending" }); })
      .mockResolvedValueOnce(reply(200, { companionCredential: "c".repeat(43), guildDiscordId: "111" }));
    vi.stubGlobal("fetch", polls);
    await waitForSignIn({ uploadUrl: "" }, "r".repeat(43), { sleep: async () => {}, proof: () => proof });
    expect(JSON.parse(polls.mock.calls[0]![1].body)).toEqual({ requestId: "r".repeat(43) });
    expect(JSON.parse(polls.mock.calls[1]![1].body)).toEqual({ requestId: "r".repeat(43), proof: "p".repeat(32) });
  });
});

describe("companion engine: guild key and leaving a server", () => {
  const reply = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body });
  it("sends the guild given to startSignIn", async () => {
    const fetch = vi.fn().mockResolvedValue(reply(200, { requestId: "r".repeat(43), confirm: "ABC-DEF", url: `${SITE}/me/companion?request=x` }));
    vi.stubGlobal("fetch", fetch);
    await startSignIn({ uploadUrl: "" }, { guild: "Quebec Gold" });
    expect(JSON.parse(String(fetch.mock.calls[0]![1].body))).toEqual({ guild: "Quebec Gold" });
  });
  it("leaves with /leave, falls back to /logout on 404, and needs a sign-in credential", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(reply(404, { error: "Not found" })).mockResolvedValueOnce(reply(200, { ok: true }));
    vi.stubGlobal("fetch", fetch);
    expect(await leaveServer({ uploadUrl: "", companionCredential: "c".repeat(43), guildDiscordId: "111" })).toEqual({ ok: true });
    expect(fetch.mock.calls.map((call) => String(call[0]))).toEqual([`${SITE}/api/v1/companion/leave`, `${SITE}/api/v1/companion/logout`]);
    expect((await leaveServer({ uploadUrl: "" })).ok).toBe(false);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(400, { error: "A valid companion credential is required." })));
    expect((await leaveServer({ uploadUrl: "", companionCredential: "c".repeat(43) })).ok).toBe(false);
  });
});

describe("the Windows app's sign-in callback", () => {
  it("listens on 127.0.0.1 only and keeps the first well-formed proof", async () => {
    const onProof = vi.fn();
    const loopback = startSignInLoopback({ onProof });
    const port = await loopback.ready;
    try {
      expect((await globalThis.fetch(`http://127.0.0.1:${port}/guilded-sign-in?proof=short`)).status).toBe(404);
      expect((await globalThis.fetch(`http://127.0.0.1:${port}/other?proof=${"a".repeat(32)}`)).status).toBe(404);
      const ok = await globalThis.fetch(`http://127.0.0.1:${port}/guilded-sign-in?proof=${"a".repeat(32)}`);
      expect(ok.status).toBe(200);
      expect(await ok.text()).toContain("Confirming connection");
      await globalThis.fetch(`http://127.0.0.1:${port}/guilded-sign-in?proof=${"b".repeat(32)}`);
      expect(loopback.proof()).toBe("a".repeat(32));
      expect(onProof).toHaveBeenCalled();
    } finally { loopback.close(); }
  });
});
