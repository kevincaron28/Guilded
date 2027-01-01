import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Guides audit of 16 December 2026, second half: one glossary, a tour of the addon window, and links that go straight to their page.
const page = (name) => readFileSync(`site/pages/${name}`, "utf8");
const words = (text) => text.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
const ids = (text) => new Set([...text.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
const files = readdirSync("site/pages").filter((name) => name.endsWith(".md"));

describe("guides, second half", () => {
  it("every link into the glossary lands on a word it explains, in the reader's language", () => {
    for (const name of files) for (const [, query, id] of page(name).matchAll(/\/guide\/words\/(\?lang=fr)?#([a-z-]+)/g)) {
      const fr = name.endsWith(".fr.md");
      expect(Boolean(query), `${name} #${id}`).toBe(fr);
      expect(ids(page(fr ? "guide-words.fr.md" : "guide-words.md")).has(id), `${name} #${id}`).toBe(true);
    }
  });
  it("both languages explain the same words", () => {
    expect([...ids(page("guide-words.fr.md"))].map((id) => id.replace(/-fr$/, ""))).toEqual([...ids(page("guide-words.md"))]);
  });
  it("links inside a page have a target, and no id is used in both languages of a page", () => {
    for (const name of files.filter((f) => f.startsWith("guide") && !f.endsWith(".fr.md"))) {
      const en = page(name), fr = page(name.replace(".md", ".fr.md"));
      for (const text of [en, fr]) for (const [, id] of text.matchAll(/(?:\]\(|href=")#([a-z-]+)/g)) expect(ids(text).has(id), `${name} #${id}`).toBe(true);
    }
    for (const name of ["guide-words", "guide-troubleshooting"]) for (const id of ids(page(`${name}.fr.md`))) expect(ids(page(`${name}.md`)).has(id), id).toBe(false);
  });
  it("no guide is a thin page (300 words, the hub and its list aside)", () => {
    for (const name of files.filter((f) => f.startsWith("guide-"))) expect(words(page(name)), name).toBeGreaterThanOrEqual(300);
  });
  it("links name the final address, never one that redirects", () => {
    const old = /(?:\]\(|href=")(?:\.\.)?\/(?:start|officers|guides\/(?:install|link)|docs\/(?:QUICK_START|MEMBER_INSTALL|DUNGEONS_GUIDE|EPGP_GUIDE)(?:\.html)?)\/?[)?#"]/;
    expect(files.filter((name) => old.test(page(name)))).toEqual([]);
  });
});
