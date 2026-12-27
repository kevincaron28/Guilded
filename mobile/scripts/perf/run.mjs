// Bundles and runs frame-bench.ts (see there). node mobile/scripts/perf/run.mjs [options]
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, "../../..");
const { buildSync } = createRequire(createRequire(join(root, "package.json")).resolve("tsx/package.json"))("esbuild");
const out = join(mkdtempSync(join(tmpdir(), "trash-pull-")), "bench.mjs");
buildSync({
  entryPoints: [join(here, "frame-bench.ts")], bundle: true, minify: false, platform: "node", format: "esm", outfile: out, logLevel: "error", resolveExtensions: [".ts", ".tsx", ".mjs", ".js", ".json"],
  alias: { "@shopify/react-native-skia": join(here, "skia-stub.mjs"), "react-native": join(here, "rn-stub.mjs"), "@react-native-async-storage/async-storage": join(here, "rn-stub.mjs"), "expo-constants": join(here, "rn-stub.mjs") }
});
process.exit(spawnSync(process.execPath, [...(process.env.PROF ? process.env.PROF.split(" ") : []), "--jitless", "--expose-gc", "--max-semi-space-size=64", out, ...process.argv.slice(2)], { stdio: "inherit" }).status ?? 1);
