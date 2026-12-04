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

// false: a release without a valid signature is still accepted (and logged), as before 9.5.12. true: the companion refuses an
// update or addon zip whose release is not signed by a key above. Turn it on only after a release has shipped with a key
// listed here and site/releases.json is signed (the website feed can also turn it on, never off: "requireSignature": true).
const REQUIRE_RELEASE_SIGNATURE = false;

module.exports = { RELEASE_PUBLIC_KEYS, REQUIRE_RELEASE_SIGNATURE };
