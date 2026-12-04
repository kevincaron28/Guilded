import { createRequire } from "node:module";
import { generateKeyPairSync, createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { insideRepo, sign, verify } from "../scripts/release-sign.mjs";

// Signed releases (companion-app/release-signature.cjs, scripts/release-sign.mjs, 9.5.12).
const require = createRequire(import.meta.url);
const signature = require("../companion-app/release-signature.cjs");
const updates = require("../companion-app/update-check.cjs");
const installer = require("../companion-app/addon-installer.cjs");
const releaseKeys = require("../companion-app/release-keys.cjs");

function keyPair() {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const raw = publicKey.export({ format: "der", type: "spki" }).subarray(12).toString("base64");
  return { privateKey, keys: [{ id: signature.keyIdOf(raw), publicKey: raw }] };
}
const zip = Buffer.from("not really a zip");
const zipSha = createHash("sha256").update(zip).digest("hex");
const feed = () => ({
  github: { version: "9.6.0", url: "https://github.com/kevincaron28/Guilded/releases/tag/v9.6.0" },
  companionDirect: { version: "9.6.0", size: 1000, sha256: "a".repeat(64) },
  addonZips: { "Guilded-v9.6.0-forever.zip": zipSha },
  curseforge: { version: "9.6.0" }
});

describe("the signed message", () => {
  it("covers the installer and the addon zips, not the links that are edited by hand", () => {
    const { privateKey, keys } = keyPair();
    const block = feed();
    const signed = { ...block, signature: signature.signRelease(block, privateKey) };
    expect(signature.verifyRelease(signed, keys).status).toBe("valid");
    expect(signature.verifyRelease({ ...signed, curseforge: { version: "9.6.1" }, microsoftStore: { version: "9.5.9" } }, keys).status).toBe("valid");
    expect(signature.verifyRelease({ ...signed, companionDirect: { ...block.companionDirect, sha256: "b".repeat(64) } }, keys).status).toBe("invalid");
    expect(signature.verifyRelease({ ...signed, addonZips: { ...block.addonZips, "Evil.zip": "c".repeat(64) } }, keys).status).toBe("invalid");
    expect(signature.verifyRelease(block, keys).status).toBe("missing");
    expect(signature.verifyRelease(signed, keyPair().keys).status).toBe("unknown-key");
    expect(signature.verifyRelease(signed, []).status).toBe("no-keys");
  });

  it("accepts and logs an unsigned release until signatures are required, and always refuses a wrong one", () => {
    const { privateKey, keys } = keyPair();
    const block = feed();
    expect(signature.checkRelease(block, { keys, require: false })).toMatchObject({ accept: true, status: "missing", note: expect.stringContaining("accepted") });
    expect(signature.checkRelease(block, { keys, require: true })).toMatchObject({ accept: false, note: expect.stringContaining("refused") });
    // The website feed can turn enforcement on, never off.
    expect(signature.checkRelease({ ...block, requireSignature: true }, { keys, require: false }).accept).toBe(false);
    expect(signature.checkRelease({ ...block, requireSignature: false }, { keys, require: true }).accept).toBe(false);
    const tampered = { ...block, signature: signature.signRelease(block, privateKey), addonZips: {} };
    expect(signature.checkRelease(tampered, { keys, require: false })).toMatchObject({ accept: false, status: "invalid" });
    // No key in the build: enforcement cannot lock every member out.
    expect(signature.checkRelease(block, { keys: [], require: true }).accept).toBe(true);
  });

  it("ships with no key and enforcement off until the owner adds theirs", () => {
    expect(Array.isArray(releaseKeys.RELEASE_PUBLIC_KEYS)).toBe(true);
    for (const key of releaseKeys.RELEASE_PUBLIC_KEYS) expect(Buffer.from(key.publicKey, "base64")).toHaveLength(32);
    if (releaseKeys.REQUIRE_RELEASE_SIGNATURE) expect(releaseKeys.RELEASE_PUBLIC_KEYS.length).toBeGreaterThan(0);
  });

  it("the published site/releases.json is never signed wrongly", () => {
    const published = JSON.parse(readFileSync("site/releases.json", "utf8")).guilded;
    expect(signature.verifyRelease(published, releaseKeys.RELEASE_PUBLIC_KEYS).status).not.toBe("invalid");
  });
});

const response = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body, headers: { get: () => null } });
describe("the companion update check", () => {
  it("uses the website installer when the signature matches, and refuses it when it does not", async () => {
    const { privateKey, keys } = keyPair();
    const block = feed();
    const good = { guilded: { ...block, signature: signature.signRelease(block, privateKey) } };
    const fetchGood = async () => response(good);
    const ok = await updates.fetchLatestRelease(fetchGood, () => {}, { keys, require: true });
    expect(ok).toMatchObject({ version: "9.6.0", source: "website", signature: "valid", installer: { sha256: "a".repeat(64) } });
    const bad = { guilded: { ...good.guilded, companionDirect: { ...block.companionDirect, sha256: "b".repeat(64) } } };
    const reasons: string[] = [];
    const fetchBad = async (url: string) => (String(url).includes("api.github.com") ? response({}, 503) : response(bad));
    expect(await updates.fetchLatestRelease(fetchBad, (text: string) => reasons.push(text), { keys, require: false })).toBeNull();
    expect(reasons.join(" ")).toContain("does not match");
  });

  it("keeps the old behaviour for an unsigned feed, and logs it", async () => {
    const { keys } = keyPair();
    const reasons: string[] = [];
    const found = await updates.fetchLatestRelease(async () => response({ guilded: feed() }), (text: string) => reasons.push(text), { keys, require: false });
    expect(found).toMatchObject({ source: "website", installer: { sha256: "a".repeat(64) }, signatureNote: expect.stringContaining("not signed: accepted") });
    expect(found.signature).toBeUndefined();
    expect(reasons).toEqual([]);
  });

  it("drops GitHub's unsigned installer once signatures are required", async () => {
    const { keys } = keyPair();
    const github = { tag_name: "v9.6.0", html_url: "https://github.com/kevincaron28/Guilded/releases/tag/v9.6.0", assets: [{ name: "Guilded.Companion.Setup.9.6.0.exe", browser_download_url: "https://github.com/kevincaron28/Guilded/releases/download/v9.6.0/Guilded.Companion.Setup.9.6.0.exe", digest: `sha256:${"d".repeat(64)}`, size: 1000 }] };
    const fetchGithubOnly = async (url: string) => (String(url).includes("api.github.com") ? response(github) : response({}, 503));
    expect((await updates.fetchLatestRelease(fetchGithubOnly, () => {}, { keys, require: false })).installer).toBeTruthy();
    const strict = await updates.fetchLatestRelease(fetchGithubOnly, () => {}, { keys, require: true });
    expect(strict).toMatchObject({ version: "9.6.0", source: "github" });
    expect(strict.installer).toBeUndefined();
  });
});

describe("the addon install", () => {
  const addon = { folder: "C:\\WoW\\_forever_\\Interface\\AddOns\\Guilded", expected: "forever", status: "ok", version: "9.5.0", extras: [] };
  it("refuses a wrong signature before downloading, and an unsigned GitHub checksum once signatures are required", async () => {
    const { privateKey, keys } = keyPair();
    const block = feed();
    const tampered = { guilded: { ...block, signature: signature.signRelease(block, privateKey), addonZips: { "Guilded-v9.6.0-forever.zip": "e".repeat(64) } } };
    const fetched: string[] = [];
    const fetchImpl = async (url: string) => { fetched.push(String(url)); return response(tampered); };
    let backedUp = 0;
    await expect(installer.installAddon({ addon, companionVersion: "9.6.0", fetchImpl, beforeInstall: async () => { backedUp++; }, signature: { keys, require: false } })).rejects.toThrow(/signature did not match/);
    expect(fetched.every((url) => url.endsWith("releases.json"))).toBe(true);
    expect(backedUp).toBe(0);
    const unsigned = async () => response({ guilded: feed() });
    await expect(installer.installAddon({ addon, companionVersion: "9.7.0", fetchImpl: unsigned, signature: { keys, require: true } })).rejects.toThrow(/not signed/);
  });

  it("copies the saved files before installing a signed zip", async () => {
    const { privateKey, keys } = keyPair();
    const block = feed();
    const good = { guilded: { ...block, signature: signature.signRelease(block, privateKey) } };
    const order: string[] = [];
    const fetchImpl = async (url: string) => {
      if (String(url).endsWith("releases.json")) return response(good);
      order.push("download");
      return { ok: true, status: 200, headers: { get: () => null }, arrayBuffer: async () => zip };
    };
    // The zip itself is not a real zip: the install stops at reading it, after the checksum matched and the copy was made.
    await expect(installer.installAddon({ addon, companionVersion: "9.6.0", fetchImpl, beforeInstall: async () => { order.push("backup"); }, signature: { keys, require: true } })).rejects.toThrow(/not a zip/);
    expect(order).toEqual(["backup", "download"]);
  });
});

describe("scripts/release-sign.mjs", () => {
  it("never accepts a key path inside the repository", () => {
    expect(insideRepo("site/releases.json")).toBe(true);
    expect(insideRepo(join(tmpdir(), "key.pem"))).toBe(false);
    expect(() => sign("site/releases.json", "secrets/key.pem")).toThrow(/outside the repository/);
  });

  it("signs a feed file in place (only the signature changes) and verifies it", () => {
    const dir = mkdtempSync(join(tmpdir(), "guilded-sign-"));
    try {
      const { privateKey, keys } = keyPair();
      const keyFile = join(dir, "key.pem");
      writeFileSync(keyFile, privateKey.export({ format: "pem", type: "pkcs8" }));
      const file = join(dir, "releases.json");
      writeFileSync(file, JSON.stringify({ guilded: feed() }, null, 2) + "\n");
      const made = sign(file, keyFile);
      expect(made.check).not.toBe("valid"); // not one of the companion's built-in keys
      const written = JSON.parse(readFileSync(file, "utf8"));
      expect(written.guilded.curseforge).toEqual(feed().curseforge);
      expect(verify(file, { requireValid: true, keys })).toMatchObject({ status: "valid", ok: true });
      written.guilded.addonZips["Guilded-v9.6.0-forever.zip"] = "f".repeat(64);
      writeFileSync(file, JSON.stringify(written, null, 2) + "\n");
      expect(verify(file, { keys })).toMatchObject({ status: "invalid", ok: false });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
