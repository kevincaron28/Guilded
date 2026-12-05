import { describe, expect, it } from "vitest";
import { createStandingsFeed, type FeedParts } from "../src/services/standings-feed.js";
import { backgroundRunning, drainBackground, inBackground } from "../src/companion-api.js";
import { buttonErrorText, INTERACTION_FAILED } from "../src/commands/context.js";
import { MemberAnswerError } from "../src/services/member-answer.js";
import { scoreCardPng } from "../src/services/score-card.js";
import { achievementUnlockedCard } from "../src/services/end-cards.js";
import { ACTIVE_ACHIEVEMENTS } from "../src/services/achievements-catalogue.js";

// Bot hardening before the 9 December raid launch (AI_HANDOFF code queue 1, audits of 2-3 December 2026).

const header = { protocolVersion: 2, botVersion: "test", features: ["etag"] };
const parts = (standings: unknown[]): FeedParts => ({ shared: { standings }, personal: {} });

describe("interaction failure reply", () => {
  it("shows the member's own answer, and a generic line (never an internal message) otherwise, in French too", async () => {
    const dm = { guildId: null };
    expect(await buttonErrorText(dm, new MemberAnswerError("Craft request not found."), INTERACTION_FAILED)).toBe("Craft request not found.");
    expect(await buttonErrorText(dm, new TypeError("Cannot read properties of undefined (reading 'id')"), INTERACTION_FAILED)).toBe(INTERACTION_FAILED);
    expect(INTERACTION_FAILED).not.toMatch(/in-game guild/);
    const french = await buttonErrorText({ guildId: null, locale: "fr" }, new TypeError("boom"), INTERACTION_FAILED);
    expect(french).not.toBe(INTERACTION_FAILED);
    expect(french).toMatch(/Réessaie/);
  });
});

describe("shutdown", () => {
  it("ends a waiting standings long poll at once (304) and lets no new one wait", async () => {
    const feed = createStandingsFeed();
    const compose = async () => parts([{ ep: 1 }]);
    const first = await feed.get({ guildId: "g", memberKey: "m", header, compose });
    const started = Date.now();
    const waiting = feed.get({ guildId: "g", memberKey: "m", header, compose, ifNoneMatch: first.etag, waitMs: 10_000 });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(feed.waiting("g")).toBe(1);
    feed.endWaits();
    expect((await waiting).status).toBe(304);
    const after = await feed.get({ guildId: "g", memberKey: "m", header, compose, ifNoneMatch: first.etag, waitMs: 10_000 });
    expect(after.status).toBe(304);
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it("drains background work, including tasks started meanwhile, and gives up at its deadline", async () => {
    const done: string[] = [];
    inBackground("first", async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      done.push("first");
      inBackground("second", async () => { await new Promise((resolve) => setTimeout(resolve, 30)); done.push("second"); });
    });
    expect(await drainBackground(2_000)).toBe(true);
    expect(done).toEqual(["first", "second"]);
    expect(backgroundRunning()).toBe(0);

    let release!: () => void;
    inBackground("stuck", () => new Promise<void>((resolve) => { release = resolve; }));
    expect(await drainBackground(40)).toBe(false);
    release();
    expect(await drainBackground(1_000)).toBe(true);
  });
});

describe("card renderer burst", () => {
  it("an instant card waits once for a free slot instead of coming back empty; the website still answers busy at once", async () => {
    const card = (n: number) => achievementUnlockedCard(`burst${n}`, [ACTIVE_ACHIEVEMENTS[0]!.id], n, "en");
    await scoreCardPng(card(0)); // warm the renderer (fonts, art) so the burst below measures slots, not a cold start
    const first = scoreCardPng(card(1));
    const second = scoreCardPng(card(2));
    expect(await scoreCardPng(card(3), { wait: false })).toBeNull();
    const third = scoreCardPng(card(4));
    const [a, b, c] = await Promise.all([first, second, third]);
    expect(a).toBeInstanceOf(Buffer);
    expect(b).toBeInstanceOf(Buffer);
    expect(c).toBeInstanceOf(Buffer);
  }, 30_000);
});
