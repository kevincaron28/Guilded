// The companion API's request guards: the failed-login throttle, the client address and the upload body reader.
// Moved verbatim out of companion-api.ts (which re-exports every name); no behaviour change.
import type { IncomingMessage } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { networkKey } from "./services/companion-device.js";

// Failed-login throttle, because on a server this API is reachable from the
// internet: 10 bad tokens from one address in 10 minutes locks it out for
// the rest of that window. `x-forwarded-for` is trusted as the client address
// only when the direct connection itself comes from loopback — per
// docs/DEPLOY_ORACLE.md, Caddy is the only thing allowed to reach this API
// (COMPANION_API_HOST=127.0.0.1), so a real remote peer can never be
// loopback. This stops a direct client from picking its own throttle key.
const FAILURE_WINDOW_MS = 10 * 60_000;
const MAX_FAILURES = 10;
const MAX_TRACKED_ADDRESSES = 5_000;
const failures = new Map<string, number[]>();
const revocationRequests = new Map<string, { startedAt: number; count: number }>();

export function allowCompanionRevocation(address: string, now = Date.now()): boolean {
  let bucket = revocationRequests.get(address);
  if (!bucket || now - bucket.startedAt >= 60_000) {
    if (!bucket && revocationRequests.size >= MAX_TRACKED_ADDRESSES) revocationRequests.delete(revocationRequests.keys().next().value!);
    bucket = { startedAt: now, count: 0 };
    revocationRequests.set(address, bucket);
  }
  if (bucket.count >= 30) return false;
  bucket.count++;
  return true;
}

function isTrustedProxyPeer(remoteAddress: string | undefined): boolean {
  const address = remoteAddress?.replace(/^::ffff:/, "");
  return address === "127.0.0.1" || address === "::1";
}

// Every request reaches the bot through the Cloudflare Worker and Caddy, so the peer is always
// loopback. The Worker puts the real caller in `x-guilded-client-ip` and proves it is the Worker
// with `x-guilded-origin` (the shared origin token). Both must be present and the token must match
// GUILDED_ORIGIN_TOKEN; otherwise the header is ignored and `x-forwarded-for` is used as before.
function originTokenMatches(supplied: string | undefined): boolean {
  const configured = process.env["GUILDED_ORIGIN_TOKEN"];
  if (!configured || !supplied) return false;
  const a = Buffer.from(supplied);
  const b = Buffer.from(configured);
  return a.length === b.length && timingSafeEqual(a, b);
}

function singleHeader(value: string | string[] | undefined): string | undefined {
  return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
}

// A credential worth counting a failure against: a plausible length and character set. An empty or
// absent credential is not a guess, so it never feeds the lockout.
export function wellFormedCredential(value: unknown): boolean {
  const text = Array.isArray(value) ? value[0] : value;
  return typeof text === "string" && text.length >= 8 && text.length <= 512 && /^[!-~]+$/.test(text);
}

export function clientAddress(request: IncomingMessage): string {
  const peer = request.socket.remoteAddress;
  if (isTrustedProxyPeer(peer)) {
    const workerIp = singleHeader(request.headers["x-guilded-client-ip"]);
    if (workerIp && /^[0-9a-fA-F:.]{2,45}$/.test(workerIp) && originTokenMatches(singleHeader(request.headers["x-guilded-origin"]))) return workerIp;
    const forwarded = request.headers["x-forwarded-for"];
    const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0]?.trim();
    if (first) return first;
  }
  return peer || "unknown";
}

// Lockouts and per-address limits count by network (networkKey: an IPv4 address, or the /64 of an IPv6 address), since
// one IPv6 home or machine holds a whole /64 and could otherwise rotate addresses past every limit (audit 3 Dec 2026).
export function isLockedOut(address: string, now = Date.now()): boolean {
  const key = networkKey(address);
  const recent = (failures.get(key) ?? []).filter((at) => now - at < FAILURE_WINDOW_MS);
  if (recent.length === 0) failures.delete(key);
  else failures.set(key, recent);
  return recent.length >= MAX_FAILURES;
}

export function recordFailure(address: string, now = Date.now()): void {
  const key = networkKey(address);
  const recent = [...(failures.get(key) ?? []).filter((at) => now - at < FAILURE_WINDOW_MS), now];
  if (!failures.has(key) && failures.size >= MAX_TRACKED_ADDRESSES) {
    const oldest = failures.keys().next().value;
    if (oldest !== undefined) failures.delete(oldest);
  }
  failures.set(key, recent);
}

export function resetFailures(): void {
  failures.clear();
  revocationRequests.clear();
}

// Uploads are at most 1 MB as sent. A gzip upload (newer companions) may unpack to 8 MB.
const MAX_BODY_BYTES = 1_000_000;
const MAX_UNPACKED_BYTES = 8_000_000;
export class BodyTooLargeError extends Error {}

export async function readBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += Buffer.byteLength(chunk);
    chunks.push(Buffer.from(chunk));
    if (size > MAX_BODY_BYTES) throw new BodyTooLargeError("Request body is too large.");
  }
  let raw = Buffer.concat(chunks);
  const encoding = String(request.headers["content-encoding"] ?? "").trim().toLowerCase();
  // JSON never starts with the gzip magic bytes, so a proxy that drops the header changes nothing.
  const gzipped = raw.length >= 2 && raw[0] === 0x1f && raw[1] === 0x8b;
  if (encoding === "gzip" || (!encoding && gzipped)) {
    try { raw = gunzipSync(raw, { maxOutputLength: MAX_UNPACKED_BYTES }); }
    catch (error) {
      if (error instanceof RangeError || (error as { code?: string }).code === "ERR_BUFFER_TOO_LARGE") throw new BodyTooLargeError("Request body is too large.");
      throw new SyntaxError("The compressed upload could not be read.", { cause: error });
    }
  } else if (encoding && encoding !== "identity") {
    throw new SyntaxError("Unsupported content encoding.");
  }
  return JSON.parse(raw.toString("utf8"));
}
