import { existsSync, statSync } from "node:fs"; import { fileURLToPath, pathToFileURL } from "node:url"; import { dirname, resolve as r } from "node:path";
export async function resolve(s, c, n) {
  if (!s.startsWith(".") && !s.startsWith("node:") && !s.startsWith("/") && !s.startsWith("file:")) return { url: new URL("./stub.mjs", import.meta.url).href, shortCircuit: true };
  if ((s.startsWith(".") || s.startsWith("/")) && c.parentURL?.startsWith("file:")) {
    const b = r(dirname(fileURLToPath(c.parentURL)), s), f = (p) => existsSync(p) && statSync(p).isFile();
    for (const p of [b, b.replace(/\.m?js$/, ".ts"), b + ".ts", b + ".tsx", b + "/index.ts"]) if (f(p)) return { url: pathToFileURL(p).href, shortCircuit: true, format: p.endsWith(".ts") ? "module-typescript" : undefined };
  }
  return n(s, c);
}
