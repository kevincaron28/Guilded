import { readFileSync } from "node:fs";
import { once } from "node:events";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const world = vi.hoisted(() => ({
  db: { $queryRaw: vi.fn(), companionCredential: { findFirst: vi.fn() }, errorReport: { create: vi.fn() } }
}));
vi.mock("../src/database.js", () => ({ prisma: world.db }));
vi.mock("../src/config.js", () => ({ config: { COMPANION_API_PORT: 0, COMPANION_API_HOST: "127.0.0.1" } }));

import { startCompanionApi } from "../src/companion-api.js";
import { API_FAILURE_HOURLY_MAX, API_FAILURE_REPEAT_MS, apiRoute, createApiFailureReporter } from "../src/services/api-failure-report.js";
import { HEALTH_CACHE_MS, HEALTH_RETRY_HUNG_MS, createDatabaseCheck } from "../src/services/database-health.js";
import { installDiagnosticConsole } from "../src/services/diagnostic-privacy.js";

describe("database check", () => {
  it("is not ok when the query fails or takes too long, and recovers", async () => {
    let clock = 0;
    const query = vi.fn<() => Promise<unknown>>().mockRejectedValueOnce(new Error("down")).mockResolvedValue(1);
    const check = createDatabaseCheck(query, 20, () => clock);
    await expect(check()).resolves.toBe(false);
    await expect(check()).resolves.toBe(false);
    expect(query).toHaveBeenCalledTimes(1);
    clock += HEALTH_CACHE_MS;
    await expect(check()).resolves.toBe(true);
  });

  it("shares one hung query between callers, and tries again later", async () => {
    let clock = 0;
    const query = vi.fn<() => Promise<unknown>>().mockReturnValueOnce(new Promise(() => undefined)).mockResolvedValue(1);
    const check = createDatabaseCheck(query, 20, () => clock);
    await expect(Promise.all([check(), check()])).resolves.toEqual([false, false]);
    expect(query).toHaveBeenCalledTimes(1);
    clock += HEALTH_RETRY_HUNG_MS;
    await expect(check()).resolves.toBe(true);
  });
});

describe("companion API failure reports", () => {
  it("names the route without anything the caller chose", () => {
    expect(apiRoute("GET", "/api/v1/standings?guild=123")).toBe("GET /api/v1/standings");
    expect(apiRoute("GET", "/leaderboards/character/Some-Name")).toBe("GET /leaderboards/…");
    expect(apiRoute("GET", "/me")).toBe("GET /me");
  });

  it("sends one per route and kind, and never more than the hourly maximum", () => {
    let clock = 0;
    const report = vi.fn();
    const send = createApiFailureReporter(report, () => clock);
    const fault = new TypeError("a"); // one fault: the same frames every time
    expect(send(fault, "GET /a")).toBe(true);
    expect(send(fault, "GET /a")).toBe(false);
    for (let i = 0; i < 100; i++) send(fault, `GET /${i}`);
    expect(report).toHaveBeenCalledTimes(API_FAILURE_HOURLY_MAX);
    clock += 3_600_000 + API_FAILURE_REPEAT_MS;
    expect(send(fault, "GET /a")).toBe(true);
  });
});

describe("over HTTP", () => {
  let server: ReturnType<typeof startCompanionApi>;
  let address = "";
  beforeAll(async () => {
    server = startCompanionApi({ isReady: () => true, guilds: { fetch: vi.fn() } } as never);
    await once(server, "listening");
    const bound = server.address();
    if (!bound || typeof bound === "string") throw new Error("Test server address unavailable");
    address = `http://127.0.0.1:${bound.port}`;
  });
  afterAll(async () => { server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); });

  it("answers /health not-ok when the database does not, keeping the old fields", async () => {
    world.db.$queryRaw.mockRejectedValue(new Error("Connection terminated unexpectedly"));
    const response = await fetch(`${address}/health`);
    expect(response.status).toBe(503);
    const body = await response.json() as Record<string, unknown>;
    expect(body).toMatchObject({ ok: false, database: "unavailable", protocolVersion: expect.any(Number) });
    for (const field of ["botVersion", "features", "commands"]) expect(body).toHaveProperty(field);
  });

  it("saves one report for a repeated 503, and none for a bad request", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    world.db.errorReport.create.mockResolvedValue({ id: "report-12345678" });
    world.db.companionCredential.findFirst.mockRejectedValue(new TypeError("boom"));
    const standings = () => fetch(`${address}/api/v1/standings?guild=123`, { headers: { "x-companion-credential": "x".repeat(43) } });
    expect((await standings()).status).toBe(503);
    expect((await standings()).status).toBe(503);
    const bad = await fetch(`${address}/api/v1/addon-pairings`, { method: "POST", body: "{not json" });
    expect(bad.status).toBe(400);
    await vi.waitFor(() => expect(world.db.errorReport.create).toHaveBeenCalledTimes(1));
    expect(world.db.errorReport.create.mock.calls[0]![0].data).toMatchObject({ source: "Companion API" });
    quiet.mockRestore();
  });
});

describe("deploy/update.sh error search (static)", () => {
  const update = readFileSync("deploy/update.sh", "utf8");

  it("searches for text the bot's log really keeps", () => {
    const searched = /grep -A8 '([^']+)'/.exec(update)?.[1];
    expect(searched).toBe("Command registration failed");
    expect(readFileSync("src/main.ts", "utf8")).toContain("console.warn(`Command registration failed for guild ${guildId}`");
    const warn = vi.fn(), target = { error: vi.fn(), warn };
    const restore = installDiagnosticConsole(target);
    target.warn("Command registration failed for guild 123456789012345678", new Error("refused"));
    restore();
    expect(warn.mock.calls[0]![0]).toContain(searched);
  });

  it("reads the command state even while /health answers 503", () => {
    expect(update).toContain('curl -sS --max-time 10 "http://127.0.0.1:$PORT/health" 2>/dev/null');
  });
});
