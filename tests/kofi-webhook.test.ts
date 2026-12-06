import { describe, expect, it, vi } from "vitest";
import worker from "../worker/index.mjs";
import { discordHint, forwardTo, handleKofi, KOFI_PATH, paidUntil, type KofiDeps, type KofiPayment } from "../src/services/kofi-webhook.js";
import type { SupporterRow, SupporterStore } from "../src/services/supporters.js";

const NOW = new Date("2026-12-06T12:00:00Z");
const DAY = 86_400_000;
const USER = "123456789012345678";
const TOKEN = "test-verification-token";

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

const tip = (extra: Partial<KofiPayment> = {}): KofiPayment => ({ verification_token: TOKEN, kofi_transaction_id: "txn-1", timestamp: NOW.toISOString(), type: "Donation", amount: "3.00", currency: "CAD", from_name: "Kim", message: "Discord: kim_wow", ...extra });
const form = (payment: object) => new URLSearchParams({ data: JSON.stringify(payment) }).toString();

function setup(extra: Partial<KofiDeps> = {}) {
  const supporters = memorySupporters();
  const notices: string[] = [];
  const deps: KofiDeps = { token: TOKEN, supporters, findUser: async name => name === "kim_wow" ? USER : null, tellOwner: async text => { notices.push(text); }, now: () => NOW, told: new Set(), ...extra };
  return { supporters, notices, deps };
}

describe("Ko-fi webhook", () => {
  it("is off without the token and refuses a wrong one, recording nothing", async () => {
    const off = setup({ token: undefined });
    expect((await handleKofi(form(tip()), off.deps)).status).toBe(503);
    const wrong = setup();
    expect(await handleKofi(form(tip({ verification_token: "nope" })), wrong.deps)).toMatchObject({ status: 401, badToken: true });
    expect((await handleKofi("data=not-json", wrong.deps)).status).toBe(400);
    expect((await handleKofi("", wrong.deps)).status).toBe(400);
    expect(wrong.supporters.rows.size + wrong.notices.length + off.supporters.rows.size).toBe(0);
  });

  it("marks the member for 12 months, tells the owner once, and a retry changes nothing", async () => {
    const { supporters, notices, deps } = setup();
    expect((await handleKofi(form(tip({ email: "kim@example.com" } as object)), deps)).status).toBe(200);
    const row = supporters.rows.get(USER)!;
    expect(row).toMatchObject({ source: "kofi", reference: "txn-1", until: new Date(NOW.getTime() + 365 * DAY) });
    await handleKofi(form(tip()), { ...deps, now: () => new Date(NOW.getTime() + DAY) });
    expect(supporters.rows.get(USER)).toBe(row);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain(`<@${USER}>`);
    expect(notices[0]).not.toContain("example.com");
    expect(notices[0]).not.toContain(TOKEN);
  });

  it("never shortens a longer or lifetime mark", async () => {
    const { supporters, deps } = setup();
    await supporters.upsert({ discordUserId: USER, source: "owner", until: null, addedBy: "owner" });
    await handleKofi(form(tip()), deps);
    expect(supporters.rows.get(USER)).toMatchObject({ source: "owner", until: null });
  });

  it("gives a monthly payment its month and some grace, and moves it forward each month", async () => {
    const { supporters, deps } = setup();
    const monthly = (id: string, at: Date) => form(tip({ kofi_transaction_id: id, type: "Subscription", is_subscription_payment: true, timestamp: at.toISOString() }));
    await handleKofi(monthly("m1", NOW), deps);
    expect(supporters.rows.get(USER)!.until).toEqual(new Date(NOW.getTime() + 35 * DAY));
    const next = new Date(NOW.getTime() + 30 * DAY);
    await handleKofi(monthly("m2", next), { ...deps, now: () => next });
    expect(supporters.rows.get(USER)!.until).toEqual(new Date(next.getTime() + 35 * DAY));
  });

  it("marks nobody for a small tip, a shop order or an unknown name, and says so", async () => {
    for (const payment of [tip({ amount: "2.00" }), tip({ currency: "JPY", amount: "100" }), tip({ type: "Shop Order" }), tip({ message: "keep it up!" }), tip({ message: "Discord: stranger" })]) {
      const { supporters, notices, deps } = setup();
      expect((await handleKofi(form(payment), deps)).status).toBe(200);
      expect(supporters.rows.size).toBe(0);
      expect(notices[0]).toContain("nobody was marked");
    }
    expect(paidUntil(tip({ timestamp: "2030-01-01T00:00:00Z" }), NOW)).toEqual(new Date(NOW.getTime() + 365 * DAY));
  });

  it("reads the Discord account from what the payer gave", () => {
    expect(discordHint(tip({ discord_userid: USER, message: "" }))).toEqual({ id: USER });
    expect(discordHint(tip({ message: `thanks <@${USER}>` }))).toEqual({ id: USER });
    for (const message of ["Discord: Kim_WoW", "my discord is kim_wow.", "Discord : kim_wow", "pseudo discord = kim_wow", "merci! @kim_wow", "kim_wow", " @kim_wow "]) {
      expect(discordHint(tip({ message })), message).toEqual({ username: "kim_wow" });
    }
    expect(discordHint(tip({ message: "", discord_username: "kim_wow#0" }))).toEqual({ username: "kim_wow" });
    for (const message of ["love your discord bot", "keep it up", "", "kim@example.com"]) expect(discordHint(tip({ message })), message).toBeNull();
  });

  it("passes the payment on as received, and asks Ko-fi to resend when it cannot", async () => {
    const sent: string[] = [];
    const send = vi.fn(async (_url: unknown, init?: RequestInit) => { sent.push(String(init?.body)); return new Response("ok"); });
    const ok = setup({ forward: forwardTo("https://dashboard.example/webhooks/kofi", send as typeof fetch) });
    const body = form(tip());
    expect((await handleKofi(body, ok.deps)).status).toBe(200);
    expect(sent).toEqual([body]);
    const down = setup({ forward: forwardTo("https://dashboard.example/webhooks/kofi", (async () => new Response("no", { status: 500 })) as typeof fetch) });
    expect((await handleKofi(body, down.deps)).status).toBe(502);
    expect(down.supporters.rows.has(USER)).toBe(true);
  });

  it("is forwarded to the bot by the website Worker, POST only", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => { calls.push(url); return Response.json({ ok: true }); }));
    const env = { ASSETS: { fetch: async () => new Response("", { status: 404 }) } };
    const post = await worker.fetch(new Request(`https://guildedwow.com${KOFI_PATH}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form(tip()) }), env);
    expect(post.status).toBe(200);
    expect(calls[0]).toContain(KOFI_PATH);
    expect((await worker.fetch(new Request(`https://guildedwow.com${KOFI_PATH}`), env)).status).toBe(405);
    vi.unstubAllGlobals();
  });
});
