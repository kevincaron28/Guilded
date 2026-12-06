"use strict";
// The owner's release signing public keys (Ed25519), carried by every companion build: docs/COMPANION_AUTO_UPDATE.md,
// "Signed releases". The private key never enters this repository.
//
// Each entry: { id, publicKey } where publicKey is the raw 32-byte Ed25519 public key in base64, exactly as
// `node scripts/release-sign.mjs keygen` prints it, and id is the key id it prints. Keep an old key listed for a while after
// a new one is added, so companions built before the change still trust a release signed with either.
const RELEASE_PUBLIC_KEYS = [
  { id: "78a54941ce4398df", publicKey: "oq2l3jI8A4AXGVId2s9TR2Wl74vShksDeEhvWmWfHew=" } // owner key, 4 December 2026
];

// true (on since 9.5.15, owner OK 6 December 2026): the companion refuses an update or addon zip whose release is not signed
// by a key above, and GitHub's unsigned checksums are no longer used. false: accepted and logged, as 9.5.12-9.5.14 did. The
// website feed can also turn it on, never off ("requireSignature": true).
const REQUIRE_RELEASE_SIGNATURE = true;

// The first companion version built with REQUIRE_RELEASE_SIGNATURE on. A companion of this version or later installs the addon
// zips of its own version only from the signed list, so site/releases.json must keep the addonZips of every such version members
// may still run (the direct download and the Store version): scripts/release-sign.mjs missingAddonZips and its test check it.
const SIGNATURES_REQUIRED_SINCE = "9.5.15";

module.exports = { RELEASE_PUBLIC_KEYS, REQUIRE_RELEASE_SIGNATURE, SIGNATURES_REQUIRED_SINCE };
