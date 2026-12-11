import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";

// A small Google Sheets client for the raid sheet sync (services/sheet-sync.ts), signed in as a Google
// service account. No Google library: a service account signs a JWT with its private key (RS256) and
// trades it for a one-hour access token, then the Sheets REST API takes plain JSON.
// The key file's path is GOOGLE_SERVICE_ACCOUNT_FILE (docs/RAID_SHEET_SYNC.md); the key itself never
// leaves the server and is never logged.

export interface ServiceAccount { client_email: string; private_key: string; token_uri?: string | undefined }

const SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const TOKEN_URI = "https://oauth2.googleapis.com/token";
const API = "https://sheets.googleapis.com/v4/spreadsheets";
const TIMEOUT_MS = 20_000;

export type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string | undefined; signal?: AbortSignal }) =>
  Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>;

export interface SheetsClient {
  /** The address officers share their sheet with. */
  readonly email: string;
  /** Tab titles of a spreadsheet, and its own title. */
  tabs(spreadsheetId: string): Promise<{ title: string; tabs: string[] }>;
  /** Each range's cells as the sheet stores them (formulas as "=...", numbers as numbers). */
  read(spreadsheetId: string, ranges: string[]): Promise<unknown[][][]>;
  /** Writes cells as if typed (dates and percentages are parsed by the sheet). */
  write(spreadsheetId: string, data: { range: string; values: unknown[][] }[]): Promise<void>;
  /** The whole spreadsheet with its cells, formats and rules (the template a new sheet is built from). */
  spreadsheet(spreadsheetId: string): Promise<unknown>;
}

export function parseServiceAccount(text: string): ServiceAccount {
  const value = JSON.parse(text) as Partial<ServiceAccount>;
  if (typeof value.client_email !== "string" || typeof value.private_key !== "string" || !value.private_key.includes("PRIVATE KEY")) {
    throw new Error("The Google service account file has no client_email or private_key.");
  }
  return { client_email: value.client_email, private_key: value.private_key, token_uri: value.token_uri };
}

const base64url = (input: string | Buffer) => Buffer.from(input).toString("base64url");

/** The signed request for an access token (RFC 7523), valid for one hour from `now`. */
export function signedAssertion(account: ServiceAccount, now: Date, scope: string = SCOPE): string {
  const iat = Math.floor(now.getTime() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(JSON.stringify({ iss: account.client_email, scope, aud: account.token_uri ?? TOKEN_URI, iat, exp: iat + 3600 }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  return `${header}.${claims}.${base64url(signer.sign(account.private_key))}`;
}

/** The spreadsheet id from a sheet link (or the bare id). Null when it is neither. */
export function spreadsheetIdFrom(input: string): string | null {
  const text = input.trim();
  const fromUrl = /\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/.exec(text);
  if (fromUrl?.[1]) return fromUrl[1];
  return /^[A-Za-z0-9_-]{20,}$/.test(text) ? text : null;
}

const quoteTab = (tab: string) => `'${tab.replace(/'/g, "''")}'`;
export const a1 = (tab: string, range: string) => `${quoteTab(tab)}!${range}`;

/** What Google answered, kept short: a 403 means the sheet is not shared with the bot. */
async function failure(response: { status: number; text(): Promise<string> }, action: string): Promise<Error> {
  const body = await response.text().catch(() => "");
  let message = body.slice(0, 200);
  try { message = (JSON.parse(body) as { error?: { message?: string } }).error?.message ?? message; } catch { /* plain text */ }
  if (response.status === 403) return new Error(`Google refused to ${action}: share the sheet with the bot's address as an editor.`);
  if (response.status === 404) return new Error(`Google found no such sheet (${action}). Check the link.`);
  return new Error(`Google could not ${action} (${response.status}): ${message}`);
}

export function createSheetsClient(account: ServiceAccount, fetcher: Fetch = fetch as unknown as Fetch, clock: () => Date = () => new Date()): SheetsClient {
  let token: { value: string; expiresAt: number } | null = null;

  async function accessToken(): Promise<string> {
    const now = clock();
    if (token && token.expiresAt - 60_000 > now.getTime()) return token.value;
    const response = await fetcher(account.token_uri ?? TOKEN_URI, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: signedAssertion(account, now) }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (!response.ok) throw await failure(response, "sign the bot in");
    const body = await response.json() as { access_token?: string; expires_in?: number };
    if (!body.access_token) throw new Error("Google gave the bot no access token.");
    token = { value: body.access_token, expiresAt: now.getTime() + (body.expires_in ?? 3600) * 1000 };
    return token.value;
  }

  async function call(url: string, action: string, init: { method?: string; body?: unknown } = {}): Promise<unknown> {
    const response = await fetcher(url, {
      method: init.method ?? "GET",
      headers: { authorization: `Bearer ${await accessToken()}`, ...(init.body ? { "content-type": "application/json" } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (!response.ok) throw await failure(response, action);
    return response.json();
  }

  return {
    email: account.client_email,
    async tabs(spreadsheetId) {
      const body = await call(`${API}/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties.title`, "open the sheet") as
        { properties?: { title?: string }; sheets?: { properties?: { title?: string } }[] };
      return { title: body.properties?.title ?? "", tabs: (body.sheets ?? []).map((sheet) => sheet.properties?.title ?? "").filter(Boolean) };
    },
    async read(spreadsheetId, ranges) {
      if (ranges.length === 0) return [];
      const query = new URLSearchParams({ valueRenderOption: "FORMULA", dateTimeRenderOption: "FORMATTED_STRING" });
      for (const range of ranges) query.append("ranges", range);
      const body = await call(`${API}/${encodeURIComponent(spreadsheetId)}/values:batchGet?${query}`, "read the sheet") as { valueRanges?: { values?: unknown[][] }[] };
      return ranges.map((_, index) => body.valueRanges?.[index]?.values ?? []);
    },
    async spreadsheet(spreadsheetId) {
      return call(`${API}/${encodeURIComponent(spreadsheetId)}?includeGridData=true`, "read the template");
    },
    async write(spreadsheetId, data) {
      if (data.length === 0) return;
      await call(`${API}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`, "write the sheet", { method: "POST", body: { valueInputOption: "USER_ENTERED", data } });
    }
  };
}

let shared: SheetsClient | null | undefined;
/** The bot's client, from GOOGLE_SERVICE_ACCOUNT_FILE. Null when the file is not set (the feature is off). */
export function sheetsClientFromEnv(path = process.env["GOOGLE_SERVICE_ACCOUNT_FILE"]?.trim()): SheetsClient | null {
  if (shared !== undefined) return shared;
  shared = path ? createSheetsClient(parseServiceAccount(readFileSync(path, "utf8"))) : null;
  return shared;
}
