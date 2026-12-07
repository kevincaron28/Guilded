// Copies the Daily Dungeon Run engine from the bot (src/services/daily-run-engine.ts, the one source) into the phone
// app (mobile/src/play/engine.ts). Both apps built from mobile/ (Guilded and the standalone game) use that copy, and
// the bot replays every run with the original, so they must stay byte for byte the same.
//   npm run daily-run:sync            write the copy
//   npm run daily-run:sync -- --check fail when the copy is out of date (no write)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const from = `${root}src/services/daily-run-engine.ts`;
const to = `${root}mobile/src/play/engine.ts`;
const source = readFileSync(from, "utf8");
let copy = "";
try { copy = readFileSync(to, "utf8"); } catch { /* first copy */ }

if (copy === source) {
  console.log("mobile/src/play/engine.ts is up to date.");
} else if (process.argv.includes("--check")) {
  console.error("mobile/src/play/engine.ts differs from src/services/daily-run-engine.ts: run npm run daily-run:sync.");
  process.exit(1);
} else {
  writeFileSync(to, source);
  console.log("Copied src/services/daily-run-engine.ts to mobile/src/play/engine.ts.");
}
