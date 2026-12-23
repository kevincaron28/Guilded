import { createRequire } from "node:module";
import { generateKeyPairSync, createHash, type KeyObject } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { insideRepo, missingAddonZips, sign, unlistedAddonVersions, verify } from "../scripts/release-sign.mjs";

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

// Enforcement on, end to end: signed feed -> checked download -> staged installer -> install decision; and the addon install.
describe("signatures required, end to end", () => {
  const installerBytes = Buffer.from("installer 9.6.0 bytes");
  const installerSha = createHash("sha256").update(installerBytes).digest("hex");

  /** A one-file stored zip holding Guilded/Guilded.toc. */
  function addonZip() {
    const name = Buffer.from("Guilded/Guilded.toc"), data = Buffer.from("## Version: 9.6.0\n");
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(name.length, 28);
    const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 10); end.writeUInt32LE(local.length + name.length + data.length, 16);
    return Buffer.concat([local, name, data, central, name, end]);
  }
  function signedFeed(privateKey: KeyObject, zipBytes: Buffer) {
    const block = {
      companionDirect: { version: "9.6.0", size: installerBytes.length, sha256: installerSha },
      addonZips: { "Guilded-v9.6.0-forever.zip": createHash("sha256").update(zipBytes).digest("hex") }
    };
    return { guilded: { ...block, signature: signature.signRelease(block, privateKey) } };
  }

  it("downloads and installs a signed installer, and drops one staged without a signature", async () => {
    const dir = mkdtempSync(join(tmpdir(), "guilded-signed-"));
    try {
      const { privateKey, keys } = keyPair();
      const feedBody = signedFeed(privateKey, addonZip());
      const found = await updates.fetchLatestRelease(async () => response(feedBody), () => {}, { keys, require: true });
      expect(found).toMatchObject({ signature: "valid", signatureRequired: true, installer: { sha256: installerSha } });
      const decision = updates.decideAutoUpdate({ store: false, packaged: true, platform: "win32", enabled: true, current: "9.5.0", latest: found, pending: undefined });
      expect(decision).toMatchObject({ action: "download", update: { signature: "valid" } });
      const target = join(dir, decision.update.installer.name);
      await updates.downloadInstaller(decision.update.installer, target, { fetchImpl: async () => ({ ok: true, status: 200, headers: { get: () => null }, body: [installerBytes] }) });
      const pending = { version: "9.6.0", file: target, sha256: installerSha, attempts: 0 };
      expect(updates.inspectPending({ pending: { ...pending, signed: true }, current: "9.5.0", directory: dir, requireSigned: true })).toMatchObject({ action: "install" });
      expect(updates.inspectPending({ pending, current: "9.5.0", directory: dir, requireSigned: true })).toEqual({ action: "clear", reason: "unsigned" });
      expect(updates.signatureRequired(found)).toBe(true);
      expect(updates.signatureRequired(null)).toBe(true); // this build requires signatures (9.6.0)
      expect(updates.signatureRequired(null, { keys, require: false })).toBe(false);
      // Enforcement off: the same download installs as before.
      expect(updates.inspectPending({ pending, current: "9.5.0", directory: dir })).toMatchObject({ action: "install" });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it("installs a signed addon zip, refuses other bytes, and says why an unlisted version is refused", async () => {
    const dir = mkdtempSync(join(tmpdir(), "guilded-signed-addon-"));
    try {
      const { privateKey, keys } = keyPair();
      const zipBytes = addonZip();
      const feedBody = signedFeed(privateKey, zipBytes);
      const folder = join(dir, "Interface", "AddOns", "Guilded");
      const addon = { folder, expected: "forever", status: "not-installed", extras: [] };
      const fetchWith = (served: Buffer) => async (url: string) => (String(url).endsWith("releases.json") ? response(feedBody)
        : { ok: true, status: 200, headers: { get: () => null }, arrayBuffer: async () => served });
      await expect(installer.installAddon({ addon, companionVersion: "9.6.0", fetchImpl: fetchWith(Buffer.from("tampered")), signature: { keys, require: true } })).rejects.toThrow(/did not match the release checksum/);
      const result = await installer.installAddon({ addon, companionVersion: "9.6.0", fetchImpl: fetchWith(zipBytes), signature: { keys, require: true } });
      expect(result.version).toBe("9.6.0");
      expect(readFileSync(join(folder, "Guilded.toc"), "utf8")).toContain("9.6.0");
      await expect(installer.installAddon({ addon, companionVersion: "9.5.0", fetchImpl: fetchWith(zipBytes), signature: { keys, require: true } })).rejects.toThrow(/no addon for version 9\.5\.0/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it("warns when a version members may still run has no listed addon zip", () => {
    const listed = { companionDirect: { version: "9.6.0" }, addonZips: { "Guilded-v9.6.0-forever.zip": "a" } };
    expect(unlistedAddonVersions(listed)).toEqual([]);
    expect(unlistedAddonVersions({ ...listed, microsoftStore: { version: "9.5.9" } })).toEqual(["9.5.9"]);
  });

  it("has the build switch on (9.6.0) with the owner key listed", () => {
    expect(releaseKeys.REQUIRE_RELEASE_SIGNATURE).toBe(true);
    expect(releaseKeys.SIGNATURES_REQUIRED_SINCE).toBe("9.6.0");
    expect(releaseKeys.RELEASE_PUBLIC_KEYS.map((key: { id: string }) => key.id)).toContain("78a54941ce4398df");
    expect(signature.buildRequiresSignature()).toBe(true);
    expect(signature.buildRequiresSignature({ keys: [], require: true })).toBe(false);
  });

  it("names every addon zip a signature-requiring companion needs and the feed lacks", () => {
    const zips = (version: string) => Object.fromEntries(["Guilded", "GuildedDungeons", "GuildedDuels"].map((addon) => [`${addon}-v${version}-forever.zip`, "a"]));
    expect(missingAddonZips({ companionDirect: { version: "9.5.14" }, addonZips: {} })).toEqual([]);
    expect(missingAddonZips({ companionDirect: { version: "9.6.0" }, addonZips: zips("9.6.0") })).toEqual([]);
    expect(missingAddonZips({ companionDirect: { version: "9.6.0" }, addonZips: { "Guilded-v9.6.0-forever.zip": "a" } }))
      .toEqual(["GuildedDungeons-v9.6.0-forever.zip", "GuildedDuels-v9.6.0-forever.zip"]);
    expect(missingAddonZips({ companionDirect: { version: "9.6.1" }, microsoftStore: { version: "9.6.0.0" }, addonZips: zips("9.6.1") }))
      .toEqual(["Guilded-v9.6.0-forever.zip", "GuildedDungeons-v9.6.0-forever.zip", "GuildedDuels-v9.6.0-forever.zip"]);
  });

  // docs/plans/OTHER_WOW_VERSIONS.md, S1b: companions after 10.2.0 install each WoW version's own zip.
  it("needs every WoW version's zips for companions after 10.2.0", () => {
    const editions = ["forever", "classic-era", "classic-tbc", "classic-mists", "retail"];
    const all = (version: string) => Object.fromEntries(["Guilded", "GuildedDungeons", "GuildedDuels"].flatMap((addon) => editions.map((edition) => [`${addon}-v${version}-${edition}.zip`, "a"])));
    const forever = (version: string) => Object.fromEntries(["Guilded", "GuildedDungeons", "GuildedDuels"].map((addon) => [`${addon}-v${version}-forever.zip`, "a"]));
    expect(missingAddonZips({ companionDirect: { version: "10.2.0" }, addonZips: forever("10.2.0") })).toEqual([]);
    expect(missingAddonZips({ companionDirect: { version: "10.3.0" }, addonZips: all("10.3.0") })).toEqual([]);
    const missing = missingAddonZips({ companionDirect: { version: "10.3.0" }, addonZips: forever("10.3.0") });
    expect(missing).toHaveLength(12);
    expect(missing).toContain("GuildedDuels-v10.3.0-retail.zip");
  });

  it("site/releases.json lists every addon zip the companions that require signatures may install", () => {
    const feed = JSON.parse(readFileSync(join(process.cwd(), "site", "releases.json"), "utf8")).guilded;
    expect(missingAddonZips(feed)).toEqual([]);
  });

  it("an addon install with the website unreachable says so and installs nothing", async () => {
    const dir = mkdtempSync(join(tmpdir(), "guilded-sig-offline-"));
    try {
      const addon = { folder: join(dir, "Interface", "AddOns", "Guilded"), expected: "forever", status: "not-installed", extras: [] };
      const fetchImpl = async () => { throw new Error("offline"); };
      await expect(installer.installAddon({ addon, companionVersion: "9.6.0", fetchImpl, signature: { keys: releaseKeys.RELEASE_PUBLIC_KEYS, require: true } }))
        .rejects.toThrow(/could not be read/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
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
