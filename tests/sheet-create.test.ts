import { describe, expect, it, vi } from "vitest";
import type { Fetch, SheetsClient } from "../src/services/google-sheets.js";
import {
  createLinkedSheet, createRequestFrom, creatableRules, plainRequest, googleAuthorizeUrl, googleOAuthConfig, readSheetTicket, resetTemplateCache, sheetCreateUrl, sheetTicket,
  SHEET_CREATE_COOKIE
} from "../src/services/sheet-create.js";
import { createSheetCreateWeb } from "../src/services/sheet-create-web.js";
import { isWebPath } from "../src/services/web-app.js";

const now = new Date("2026-12-06T19:00:00Z");
const config = { clientId: "cid.apps.googleusercontent.com", clientSecret: "secret", siteUrl: "https://guildedwow.com", sessionSecret: "s".repeat(40) };
const TEMPLATE = {
  spreadsheetId: "tpl", spreadsheetUrl: "https://x",
  properties: { title: "Guilded Raid Cores (template)", locale: "en_US", timeZone: "America/Toronto", defaultFormat: { wrapStrategy: "OVERFLOW_CELL" } },
  sheets: [{
    properties: { sheetId: 7, title: "Roster & Gear", index: 1, sheetType: "GRID", gridProperties: { rowCount: 100, columnCount: 16, frozenRowCount: 1 } },
    data: [{ startRow: 0, startColumn: 0,
      rowData: [{ values: [
        { userEnteredValue: { stringValue: "Character Name" }, effectiveValue: { stringValue: "Character Name" }, formattedValue: "Character Name", userEnteredFormat: { textFormat: { bold: true } }, effectiveFormat: {} },
        { userEnteredValue: { formulaValue: "=IF(A2=\"\",\"\",1)" }, effectiveValue: { stringValue: "" }, hyperlink: "x", dataValidation: { condition: { type: "BOOLEAN" } } }
      ] }],
      rowMetadata: [{ pixelSize: 21, developerMetadata: [{}] }], columnMetadata: [{ pixelSize: 140 }] }],
    merges: [{ sheetId: 7, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 2 }],
    conditionalFormats: [{ ranges: [], booleanRule: {} }],
    protectedRanges: [{ editors: { users: ["kevin@example.com"] } }],
    developerMetadata: [{}]
  }],
  namedRanges: [{ name: "Cores", range: { sheetId: 7 } }]
};

describe("tickets and Google sign-in", () => {
  it("is off without every setting", () => {
    expect(googleOAuthConfig({ GOOGLE_OAUTH_CLIENT_ID: "a", GOOGLE_OAUTH_CLIENT_SECRET: "b", PUBLIC_SITE_URL: "https://guildedwow.com/x", WEB_SESSION_SECRET: "s".repeat(40) }))
      .toEqual({ clientId: "a", clientSecret: "b", siteUrl: "https://guildedwow.com", sessionSecret: "s".repeat(40) });
    expect(googleOAuthConfig({ GOOGLE_OAUTH_CLIENT_ID: "a", PUBLIC_SITE_URL: "https://guildedwow.com", WEB_SESSION_SECRET: "s".repeat(40) })).toBeNull();
  });

  it("signs a 30-minute ticket for one server and officer", () => {
    const ticket = sheetTicket(config, { guildId: "g1", userId: "u1", title: "Québec Gold" }, now);
    expect(readSheetTicket(config, ticket, now)).toEqual({ guildId: "g1", userId: "u1", title: "Québec Gold" });
    expect(readSheetTicket(config, ticket, new Date(now.getTime() + 31 * 60_000))).toBeNull();
    expect(readSheetTicket({ sessionSecret: "t".repeat(40) }, ticket, now)).toBeNull();
    const [payload, mac] = ticket.split(".");
    const forged = Buffer.from(JSON.stringify({ guildId: "g2", userId: "u1", exp: now.getTime() + 60_000 })).toString("base64url");
    expect(readSheetTicket(config, `${forged}.${mac}`, now)).toBeNull();
    expect(payload).toBeTruthy();
    expect(sheetCreateUrl(config, ticket)).toBe(`https://guildedwow.com/auth/google-sheet?t=${encodeURIComponent(ticket)}`);
  });

  it("asks Google only for files this app creates", () => {
    const url = new URL(googleAuthorizeUrl(config, "st"));
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/drive.file");
    expect(url.searchParams.get("redirect_uri")).toBe("https://guildedwow.com/auth/google-sheet/callback");
    expect(url.searchParams.get("state")).toBe("st");
  });
});

describe("createRequestFrom", () => {
  it("keeps what was typed, formats, rules and tab ids, and drops what Google computes", () => {
    const body = createRequestFrom(TEMPLATE, "Québec Gold - Guilded raid sheet") as never as { properties: Record<string, unknown>; sheets: Record<string, unknown>[]; namedRanges: unknown[] };
    expect(body.properties).toEqual({ locale: "en_US", timeZone: "America/Toronto", defaultFormat: { wrapStrategy: "OVERFLOW_CELL" }, title: "Québec Gold - Guilded raid sheet" });
    const sheet = body.sheets[0]!;
    expect(sheet["properties"]).toEqual(TEMPLATE.sheets[0]!.properties);
    expect(sheet["data"]).toEqual([{ startRow: 0, startColumn: 0,
      rowData: [{ values: [
        { userEnteredValue: { stringValue: "Character Name" }, userEnteredFormat: { textFormat: { bold: true } } },
        { userEnteredValue: { formulaValue: "=IF(A2=\"\",\"\",1)" }, dataValidation: { condition: { type: "BOOLEAN" } } }
      ] }],
      rowMetadata: [{ pixelSize: 21 }], columnMetadata: [{ pixelSize: 140 }] }]);
    expect(sheet["merges"]).toEqual(TEMPLATE.sheets[0]!.merges);
    expect(sheet["conditionalFormats"]).toHaveLength(1);
    expect(sheet).not.toHaveProperty("protectedRanges");
    expect(sheet).not.toHaveProperty("developerMetadata");
    expect(body.namedRanges).toEqual(TEMPLATE.namedRanges);
    expect(body).not.toHaveProperty("spreadsheetId");
  });
});

describe("creatableRules", () => {
  const rule = (type: string, value: string) => ({ ranges: [{ sheetId: 1 }], booleanRule: { condition: { type, values: [{ userEnteredValue: value }] }, format: { backgroundColor: { red: 1 } } } });
  it("turns a text 'is equal to' into TEXT_EQ, drops other number rules with text, keeps the rest", () => {
    const out = creatableRules([rule("NUMBER_EQ", "Covered"), rule("NUMBER_NOT_EQ", "Bench"), rule("NUMBER_GREATER", "High"), rule("NUMBER_GREATER", "80"),
      rule("NUMBER_EQ", "=$B$1"), rule("TEXT_CONTAINS", "x"), { ranges: [], gradientRule: {} }]);
    expect(out.map((r) => (r as { booleanRule?: { condition: { type: string } } }).booleanRule?.condition.type ?? "gradient"))
      .toEqual(["TEXT_EQ", "TEXT_NOT_EQ", "NUMBER_GREATER", "NUMBER_EQ", "TEXT_CONTAINS", "gradient"]);
    expect((out[0] as { booleanRule: { format: unknown } }).booleanRule.format).toEqual({ backgroundColor: { red: 1 } });
  });
  it("is used by createRequestFrom", () => {
    const req = createRequestFrom({ properties: {}, sheets: [{ properties: { title: "A" }, conditionalFormats: [rule("NUMBER_EQ", "Covered")] }] }, "T");
    expect(JSON.stringify(req)).toContain("TEXT_EQ");
    expect(JSON.stringify(req)).not.toContain("NUMBER_EQ");
  });
});

describe("plainRequest", () => {
  it("drops charts, bands, filters, conditional formats, named ranges and the theme, and keeps the cells", () => {
    const full = { properties: { title: "T", spreadsheetTheme: {}, locale: "en_US" }, namedRanges: [{}], sheets: [{ properties: { title: "A" }, data: [{ rowData: [] }], merges: [{}], charts: [{}], bandedRanges: [{}], basicFilter: {}, conditionalFormats: [{}] }] };
    expect(plainRequest(full)).toEqual({ properties: { title: "T", locale: "en_US" }, sheets: [{ properties: { title: "A" }, data: [{ rowData: [] }], merges: [{}] }] });
  });
});

describe("createLinkedSheet", () => {
  it("makes the sheet with the officer's token, shares it with the bot without an email, and links it", async () => {
    resetTemplateCache();
    const client: SheetsClient = { email: "bot@x.iam.gserviceaccount.com", tabs: async () => ({ title: "", tabs: [] }), read: async () => [], write: async () => {}, spreadsheet: async () => TEMPLATE };
    const calls: { url: string; body: unknown; auth: string }[] = [];
    const fetcher: Fetch = async (url, init) => {
      calls.push({ url, body: JSON.parse(init?.body ?? "{}"), auth: init?.headers?.["authorization"] ?? "" });
      const answer = url.includes("/permissions") ? { id: "p1" } : { spreadsheetId: "new1", properties: { title: "Québec Gold - Guilded raid sheet" } };
      return { ok: true, status: 200, json: async () => answer, text: async () => "" };
    };
    const upsert = vi.fn(async () => ({}));
    const db = { sheetLink: { upsert, findUnique: async () => null } };
    const made = await createLinkedSheet(db as never, client, "user-token", { guildId: "g1", userId: "u1", title: "Québec Gold" }, fetcher, now);
    expect(made).toEqual({ spreadsheetId: "new1", url: "https://docs.google.com/spreadsheets/d/new1/edit", added: 0, syncError: null });
    expect(calls.map((c) => c.url)).toEqual([
      "https://sheets.googleapis.com/v4/spreadsheets",
      "https://www.googleapis.com/drive/v3/files/new1/permissions?sendNotificationEmail=false"
    ]);
    expect(calls.every((c) => c.auth === "Bearer user-token")).toBe(true);
    expect(calls[1]!.body).toEqual({ role: "writer", type: "user", emailAddress: "bot@x.iam.gserviceaccount.com" });
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { guildId: "g1" }, create: expect.objectContaining({ spreadsheetId: "new1", linkedBy: "u1" }) }));
  });
});

describe("web route", () => {
  const kit = {
    page: (status: number, title: string, body: string, options?: { cookies?: string[] }) => ({ status, headers: { "set-cookie": options?.cookies ?? [] }, body: `${title}|${body}` }),
    redirect: (location: string, cookies?: string[]) => ({ status: 302, headers: { location, "set-cookie": cookies ?? [] }, body: "" }),
    signInPrompt: () => ({ status: 503, headers: {}, body: "off" })
  };
  const context = (path: string, query: string, cookie?: string) => ({
    request: { method: "GET", path, query: new URLSearchParams(query), headers: { cookie } }, lang: "en" as const, t: (en: string) => en, now,
    account: null, sessionToken: null, csrf: null, form: null
  });
  const client = (): SheetsClient => ({ email: "bot@x", tabs: async () => ({ title: "", tabs: [] }), read: async () => [], write: async () => {}, spreadsheet: async () => TEMPLATE });

  it("is routed, and says so when it is not set up", async () => {
    expect(isWebPath("/auth/google-sheet")).toBe(true);
    expect(isWebPath("/auth/google-sheet/callback")).toBe(true);
    const off = createSheetCreateWeb({} as never, null, client);
    expect(await off.route(context("/me/", "") as never, kit as never)).toBeNull();
    expect((await off.route(context("/auth/google-sheet", "") as never, kit as never))?.status).toBe(422);
  });

  it("sends a valid ticket to Google with a state cookie, and refuses an expired one", async () => {
    const web = createSheetCreateWeb({} as never, config, client);
    const ticket = sheetTicket(config, { guildId: "g1", userId: "u1", title: "QG" }, now);
    const go = await web.route(context("/auth/google-sheet", `t=${encodeURIComponent(ticket)}`) as never, kit as never);
    expect(go?.status).toBe(302);
    expect(String(go?.headers["location"])).toContain("accounts.google.com");
    const setCookie = String((go?.headers as Record<string, string[]>)["set-cookie"]?.[0]);
    expect(setCookie).toContain(SHEET_CREATE_COOKIE);
    // The website Worker passes only cookies of this shape to the browser (worker/index.mjs hostCookies): a name with
    // an underscore after guilded_ was dropped and every Google callback said "expired" (6 December 2026).
    expect(setCookie).toMatch(/^__Host-guilded_[a-z]{1,20}=[^;]*; Max-Age=\d+; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
    const old = sheetTicket(config, { guildId: "g1", userId: "u1", title: "QG" }, new Date(now.getTime() - 60 * 60_000));
    expect((await web.route(context("/auth/google-sheet", `t=${encodeURIComponent(old)}`) as never, kit as never))?.status).toBe(400);
  });

  it("never calls Google from the callback without the matching state", async () => {
    const fetcher = vi.fn();
    const web = createSheetCreateWeb({} as never, config, client, fetcher as unknown as Fetch);
    const ticket = sheetTicket(config, { guildId: "g1", userId: "u1", title: "QG" }, now);
    const go = await web.route(context("/auth/google-sheet", `t=${encodeURIComponent(ticket)}`) as never, kit as never);
    const setCookie = String((go?.headers as Record<string, string[]>)["set-cookie"]?.[0]);
    const cookie = setCookie.split(";")[0]!;
    const state = new URL(String(go?.headers["location"])).searchParams.get("state");
    const bad = await web.route(context("/auth/google-sheet/callback", "code=abc&state=nope", cookie) as never, kit as never);
    expect(bad?.status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
    const noCode = await web.route(context("/auth/google-sheet/callback", `state=${state}`, cookie) as never, kit as never);
    expect(noCode?.status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("shows Google's refusal on the page with a status the Worker does not replace", async () => {
    resetTemplateCache();
    const fetcher = vi.fn(async (url: string) => url.includes("oauth2.googleapis.com/token")
      ? { ok: true, status: 200, json: async () => ({ access_token: "tok", scope: "https://www.googleapis.com/auth/drive.file" }), text: async () => "" }
      : { ok: false, status: 400, json: async () => ({}), text: async () => JSON.stringify({ error: { message: "Invalid value at 'spreadsheet'" } }) });
    const web = createSheetCreateWeb({} as never, config, client, fetcher as unknown as Fetch);
    const ticket = sheetTicket(config, { guildId: "g1", userId: "u1", title: "QG" }, now);
    const go = await web.route(context("/auth/google-sheet", `t=${encodeURIComponent(ticket)}`) as never, kit as never);
    const cookie = String((go?.headers as Record<string, string[]>)["set-cookie"]?.[0]).split(";")[0]!;
    const state = new URL(String(go?.headers["location"])).searchParams.get("state");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const failed = await web.route(context("/auth/google-sheet/callback", `code=abc&state=${state}`, cookie) as never, kit as never);
    expect(failed?.status).toBe(422);
    expect(failed?.body).toContain("Invalid value at");
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
