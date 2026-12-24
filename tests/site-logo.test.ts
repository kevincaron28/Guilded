import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SITE_LOGO } from "../src/services/site-logo.js";

// The boards showed an older crest than the rest of the website (found 24 December 2026).
describe("header logo", () => {
  it("is the same picture on bot-served pages and on static pages", () => {
    expect(SITE_LOGO).toBe(`data:image/webp;base64,${readFileSync("site/brand/logo-88.webp").toString("base64")}`);
  });
});
