import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The iPhone web app: the phone app exported for the web under guildedwow.com/webapp/ (mobile/scripts/build-web.mjs).
describe("iPhone web app", () => {
  const headers = readFileSync("site/_headers", "utf8");
  const block = headers.slice(headers.indexOf("/webapp/*"));

  it("gets its own security policy that allows CanvasKit's WebAssembly", () => {
    expect(block).toMatch(/^\/webapp\/\*\n {2}! Content-Security-Policy\n {2}Content-Security-Policy: /);
    const policy = block.match(/Content-Security-Policy: (.*)/)![1]!;
    expect(policy).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).not.toContain("'unsafe-eval'");
  });

  it("keeps the site-wide policy first, where the site build adds its script hashes", () => {
    expect(headers.indexOf("script-src 'self'")).toBeLessThan(headers.indexOf("/webapp/*"));
  });

  it("is built under /webapp and loads CanvasKit from there", () => {
    const script = readFileSync("mobile/scripts/build-web.mjs", "utf8");
    expect(script).toContain('const base = "/webapp";');
    expect(script).toContain("apple-mobile-web-app-capable");
    expect(readFileSync("mobile/src/play/skiaReady.web.ts", "utf8")).toContain("process.env.EXPO_BASE_URL");
    expect(readFileSync("mobile/app.config.js", "utf8")).toContain("GUILDED_WEB_BASE_URL");
  });

  it("is offered to iPhone players on the phone app page in both languages", () => {
    expect(readFileSync("site/pages/companion.md", "utf8")).toContain("](/webapp/)");
    expect(readFileSync("site/pages/companion.fr.md", "utf8")).toContain("](/webapp/)");
  });
});
