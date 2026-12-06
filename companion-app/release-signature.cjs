"use strict";
// Signed releases (9.5.12, owner decision 4 December 2026). The website's releases.json names the bytes the companion may
// install: the companion installer (version, size, SHA-256) and the addon zips (SHA-256). Its "guilded.signature" is an
// Ed25519 signature, made with the owner's private key (scripts/release-sign.mjs), over exactly those fields; the companion
// carries the public key (release-keys.cjs) and checks it before it trusts a checksum. A downloaded file must then match that
// checksum, so a changed feed or a changed file is refused either way.
//
// Only those fields are signed: CurseForge links, Store versions and the like can be edited without signing again.
// Statuses: "valid"; "invalid" (a listed key, a wrong signature: always refused); "missing", "unknown-key" (signed with a key
// this build does not list) and "no-keys" (this build lists none) are accepted and logged until enforcement is on.
const crypto = require("node:crypto");

const DOMAIN = "guilded-release-v1";
// The DER prefix of an Ed25519 SubjectPublicKeyInfo; the 32 raw key bytes follow it.
const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

/** The key id of a raw base64 public key: the first 16 hex digits of its SHA-256. */
function keyIdOf(publicKeyBase64) {
  return crypto.createHash("sha256").update(Buffer.from(String(publicKeyBase64), "base64")).digest("hex").slice(0, 16);
}
function publicKeyObject(publicKeyBase64) {
  const raw = Buffer.from(String(publicKeyBase64), "base64");
  if (raw.length !== 32) throw new Error("An Ed25519 public key is 32 bytes.");
  return crypto.createPublicKey({ key: Buffer.concat([SPKI_PREFIX, raw]), format: "der", type: "spki" });
}

/**
 * The exact text that is signed for a releases.json "guilded" block: the domain line, then canonical JSON of the companion
 * installer (version, size, sha256; a missing size is null) and the addon zips sorted by name. null when there is nothing to sign.
 */
function signedMessage(guilded) {
  if (!guilded || typeof guilded !== "object") return null;
  const direct = guilded.companionDirect && typeof guilded.companionDirect === "object" ? guilded.companionDirect : null;
  const zips = guilded.addonZips && typeof guilded.addonZips === "object" && !Array.isArray(guilded.addonZips) ? guilded.addonZips : {};
  const companion = direct ? { version: String(direct.version ?? ""), size: Number.isInteger(direct.size) ? direct.size : null, sha256: String(direct.sha256 ?? "") } : null;
  const addonZips = Object.keys(zips).sort().map((name) => [name, String(zips[name])]);
  if (!companion && !addonZips.length) return null;
  return `${DOMAIN}\n${JSON.stringify({ companion, addonZips })}`;
}

/** Signs `guilded` with a private key (a KeyObject or PEM); returns the signature block to store as guilded.signature. */
function signRelease(guilded, privateKey) {
  const message = signedMessage(guilded);
  if (!message) throw new Error("releases.json has no companion installer or addon zip to sign.");
  const key = typeof privateKey === "string" || Buffer.isBuffer(privateKey) ? crypto.createPrivateKey(privateKey) : privateKey;
  const raw = crypto.createPublicKey(key).export({ format: "der", type: "spki" }).subarray(SPKI_PREFIX.length);
  return { alg: "ed25519", keyId: keyIdOf(raw.toString("base64")), value: crypto.sign(null, Buffer.from(message, "utf8"), key).toString("base64") };
}

/**
 * Checks guilded.signature against `keys` ([{ id?, publicKey }], raw base64).
 * @returns {{ status: "valid" | "invalid" | "missing" | "unknown-key" | "no-keys", keyId?: string }}
 */
function verifyRelease(guilded, keys) {
  const signature = guilded?.signature;
  const message = signedMessage(guilded);
  if (!signature || typeof signature !== "object" || !message) return { status: "missing" };
  const keyId = typeof signature.keyId === "string" ? signature.keyId : "";
  if (signature.alg !== "ed25519" || typeof signature.value !== "string" || !/^[A-Za-z0-9+/]{86}==$/.test(signature.value)) return { status: "invalid", keyId };
  const usable = (Array.isArray(keys) ? keys : []).filter((entry) => entry && typeof entry.publicKey === "string");
  if (!usable.length) return { status: "no-keys", keyId };
  const key = usable.find((entry) => keyIdOf(entry.publicKey) === keyId);
  if (!key) return { status: "unknown-key", keyId };
  let ok = false;
  try { ok = crypto.verify(null, Buffer.from(message, "utf8"), publicKeyObject(key.publicKey), Buffer.from(signature.value, "base64")); } catch { ok = false; }
  return { status: ok ? "valid" : "invalid", keyId };
}

/** Whether signatures are required: the build switch, or the website feed asking for it (it can turn it on, never off). Needs a key. */
function enforced(guilded, { keys, require: required } = {}) {
  if (!(Array.isArray(keys) && keys.length)) return false;
  return required === true || guilded?.requireSignature === true;
}

/**
 * The decision for a release feed: { accept, status, enforced, note }. `note` is one English line for startup.log when the
 * release is accepted without a valid signature or refused. Defaults to the keys and switch of this build.
 */
function checkRelease(guilded, { keys = require("./release-keys.cjs").RELEASE_PUBLIC_KEYS, require: required = require("./release-keys.cjs").REQUIRE_RELEASE_SIGNATURE } = {}) {
  const result = verifyRelease(guilded, keys);
  const strict = enforced(guilded, { keys, require: required });
  if (result.status === "valid") return { accept: true, status: "valid", enforced: strict, note: null };
  if (result.status === "invalid") return { accept: false, status: "invalid", enforced: strict, note: "the release signature does not match: refused" };
  const why = { missing: "the release is not signed", "unknown-key": `the release is signed with a key this companion does not know (${result.keyId || "no id"})`, "no-keys": "this companion has no release key to check the signature with" }[result.status];
  return strict ? { accept: false, status: result.status, enforced: true, note: `${why}: refused (signatures are required)` }
    : { accept: true, status: result.status, enforced: false, note: `${why}: accepted (signatures are not required yet)` };
}

/** Whether this build's own switch requires signatures (no feed needed): used for files downloaded earlier. */
function buildRequiresSignature(options = {}) {
  return enforced(null, { keys: options.keys ?? require("./release-keys.cjs").RELEASE_PUBLIC_KEYS, require: options.require ?? require("./release-keys.cjs").REQUIRE_RELEASE_SIGNATURE });
}

/** A release from somewhere with no signature at all (GitHub's own checksums): accepted only while signatures are not required. */
function unsignedSourceAllowed(guilded = null, options = {}) {
  const keys = options.keys ?? require("./release-keys.cjs").RELEASE_PUBLIC_KEYS;
  const required = options.require ?? require("./release-keys.cjs").REQUIRE_RELEASE_SIGNATURE;
  return !enforced(guilded, { keys, require: required });
}

module.exports = { DOMAIN, keyIdOf, publicKeyObject, signedMessage, signRelease, verifyRelease, enforced, checkRelease, unsignedSourceAllowed, buildRequiresSignature };
