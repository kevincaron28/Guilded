import { describe, expect, it } from "vitest";
import {
  CODE_ALPHABET, createFailureLimiter, giftDm, hashCode, lastFour, makeCode, makeCodes, normalizeCode, redeemCode, redeemReply, revokeCode, stackUntil,
  type CodeRow, type SupporterCodeStore
} from "../src/services/supporter-codes.js";
import type { SupporterRow, SupporterStore } from "../src/services/supporters.js";
import { codesAction, ownerConsoleCommand } from "../src/commands/owner-console.js";
import { characterCommand } from "../src/commands/character.js";
import { createSupporterWeb } from "../src/services/supporter-web.js";
import { createWebApp, type WebResponse } from "../src/services/web-app.js";
import { hashToken, SESSION_COOKIE, sign } from "../src/services/web-auth.js";
import { memoryWebStore } from "./helpers/memory-web-store.js";

const NOW = new Date("2026-12-04T18:00:00Z");
const DAY = 86_400_000;
const SECRET = "k".repeat(40);
const A = "111111111111111111", B = "222222222222222222";
const later = (days: number) => new Date(NOW.getTime() + days * DAY);

function memorySupporters(): SupporterStore & { rows: Map<string, SupporterRow> } {
  const rows = new Map<string, SupporterRow>();
  return {
    rows,
    async get(id) { return rows.get(id) ?? null; },
    async upsert(row) { rows.set(row.discordUserId, { discordUserId: row.discordUserId, source: row.source, reference: row.reference ?? null, note: row.note ?? null, until: row.until ?? null, addedBy: row.addedBy ?? null, createdAt: NOW }); },
    async remove(id) { return rows.delete(id); },
    async list() { return [...rows.values()]; }
  };
}
function memoryCodes(): SupporterCodeStore & { rows: (CodeRow & { codeHash: string })[] } {
  const rows: (CodeRow & { codeHash: string })[] = [];
  return {
    rows,
    async create(list) { for (const row of list) rows.push({ ...row, id: `c${rows.length}`, createdAt: NOW, redeemedBy: null, redeemedAt: null, revokedAt: null }); },
    async byHash(hash) { return rows.find(row => row.codeHash === hash) ?? null; },
    async claim(id, user, now) {
      const row = rows.find(r => r.id === id);
      if (!row || row.redeemedAt || row.revokedAt) return false;
      row.redeemedBy = user; row.redeemedAt = now; return true;
    },
    async list() { return [...rows]; },
    async byLastFour(last4) { return rows.filter(row => row.last4 === last4); },
    async revoke(id, now) { const row = rows.find(r => r.id === id); if (row && !row.revokedAt) row.revokedAt = now; }
  };
}
const setup = () => {
  const codes = memoryCodes(), supporters = memorySupporters();
  return { codes, supporters, deps: { codes, supporters, secret: SECRET, limiter: createFailureLimiter() } };
};

describe("supporter gift codes: format and hashing", () => {
  it("makes GLD-XXXX-XXXX codes without 0, O, 1 or I", () => {
    expect(CODE_ALPHABET).not.toMatch(/[0O1I]/);
    for (let i = 0; i < 200; i++) expect(makeCode()).toMatch(/^GLD-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
  });
  it("forgives case, spaces and dashes, and refuses look-alike letters", () => {
    expect(normalizeCode(" gld-abcd-ef23 ")).toBe("GLD-ABCD-EF23");
    expect(normalizeCode("ABCDEF23")).toBe("GLD-ABCD-EF23");
    expect(normalizeCode("GLD-ABCD-EF2O")).toBeNull();
    expect(normalizeCode("GLD-ABCD-EF21")).toBeNull();
    expect(normalizeCode("GLD-ABCD")).toBeNull();
  });
  it("stores only an HMAC and the last 4, never the code", async () => {
    const { codes, deps } = setup();
    const made = await makeCodes(deps, { count: 3, length: "90d", note: "raffle Dec", createdBy: "owner" });
    expect(made).toHaveLength(3);
    expect(new Set(made).size).toBe(3);
    for (const [i, code] of made.entries()) {
      const row = codes.rows[i]!;
      expect(row.codeHash).toBe(hashCode(SECRET, code));
      expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
      expect(row.last4).toBe(lastFour(code));
      expect(JSON.stringify(row)).not.toContain(code);
      expect(row.days).toBe(90);
    }
    expect(hashCode("other secret".padEnd(40, "x"), made[0]!)).not.toBe(codes.rows[0]!.codeHash);
  });
  it("caps a batch at 50 codes", async () => {
    const { deps } = setup();
    expect(await makeCodes(deps, { count: 500, length: "30d", note: null, createdBy: "owner" })).toHaveLength(50);
  });
});

describe("redeeming", () => {
  it("is single use and ties the code to one account", async () => {
    const { deps, codes, supporters } = setup();
    const [code] = await makeCodes(deps, { count: 1, length: "30d", note: null, createdBy: "owner" });
    expect(await redeemCode(deps, A, code!, NOW)).toEqual({ ok: true, until: later(30) });
    expect(codes.rows[0]).toMatchObject({ redeemedBy: A, redeemedAt: NOW });
    expect(supporters.rows.get(A)).toMatchObject({ source: "code", until: later(30) });
    expect(await redeemCode(deps, B, code!, NOW)).toEqual({ ok: false, reason: "invalid" });
    expect(await redeemCode(deps, A, code!, NOW)).toEqual({ ok: false, reason: "invalid" });
    expect(supporters.rows.has(B)).toBe(false);
  });
  it("answers the same for a wrong code and a used one", () => {
    expect(redeemReply("en", { ok: false, reason: "invalid" })).toBe("This code is invalid or already used.");
    expect(redeemReply("fr", { ok: false, reason: "invalid" })).toBe("Ce code est invalide ou déjà utilisé.");
  });
  it("stacks lengths onto the time left, and lifetime wins", () => {
    expect(stackUntil(null, 30, NOW)).toEqual(later(30));
    expect(stackUntil({ until: later(10) }, 30, NOW)).toEqual(later(40));
    expect(stackUntil({ until: new Date(NOW.getTime() - DAY) }, 30, NOW)).toEqual(later(30));
    expect(stackUntil({ until: later(10) }, null, NOW)).toBeNull();
    expect(stackUntil({ until: null }, 365, NOW)).toBeNull();
  });
  it("stacks two redeemed codes and keeps an owner grant's source", async () => {
    const { deps, supporters } = setup();
    await supporters.upsert({ discordUserId: A, source: "owner", note: "Ko-fi", until: later(5), addedBy: "owner" });
    const [one, two] = await makeCodes(deps, { count: 2, length: "90d", note: null, createdBy: "owner" });
    await redeemCode(deps, A, one!, NOW);
    expect((await redeemCode(deps, A, two!, NOW))).toEqual({ ok: true, until: later(185) });
    expect(supporters.rows.get(A)).toMatchObject({ source: "owner", note: "Ko-fi" });
  });
  it("limits failed tries to 5 an hour per account, even for a good code", async () => {
    const { deps } = setup();
    const [code] = await makeCodes(deps, { count: 1, length: "30d", note: null, createdBy: "owner" });
    for (let i = 0; i < 5; i++) expect(await redeemCode(deps, A, `GLD-AAAA-AAA${"23456"[i]}`, NOW)).toEqual({ ok: false, reason: "invalid" });
    expect(await redeemCode(deps, A, code!, NOW)).toEqual({ ok: false, reason: "limited" });
    expect(await redeemCode(deps, B, "garbage", NOW)).toEqual({ ok: false, reason: "invalid" });
    expect(await redeemCode(deps, A, code!, new Date(NOW.getTime() + 61 * 60_000))).toMatchObject({ ok: true });
  });
});

describe("revoking", () => {
  it("stops an unused code from being redeemed", async () => {
    const { deps, codes } = setup();
    const [code] = await makeCodes(deps, { count: 1, length: "30d", note: null, createdBy: "owner" });
    expect(await revokeCode(deps, codes.rows[0]!, NOW)).toBe("revoked");
    expect(await redeemCode(deps, A, code!, NOW)).toEqual({ ok: false, reason: "invalid" });
    expect(await revokeCode(deps, codes.rows[0]!, NOW)).toBe("already");
  });
  it("takes back a redeemed code's days, and a lifetime code ends the support", async () => {
    const { deps, codes, supporters } = setup();
    const [month] = await makeCodes(deps, { count: 1, length: "30d", note: null, createdBy: "owner" });
    const [year] = await makeCodes(deps, { count: 1, length: "1y", note: null, createdBy: "owner" });
    await redeemCode(deps, A, month!, NOW);
    await redeemCode(deps, A, year!, NOW);
    expect(supporters.rows.get(A)?.until).toEqual(later(395));
    expect(await revokeCode(deps, codes.rows[1]!, NOW)).toBe("ended");
    expect(supporters.rows.get(A)?.until).toEqual(later(30));
    const [life] = await makeCodes(deps, { count: 1, length: "lifetime", note: null, createdBy: "owner" });
    await redeemCode(deps, B, life!, NOW);
    expect(supporters.rows.get(B)?.until).toBeNull();
    await revokeCode(deps, codes.rows[2]!, NOW);
    expect(supporters.rows.get(B)?.until).toEqual(NOW);
  });
});

describe("owner console and Discord command", () => {
  it("lists codes by last 4 with length, note and who redeemed them, and revokes by code or last 4", async () => {
    const { deps, codes } = setup();
    const [code] = await makeCodes(deps, { count: 1, length: "lifetime", note: "raffle Dec", createdBy: "owner" });
    await redeemCode(deps, A, code!, NOW);
    const list = await codesAction(deps, { action: "list", code: null, now: NOW });
    expect(list).toContain(`…${lastFour(code!)}`);
    expect(list).toContain("lifetime");
    expect(list).toContain("raffle Dec");
    expect(list).toContain(`<@${A}>`);
    expect(list).not.toContain(code);
    expect(await codesAction(deps, { action: "revoke", code: "x", now: NOW })).toContain("Give the code");
    expect(await codesAction(deps, { action: "revoke", code: lastFour(code!), now: NOW })).toContain("taken back");
    expect(codes.rows[0]!.revokedAt).toEqual(NOW);
  });
  it("registers the owner subcommand and /character supporter", () => {
    const owner = ownerConsoleCommand.toJSON() as { options: { name: string; options?: { name: string; choices?: { value: string }[] }[] }[] };
    const sub = owner.options.find(option => option.name === "supporter-codes");
    expect(sub?.options?.find(option => option.name === "length")?.choices?.map(choice => choice.value)).toEqual(["30d", "90d", "1y", "lifetime"]);
    expect(sub?.options?.map(option => option.name)).toEqual(expect.arrayContaining(["count", "note", "code", "dm-to"]));
    const character = characterCommand.toJSON() as { options: { name: string }[] };
    expect(character.options.map(option => option.name)).toContain("supporter");
  });
  it("writes a thank-you DM in English or French", () => {
    expect(giftDm("en", "GLD-ABCD-EF23", "1y")).toContain("GLD-ABCD-EF23");
    expect(giftDm("fr", "GLD-ABCD-EF23", "lifetime")).toContain("Merci");
  });
});

describe("the Redeem box on /me/", () => {
  it("redeems a code from the website, then the page sets the no-ads cookie", async () => {
    const { deps, supporters } = setup();
    const [code] = await makeCodes(deps, { count: 1, length: "90d", note: null, createdBy: "owner" });
    const memory = memoryWebStore().store;
    const account = await memory.upsertAccount({ id: A, username: "Tester", displayName: "Tester" }, NOW);
    await memory.createSession(account.id, hashToken("session"), later(1));
    const web = createSupporterWeb({ supporters, codes: deps, now: () => NOW });
    const app = createWebApp({ store: memory, auth: { clientId: "1", clientSecret: "x", siteUrl: "https://guildedwow.com", sessionSecret: "s".repeat(40) }, allows: () => true, postApplication: async () => null, now: () => NOW, supporters, routes: [web.route], meSections: [{ id: "your-data", group: "account", render: web.meSection }] as never });
    const cookie = `${SESSION_COOKIE}=${sign("s".repeat(40), "session")}`;
    const call = async (method: string, path: string, body?: string) => (await app.respond({ method, path, query: new URL(path, "https://guildedwow.com").searchParams, headers: { cookie, origin: "https://guildedwow.com", "content-type": "application/x-www-form-urlencoded" }, ...(body ? { body } : {}) })) as WebResponse;
    const page = await call("GET", "/me/");
    expect(page.body).toContain('action="/me/supporter"');
    const csrf = /name="csrf" value="([^"]+)"/.exec(page.body)![1]!;
    const answer = await call("POST", "/me/supporter", `csrf=${encodeURIComponent(csrf)}&code=${encodeURIComponent(code!.toLowerCase())}`);
    expect(answer.headers["location"]).toContain("done=code-ok");
    expect([answer.headers["set-cookie"]].flat().some(line => String(line).startsWith("__Host-guilded_noads=1"))).toBe(true);
    expect(supporters.rows.get(A)?.until).toEqual(later(90));
    const bad = await call("POST", "/me/supporter", `csrf=${encodeURIComponent(csrf)}&code=GLD-ZZZZ-ZZZZ`);
    expect(bad.headers["location"]).toContain("done=code-bad");
  });
});
