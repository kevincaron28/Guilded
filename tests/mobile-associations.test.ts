import { mkdtempSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import worker from "../worker/index.mjs";
import { PLAY_APP_SIGNING_SHA256, withPlaySigning, writeMobileAssociations } from "../scripts/mobile-associations.mjs";

describe("mobile app links on the website", () => {
  it("never invents association identities and removes stale output", () => {
    const out = mkdtempSync(join(tmpdir(), "guilded-associations-"));
    try {
      expect(writeMobileAssociations(out, {})).toEqual({ android: false, ios: false });
      expect(existsSync(join(out, ".well-known/assetlinks.json"))).toBe(false);
      const fingerprint = Array(32).fill("AB").join(":");
      writeMobileAssociations(out, { MOBILE_ANDROID_SHA256_FINGERPRINTS: fingerprint, MOBILE_APPLE_TEAM_ID: "TESTTEAM01" });
      const android = JSON.parse(readFileSync(join(out, ".well-known/assetlinks.json"), "utf8"));
      expect(android[0].target.sha256_cert_fingerprints).toEqual([fingerprint]);
      const ios = JSON.parse(readFileSync(join(out, ".well-known/apple-app-site-association"), "utf8"));
      expect(ios.applinks.details[0]).toEqual({ appID: "TESTTEAM01.top.kcaron.guilded", paths: ["/app/*"] });
      expect(() => writeMobileAssociations(out, { MOBILE_APPLE_TEAM_ID: "invalid" })).toThrow();
      writeMobileAssociations(out, {});
      expect(existsSync(join(out, ".well-known/assetlinks.json"))).toBe(false);
      expect(existsSync(join(out, ".well-known/apple-app-site-association"))).toBe(false);
    } finally { rmSync(out, { recursive: true, force: true }); }
  });

  it("publishes the Play App Signing fingerprint by default, and a set variable wins (6 December 2026)", () => {
    const out = mkdtempSync(join(tmpdir(), "guilded-associations-"));
    try {
      expect(writeMobileAssociations(out, withPlaySigning({}))).toEqual({ android: true, ios: false });
      const android = JSON.parse(readFileSync(join(out, ".well-known/assetlinks.json"), "utf8"));
      expect(android[0].target).toEqual({ namespace: "android_app", package_name: "top.kcaron.guilded", sha256_cert_fingerprints: [PLAY_APP_SIGNING_SHA256] });
      const other = Array(32).fill("AB").join(":");
      expect(withPlaySigning({ MOBILE_ANDROID_SHA256_FINGERPRINTS: other }).MOBILE_ANDROID_SHA256_FINGERPRINTS).toBe(other);
      expect(readFileSync("scripts/build-site.mjs", "utf8")).toContain("writeMobileAssociations(out, withPlaySigning(process.env))");
    } finally { rmSync(out, { recursive: true, force: true }); }
  });

  it("serves exact JSON associations and rejects asset redirects", async () => {
    for (const path of ["assetlinks.json", "apple-app-site-association"]) {
      const url = `https://guilded.kcaron.top/.well-known/${path}`;
      const env = { ASSETS: { fetch: async () => Response.json({ verified: true }) } };
      const response = await worker.fetch(new Request(url), env);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("application/json");
      expect(await response.json()).toEqual({ verified: true });
      expect(await (await worker.fetch(new Request(url, { method: "HEAD" }), env)).text()).toBe("");
      expect((await worker.fetch(new Request(url, { method: "POST" }), env)).status).toBe(405);
      const redirect = { ASSETS: { fetch: async () => Response.redirect(url + "/", 301) } };
      expect((await worker.fetch(new Request(url), redirect)).status).toBe(404);
    }
  });

  it("lets the phone's Delete my data through to the bot, as a POST only", async () => {
    const source = readFileSync("worker/index.mjs", "utf8");
    expect(source).toContain('["/api/v1/companion/delete-my-data", ["POST"]]');
    const env = { ASSETS: { fetch: async () => new Response("unused") } };
    const response = await worker.fetch(new Request("https://guildedwow.com/api/v1/companion/delete-my-data"), env);
    expect(response.status).toBe(405);
  });
  it("offers browser fallbacks without accepting arbitrary redirect URLs", async () => {
    const env = { ASSETS: { fetch: async () => new Response("unused") } };
    const response = await worker.fetch(new Request("https://guilded.kcaron.top/app/raids?lang=fr&return=https://evil.example"), env);
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/leaderboards/?lang=fr");
    const unknown = await worker.fetch(new Request("https://guilded.kcaron.top/app/https://evil.example"), env);
    expect(unknown.headers.get("location")).toBe("/me/");
  });
});
