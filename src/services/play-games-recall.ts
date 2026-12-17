import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseServiceAccount, signedAssertion, type Fetch, type ServiceAccount } from "./google-sheets.js";

// Google Play Games Services Recall for Trash Pull (docs/plans/TRASH_PULL_PLAY_GAMES.md, developer.android.com/games/pgs/recall):
// the phone signed in to Play Games sends a one-time Recall session id with its hello; the hub stores a link from that Play
// Games player to the Trash Pull guest account, and a new phone signed in to the same Play Games player gets the account
// back with no recovery code. The token kept at Google is the account id and key, encrypted with TRASH_PULL_RECALL_SECRET
// (AES-256-GCM, so Google never holds anything readable, as the Recall terms ask); the persona is an HMAC of the id.
// Signed in as a Google service account of the game's own Cloud project (TRASH_PULL_RECALL_ACCOUNT_FILE, else the raid sheet one in
// GOOGLE_SERVICE_ACCOUNT_FILE), which needs access to the
// Trash Pull app in Play Console. Off (null) until both are set.

const SCOPE = "https://www.googleapis.com/auth/androidpublisher";
const TOKEN_URI = "https://oauth2.googleapis.com/token";
const API = "https://games.googleapis.com/games/v1/recall";
const TIMEOUT_MS = 8_000;
// (14 Dec 2026) Google refused every Recall call since it was turned on (about 20 a day in the bot log, each one hashed by
// the log's privacy filter, so the status was lost). A refusal that won't change by retrying (no access, not found) now
// pauses Recall for this long with one log line naming the status; phones simply aren't linked meanwhile.
// (15 Dec 2026) Only an access refusal (401, 403) pauses: it is the bot's own and the same for every phone. A 400 or 404 is about one
// phone's session (stale, expired, malformed) and must not stop Recall for every other player; it is thrown with its code like any error.
export const RECALL_PAUSE_MS = 30 * 60_000;
const PAUSING = new Set([401, 403]);

/** An error that keeps Google's HTTP status as its code (the log's privacy filter keeps numeric codes). */
export class RecallHttpError extends Error {
  constructor(readonly code: number, text: string) { super(`Play Games Recall answered ${code}: ${text.slice(0, 200)}`); this.name = recallErrorName(text); }
}

/** (15 Dec 2026) Every lookup since the code went live answered 410, which says nothing by itself. The log's privacy filter keeps
 *  only an error's class name and numeric code, so Google's error status word (an enum such as FAILED_PRECONDITION, never user
 *  data) goes into the class name: "RecallFailedPreconditionError code=410". Plain RecallHttpError when the body has none. */
export function recallErrorName(body: string): string {
  let status = "";
  try { status = String((JSON.parse(body) as { error?: { status?: unknown } }).error?.status ?? ""); } catch { /* not JSON */ }
  if (!/^[A-Z][A-Z_]{2,30}$/.test(status)) return "RecallHttpError";
  const words = status.toLowerCase().split("_").filter(Boolean).map(word => word[0]!.toUpperCase() + word.slice(1)).join("");
  return `Recall${words.slice(0, 34)}Error`;
}

/** (15 Dec 2026) Every lookup answers 410 with a body that is not Google's usual JSON error, and the log's privacy filter drops the
 *  error message, so this one line says what Google sent: content type, length and Google's own words (its error message and
 *  reason, or the start of a body that isn't JSON). The session id and anything else from the request URL are cut out first. */
export function recallRefusalLine(status: number, contentType: string, body: string, url = ""): string {
  let text = body;
  const decode = (part: string) => { try { return decodeURIComponent(part); } catch { return part; } };
  for (const part of url.split(/[/:?=&]/).filter(piece => piece.length >= 8 && !/^(?:games|googleapis|https?)$/.test(piece))) {
    text = text.split(part).join("[id]").split(decode(part)).join("[id]");
  }
  const clean = (value: unknown, max: number) => String(value ?? "").replace(/[^A-Za-z0-9 .,:;()'"_<>/=!?[\]-]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  let said: string;
  try {
    const error = (JSON.parse(text) as { error?: { message?: unknown; status?: unknown; errors?: { reason?: unknown }[] } }).error;
    said = `json status=${clean(error?.status, 40) || "-"} reason=${clean(error?.errors?.[0]?.reason, 40) || "-"} message="${clean(error?.message, 160)}"`;
  } catch { said = `text="${clean(text, 160)}"`; }
  return `Play Games Recall refused: HTTP ${status}, ${clean(contentType, 60) || "no content type"}, ${body.length} bytes, ${said}`;
}

export interface RecallService {
  /** The Trash Pull account linked to this session's Play Games player, if any. */
  find(sessionId: string): Promise<{ id: string; key: string } | null>;
  /** Link this session's Play Games player to the account (replacing an older link). True when Google stored it. */
  link(sessionId: string, id: string, key: string): Promise<boolean>;
  /** True while Recall is paused after a refusal that retrying won't fix (find gives null, link false, no call to Google). */
  readonly paused?: boolean;
}

const cleanSession = (s: string) => /^[A-Za-z0-9._~+/=-]{8,512}$/.test(s);

export function recallCodec(secret: string) {
  const aesKey = createHash("sha256").update(`${secret}:trash-pull-recall-token`).digest();
  return {
    persona: (id: string) => createHmac("sha256", secret).update(`trash-pull-persona:${id}`).digest("hex"),
    seal(id: string, key: string): string {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", aesKey, iv);
      const body = Buffer.concat([cipher.update(`${id}:${key}`, "utf8"), cipher.final()]);
      return Buffer.concat([iv, body, cipher.getAuthTag()]).toString("base64url");
    },
    open(token: string): { id: string; key: string } | null {
      try {
        const raw = Buffer.from(token, "base64url");
        if (raw.length < 12 + 16 + 3) return null;
        const decipher = createDecipheriv("aes-256-gcm", aesKey, raw.subarray(0, 12));
        decipher.setAuthTag(raw.subarray(raw.length - 16));
        const text = Buffer.concat([decipher.update(raw.subarray(12, raw.length - 16)), decipher.final()]).toString("utf8");
        const m = /^([a-f0-9]{16}):([a-f0-9]{16,128})$/.exec(text);
        return m ? { id: m[1]!, key: m[2]! } : null;
      } catch { return null; }
    }
  };
}

export function createRecall(account: ServiceAccount, secret: string, fetcher: Fetch = fetch as unknown as Fetch, clock: () => Date = () => new Date()): RecallService {
  const codec = recallCodec(secret);
  let token: { value: string; expiresAt: number } | null = null;
  let pausedUntil = 0;
  const paused = () => pausedUntil > clock().getTime();

  async function accessToken(): Promise<string> {
    const now = clock();
    if (token && token.expiresAt - 60_000 > now.getTime()) return token.value;
    const response = await fetcher(account.token_uri ?? TOKEN_URI, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: signedAssertion(account, now, SCOPE) }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (!response.ok) throw Object.assign(new Error(`Google refused the bot's sign-in for Play Games Recall (${response.status}).`), { code: response.status });
    const body = await response.json() as { access_token?: string; expires_in?: number };
    if (!body.access_token) throw new Error("Google gave the bot no access token for Play Games Recall.");
    token = { value: body.access_token, expiresAt: now.getTime() + (body.expires_in ?? 3600) * 1000 };
    return token.value;
  }

  async function call(url: string, body?: unknown): Promise<unknown> {
    const response = await fetcher(url, {
      method: body ? "POST" : "GET",
      headers: { authorization: `Bearer ${await accessToken()}`, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (!response.ok) {
      const text = (await response.text().catch(() => "")).slice(0, 4000);
      if (PAUSING.has(response.status)) {
        pausedUntil = clock().getTime() + RECALL_PAUSE_MS;
        console.warn(`Play Games Recall paused for ${RECALL_PAUSE_MS / 60_000} min: Google answered ${response.status} (check the bot service account's access to Trash Pull in Play Console).`);
      }
      console.warn(recallRefusalLine(response.status, (response as { headers?: { get?(name: string): string | null } }).headers?.get?.("content-type") ?? "", text, url));
      throw new RecallHttpError(response.status, text);
    }
    return response.json();
  }

  return {
    get paused() { return paused(); },
    async find(sessionId) {
      if (!cleanSession(sessionId) || paused()) return null;
      const body = await call(`${API}/tokens/${encodeURIComponent(sessionId)}`) as { tokens?: { token?: string }[] };
      for (const t of body.tokens ?? []) {
        const found = typeof t.token === "string" ? codec.open(t.token) : null;
        if (found) return found;
      }
      return null;
    },
    async link(sessionId, id, key) {
      if (!cleanSession(sessionId) || paused()) return false;
      const body = await call(`${API}:linkPersona`, {
        sessionId, persona: codec.persona(id), token: codec.seal(id, key),
        cardinalityConstraint: "ONE_PERSONA_TO_ONE_PLAYER", conflictingLinksResolutionPolicy: "CREATE_NEW_LINK"
      }) as { state?: string };
      return body.state === "LINK_CREATED";
    }
  };
}

/** From the environment: TRASH_PULL_RECALL_ACCOUNT_FILE (else GOOGLE_SERVICE_ACCOUNT_FILE) and TRASH_PULL_RECALL_SECRET (32+ characters).
 *  Null when either is missing. (17 Dec 2026) Google answered every lookup "Passed Recall session id is invalid" (410) while the bot
 *  signed in as the raid sheet account, which lives in another Google Cloud project than the one Trash Pull's Play Games is linked to;
 *  TRASH_PULL_RECALL_ACCOUNT_FILE names a service account of the game's own project (trash-pull). */
export function recallFromEnv(env: NodeJS.ProcessEnv = process.env): RecallService | null {
  const file = (env["TRASH_PULL_RECALL_ACCOUNT_FILE"]?.trim() || env["GOOGLE_SERVICE_ACCOUNT_FILE"]?.trim());
  const secret = env["TRASH_PULL_RECALL_SECRET"]?.trim();
  if (!file || !secret) return null;
  if (secret.length < 32) { console.error("TRASH_PULL_RECALL_SECRET is shorter than 32 characters: Play Games Recall stays off."); return null; }
  try { return createRecall(parseServiceAccount(readFileSync(file, "utf8")), secret); } catch (error) {
    console.error("Play Games Recall stays off: the Google service account file could not be read.", error);
    return null;
  }
}
