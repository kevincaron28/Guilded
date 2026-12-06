// Builds the iPhone web app: the phone app exported for the web, installable from Safari with Share > Add to Home Screen.
// It is served by the website under /webapp/ (scripts/build-site.mjs copies it into dist/site/webapp).
// Usage (from mobile/): node scripts/build-web.mjs [output folder]   default: dist-web
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const mobile = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const base = "/webapp";
const out = resolve(process.argv[2] ?? join(mobile, "dist-web"));

// CanvasKit (Skia in WebAssembly) draws the Daily Dungeon Run; Expo copies public/ into the export.
mkdirSync(join(mobile, "public"), { recursive: true });
copyFileSync(join(mobile, "node_modules/canvaskit-wasm/bin/full/canvaskit.wasm"), join(mobile, "public/canvaskit.wasm"));

rmSync(out, { recursive: true, force: true });
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
execFileSync(npx, ["expo", "export", "--platform", "web", "--output-dir", out], {
  cwd: mobile,
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, CI: "1", GUILDED_WEB_BASE_URL: base },
});

// Home Screen install: a web manifest, the app icon and Apple's standalone tags.
copyFileSync(join(mobile, "assets/icon.png"), join(out, "icon.png"));
writeFileSync(join(out, "manifest.webmanifest"), JSON.stringify({
  name: "Guilded",
  short_name: "Guilded",
  description: "Your WoW Forever guild, boards and the Daily Dungeon Run.",
  start_url: `${base}/`,
  scope: `${base}/`,
  display: "standalone",
  orientation: "portrait",
  background_color: "#0b0c0b",
  theme_color: "#0b0c0b",
  icons: [{ src: `${base}/icon.png`, sizes: "1024x1024", type: "image/png", purpose: "any" }],
}, null, 2) + "\n");

const indexPath = join(out, "index.html");
let html = readFileSync(indexPath, "utf8");
if (!html.includes(`src="${base}/_expo/`)) throw new Error(`The export does not load its scripts from ${base}/: the base path was not applied.`);
const head = [
  `<meta name="description" content="Your WoW Forever guild, boards and the Daily Dungeon Run.">`,
  `<meta name="apple-mobile-web-app-capable" content="yes">`,
  `<meta name="mobile-web-app-capable" content="yes">`,
  `<meta name="apple-mobile-web-app-title" content="Guilded">`,
  `<meta name="apple-mobile-web-app-status-bar-style" content="black">`,
  `<meta name="robots" content="noindex">`,
  `<link rel="manifest" href="${base}/manifest.webmanifest">`,
  `<link rel="apple-touch-icon" href="${base}/icon.png">`
].join("\n    ");
html = html.replace(/<meta httpEquiv="X-UA-Compatible"[^>]*>\s*/, "").replace(/(<link rel="icon"[^>]*\/>)/, "$1\n").replace("</head>", `    ${head}\n    <style>html, body { background: #0b0c0b; }</style>\n  </head>`);
writeFileSync(indexPath, html);
if (!existsSync(join(out, "canvaskit.wasm"))) throw new Error("canvaskit.wasm is missing from the export.");
console.log(`Built the iPhone web app in ${out} (served at ${base}/).`);
