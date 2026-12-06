import type { Fetch, SheetsClient } from "./google-sheets.js";
import { sign, unsign } from "./web-auth.js";
import { SHEET_TEMPLATE_ID, syncGuildSheet } from "./sheet-sync.js";

// One-click "Create my sheet" (owner, 6 December 2026). The bot's own Google account cannot create files (new service
// accounts have no Drive storage), so the officer signs in with Google and the new sheet is made in their own Drive:
//
//   /core sheet action:create   -> a private button with a 30-minute ticket (this server, this officer)
//   /auth/google-sheet?t=...    -> Google's consent screen, scope drive.file (only files this app creates)
//   /auth/google-sheet/callback -> builds the sheet from the template, shares it with the bot, links it, first sync
//
// The template is read by the bot's service account (it is shared with it) and rebuilt with spreadsheets.create in the
// officer's Drive, all tabs in one request so the formulas between tabs resolve. The officer owns the sheet; the bot keeps
// only edit access to it. No Google token is stored.

export const SHEET_CREATE_PATH = "/auth/google-sheet";
export const SHEET_CREATE_CALLBACK_PATH = "/auth/google-sheet/callback";
export const SHEET_CREATE_COOKIE = "__Host-guilded_sheet";
export const GOOGLE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const TICKET_MINUTES = 30;
const TIMEOUT_MS = 20_000;

export interface GoogleOAuthConfig { clientId: string; clientSecret: string; siteUrl: string; sessionSecret: string }

/** Off unless the owner set a Google OAuth client and the website sign-in secrets (docs/RAID_SHEET_SYNC.md). */
export function googleOAuthConfig(env: Record<string, string | undefined>): GoogleOAuthConfig | null {
  const clientId = env["GOOGLE_OAUTH_CLIENT_ID"]?.trim();
  const clientSecret = env["GOOGLE_OAUTH_CLIENT_SECRET"]?.trim();
  const site = env["PUBLIC_SITE_URL"]?.trim();
  const sessionSecret = env["WEB_SESSION_SECRET"]?.trim();
  if (!clientId || !clientSecret || !site || !sessionSecret || sessionSecret.length < 32) return null;
  return { clientId, clientSecret, siteUrl: new URL(site).origin, sessionSecret };
}

// --- The ticket: which server and officer the new sheet is for ---------------------------------------------------

export interface SheetTicket { guildId: string; userId: string; title: string }

export function sheetTicket(config: Pick<GoogleOAuthConfig, "sessionSecret">, ticket: SheetTicket, now: Date): string {
  const payload = Buffer.from(JSON.stringify({ ...ticket, exp: now.getTime() + TICKET_MINUTES * 60_000 })).toString("base64url");
  return sign(`sheet-ticket:${config.sessionSecret}`, payload);
}

export function readSheetTicket(config: Pick<GoogleOAuthConfig, "sessionSecret">, value: string | null | undefined, now: Date): SheetTicket | null {
  if (!value || value.length > 1500) return null;
  const payload = unsign(`sheet-ticket:${config.sessionSecret}`, value);
  if (!payload) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<SheetTicket> & { exp?: number };
    if (typeof parsed.guildId !== "string" || typeof parsed.userId !== "string" || typeof parsed.exp !== "number" || parsed.exp <= now.getTime()) return null;
    return { guildId: parsed.guildId, userId: parsed.userId, title: typeof parsed.title === "string" ? parsed.title.slice(0, 100) : "Raid Cores" };
  } catch {
    return null;
  }
}

export const sheetCreateUrl = (config: Pick<GoogleOAuthConfig, "siteUrl">, ticket: string) => `${config.siteUrl}${SHEET_CREATE_PATH}?t=${encodeURIComponent(ticket)}`;
const callbackUrl = (config: GoogleOAuthConfig) => `${config.siteUrl}${SHEET_CREATE_CALLBACK_PATH}`;

export function googleAuthorizeUrl(config: GoogleOAuthConfig, state: string): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    response_type: "code", client_id: config.clientId, redirect_uri: callbackUrl(config), scope: GOOGLE_SCOPE, state,
    access_type: "online", include_granted_scopes: "false", prompt: "select_account"
  }).toString();
  return url.href;
}

/** Code -> a one-hour access token, used for this one request and never stored. */
export async function exchangeGoogleCode(config: GoogleOAuthConfig, code: string, fetcher: Fetch): Promise<string> {
  const response = await fetcher("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: callbackUrl(config), client_id: config.clientId, client_secret: config.clientSecret }).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  if (!response.ok) throw new Error("Google refused the sign-in.");
  const body = await response.json() as { access_token?: unknown; scope?: unknown };
  if (typeof body.access_token !== "string") throw new Error("Google sent no access token.");
  if (typeof body.scope === "string" && !body.scope.split(" ").includes(GOOGLE_SCOPE)) throw new Error("The Google Drive permission was not granted.");
  return body.access_token;
}

// --- The template, rebuilt as a create request ---------------------------------------------------------------------

type Json = Record<string, unknown>;
const pick = (value: unknown, keys: string[]): Json => {
  const source = (value ?? {}) as Json;
  return Object.fromEntries(keys.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));
};
// What a cell keeps: what was typed and how it looks. effectiveValue, formattedValue, effectiveFormat and hyperlink are
// computed by Google and refused or ignored on create.
const CELL_KEYS = ["userEnteredValue", "userEnteredFormat", "dataValidation", "note", "textFormatRuns"];
const SHEET_KEYS = ["merges", "conditionalFormats", "bandedRanges", "basicFilter", "charts"];

// Sheets saves "Is equal to: Covered" typed in its own editor as NUMBER_EQ with a text value, returns it that way, and
// then refuses it on create ("Invalid ConditionValue.userEnteredValue: Covered for ConditionType: NUMBER_EQ",
// 6 December 2026). Equal / not equal with text becomes the TEXT_ condition with the same meaning; any other number
// condition with text (not a =formula) is left out rather than costing the officer every rule.
const TEXT_TWIN: Record<string, string> = { NUMBER_EQ: "TEXT_EQ", NUMBER_NOT_EQ: "TEXT_NOT_EQ" };
const isNumberText = (value: unknown) => typeof value === "string" && value.trim() !== "" && !value.trim().startsWith("=") && !Number.isFinite(Number(value));
export function creatableRules(rules: Json[]): Json[] {
  return rules.flatMap((rule) => {
    const kind = rule["booleanRule"] ? "booleanRule" : null;
    const condition = kind ? ((rule[kind] as Json)["condition"] as Json | undefined) : undefined;
    const type = typeof condition?.["type"] === "string" ? condition["type"] : "";
    const values = (condition?.["values"] as Json[] | undefined) ?? [];
    if (!condition || !type.startsWith("NUMBER_") || !values.some((value) => isNumberText(value["userEnteredValue"]))) return [rule];
    const twin = TEXT_TWIN[type];
    if (!twin) return [];
    return [{ ...rule, booleanRule: { ...(rule["booleanRule"] as Json), condition: { ...condition, type: twin } } }];
  });
}

/** The body of spreadsheets.create that makes a copy of `template` (a spreadsheets.get with grid data) called `title`. */
export function createRequestFrom(template: unknown, title: string): Json {
  const source = (template ?? {}) as Json;
  const properties = pick(source["properties"], ["locale", "timeZone", "autoRecalc", "defaultFormat", "spreadsheetTheme", "iterativeCalculationSettings"]);
  const sheets = ((source["sheets"] as Json[] | undefined) ?? []).map((sheet) => {
    const data = ((sheet["data"] as Json[] | undefined) ?? []).map((grid) => ({
      ...pick(grid, ["startRow", "startColumn"]),
      ...(grid["rowData"] ? { rowData: (grid["rowData"] as Json[]).map((row) => ({ values: ((row["values"] as unknown[] | undefined) ?? []).map((cell) => pick(cell, CELL_KEYS)) })) } : {}),
      ...(grid["rowMetadata"] ? { rowMetadata: (grid["rowMetadata"] as unknown[]).map((meta) => pick(meta, ["pixelSize", "hiddenByUser"])) } : {}),
      ...(grid["columnMetadata"] ? { columnMetadata: (grid["columnMetadata"] as unknown[]).map((meta) => pick(meta, ["pixelSize", "hiddenByUser"])) } : {})
    }));
    return {
      properties: pick(sheet["properties"], ["sheetId", "title", "index", "sheetType", "gridProperties", "hidden", "tabColor", "tabColorStyle", "rightToLeft"]),
      data,
      ...pick(sheet, SHEET_KEYS),
      ...(sheet["conditionalFormats"] ? { conditionalFormats: creatableRules(sheet["conditionalFormats"] as Json[]) } : {})
    };
  });
  return {
    properties: { ...properties, title },
    sheets,
    ...(source["namedRanges"] ? { namedRanges: source["namedRanges"] } : {})
  };
}

/** createRequestFrom without the parts most likely to be refused: charts, bands, filters, conditional formats, named
 *  ranges and the theme. */
export function plainRequest(request: Json): Json {
  const without = (value: unknown, drop: string[]): Json => Object.fromEntries(Object.entries((value ?? {}) as Json).filter(([key]) => !drop.includes(key)));
  return {
    ...without(request, ["namedRanges", "properties", "sheets"]),
    properties: without(request["properties"], ["spreadsheetTheme"]),
    sheets: ((request["sheets"] as Json[] | undefined) ?? []).map((sheet) => without(sheet, ["charts", "bandedRanges", "basicFilter", "conditionalFormats"]))
  };
}

// --- Making the sheet ------------------------------------------------------------------------------------------------

let cachedTemplate: { at: number; value: unknown } | null = null;
async function template(client: SheetsClient, now: Date): Promise<unknown> {
  if (cachedTemplate && now.getTime() - cachedTemplate.at < 60 * 60_000) return cachedTemplate.value;
  const value = await client.spreadsheet(SHEET_TEMPLATE_ID);
  cachedTemplate = { at: now.getTime(), value };
  return value;
}
/** Tests only. */
export const resetTemplateCache = () => { cachedTemplate = null; };

async function google(fetcher: Fetch, token: string, url: string, body: unknown, action: string): Promise<Json> {
  const response = await fetcher(url, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    let message = text.slice(0, 200);
    try { message = (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? message; } catch { /* plain text */ }
    throw new Error(`Google could not ${action} (${response.status}): ${message}`);
  }
  return await response.json() as Json;
}

type CreateDb = Parameters<typeof syncGuildSheet>[0];
export interface CreatedSheet { spreadsheetId: string; url: string; added: number; syncError: string | null }

/** Makes the sheet in the signed-in officer's Drive, gives the bot edit access, links it to the server and fills it. */
export async function createLinkedSheet(db: CreateDb, client: SheetsClient, userToken: string, ticket: SheetTicket, fetcher: Fetch, now = new Date()): Promise<CreatedSheet> {
  const requested = `${ticket.title} - Guilded raid sheet`.slice(0, 100);
  const body = createRequestFrom(await template(client, now), requested);
  let created: Json;
  try {
    created = await google(fetcher, userToken, "https://sheets.googleapis.com/v4/spreadsheets", body, "create the sheet");
  } catch (error) {
    // A part of the template Google will not take back on create (a chart, a theme, a filter) must not cost the officer
    // the sheet: try once more with values, formulas, formats, validation and merges only.
    if (!(error instanceof Error) || !/\(400\)/.test(error.message)) throw error;
    console.warn(`sheet-create-full-refused reason=${error.message.slice(0, 300)}`);
    created = await google(fetcher, userToken, "https://sheets.googleapis.com/v4/spreadsheets", plainRequest(body), "create the sheet");
  }
  const spreadsheetId = String(created["spreadsheetId"] ?? "");
  if (!spreadsheetId) throw new Error("Google made no sheet.");
  await google(fetcher, userToken, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}/permissions?sendNotificationEmail=false`,
    { role: "writer", type: "user", emailAddress: client.email }, "share the sheet with the bot");
  const title = String((created["properties"] as Json | undefined)?.["title"] ?? requested);
  await db.sheetLink.upsert({
    where: { guildId: ticket.guildId },
    create: { guildId: ticket.guildId, spreadsheetId, title, linkedBy: ticket.userId },
    update: { spreadsheetId, title, linkedBy: ticket.userId, linkedAt: now, syncedAt: null, lastResult: null, error: null, errorAt: null }
  });
  const url = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
  try {
    const result = await syncGuildSheet(db, client, ticket.guildId, now);
    return { spreadsheetId, url, added: result?.added ?? 0, syncError: null };
  } catch (error) {
    return { spreadsheetId, url, added: 0, syncError: error instanceof Error ? error.message : String(error) };
  }
}
