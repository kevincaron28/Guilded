import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The Play App Signing certificate of top.kcaron.guilded (Play Console > Test and release > Setup > App signing, the
 * Digital Asset Links snippet Play gives, read 6 December 2026). Public, not a secret. The website build uses it when
 * MOBILE_ANDROID_SHA256_FINGERPRINTS is not set, so app links work without a Cloudflare build variable.
 */
export const PLAY_APP_SIGNING_SHA256 = "51:BE:30:DD:09:6D:56:BB:64:96:43:1E:D3:27:E3:B6:FB:1E:BD:67:EA:8C:06:EA:EF:F1:19:B4:89:6F:3C:2C";

/** The build environment with the Play signing fingerprint as the default; a set variable (even a longer list) wins. */
export function withPlaySigning(env = process.env) {
  return { ...env, MOBILE_ANDROID_SHA256_FINGERPRINTS: (env.MOBILE_ANDROID_SHA256_FINGERPRINTS || "").trim() || PLAY_APP_SIGNING_SHA256 };
}

/** Only publish verified public signing identities supplied by the release owner. */
export function writeMobileAssociations(out, env = process.env) {
  const fingerprints = (env.MOBILE_ANDROID_SHA256_FINGERPRINTS || "").split(",").map(value => value.trim()).filter(Boolean);
  const team = env.MOBILE_APPLE_TEAM_ID || "";
  if (fingerprints.some(value => !/^(?:[0-9A-Fa-f]{2}:){31}[0-9A-Fa-f]{2}$/.test(value))) {
    throw new Error("MOBILE_ANDROID_SHA256_FINGERPRINTS must contain comma-separated signing certificate SHA-256 fingerprints.");
  }
  if (team && !/^[A-Z0-9]{10}$/.test(team)) throw new Error("MOBILE_APPLE_TEAM_ID must be the verified Apple team identifier.");
  const directory = join(out, ".well-known");
  // A repeat build without identities must not retain an older association.
  if (!fingerprints.length) rmSync(join(directory, "assetlinks.json"), { force: true });
  if (!team) rmSync(join(directory, "apple-app-site-association"), { force: true });
  if (!fingerprints.length && !team) return { android: false, ios: false };
  mkdirSync(directory, { recursive: true });
  if (fingerprints.length) writeFileSync(join(directory, "assetlinks.json"), JSON.stringify([{
    relation: ["delegate_permission/common.handle_all_urls"],
    target: { namespace: "android_app", package_name: "top.kcaron.guilded", sha256_cert_fingerprints: fingerprints.map(value => value.toUpperCase()) },
  }], null, 2) + "\n");
  if (team) writeFileSync(join(directory, "apple-app-site-association"), JSON.stringify({
    applinks: { apps: [], details: [{ appID: `${team}.top.kcaron.guilded`, paths: ["/app/*"] }] },
  }, null, 2) + "\n");
  return { android: fingerprints.length > 0, ios: Boolean(team) };
}
