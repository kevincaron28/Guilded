// Writes the chunk list a delta download reads (companion-app/delta-update.cjs) for one companion installer:
//   node scripts/installer-chunks.mjs <path to Guilded.Companion.Setup.X.Y.Z.exe>
// The list goes to site/downloads/<installer name>.chunks.json, which the site build publishes under /downloads/.
// It holds checksums and sizes only. With --compare <previous installer> it also says how much an update would download.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, join } from "node:path";

const delta = createRequire(import.meta.url)("../companion-app/delta-update.cjs");
const [installer, flag, previous] = process.argv.slice(2);
if (!installer || !/^Guilded\.Companion\.Setup\.\d+\.\d+\.\d+\.exe$/.test(basename(installer))) {
  console.error("Usage: node scripts/installer-chunks.mjs <Guilded.Companion.Setup.X.Y.Z.exe> [--compare <previous installer>]");
  process.exit(1);
}
const list = await delta.chunkList(installer);
const out = join("site", "downloads", delta.listName(basename(installer)));
writeFileSync(out, JSON.stringify(list) + "\n");
console.log(`${out}: ${list.chunks.length} parts of ${(list.size / 1e6).toFixed(1)} MB, sha256 ${list.sha256}`);
if (flag === "--compare" && previous) {
  const chunks = delta.readList(list, { sha256: list.sha256, size: list.size });
  const { changed, ranges } = delta.plan(chunks, await delta.chunkFile(previous));
  const share = Math.round((100 * changed) / list.size);
  console.log(`From ${basename(previous)}: ${(changed / 1e6).toFixed(1)} MB (${share}%) in ${ranges.length} ranges${changed > list.size * delta.MAX_CHANGED_SHARE ? ": too much, companions would download it whole" : ""}.`);
}
