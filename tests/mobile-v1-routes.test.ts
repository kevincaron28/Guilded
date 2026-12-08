import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MOBILE_V1_ROUTES, findMobileRoute } from "../src/mobile-v1/index.js";

// Phone app 1.0: every route in src/mobile-v1/ must also be forwarded by the website Worker, which lists the paths it passes on.
describe("phone 1.0 routes", () => {
  const worker = readFileSync(new URL("../worker/index.mjs", import.meta.url), "utf8");
  it("are each forwarded by the Worker with their method", () => {
    expect(MOBILE_V1_ROUTES.length).toBeGreaterThanOrEqual(19);
    for (const route of MOBILE_V1_ROUTES) {
      const line = worker.split("\n").find((text) => text.includes(`["${route.path}", [`));
      expect(line, route.path).toBeDefined();
      expect(line, `${route.method} ${route.path}`).toContain(`"${route.method}"`);
    }
  });
  it("are unique and found by method and path", () => {
    const keys = MOBILE_V1_ROUTES.map((route) => `${route.method} ${route.path}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(findMobileRoute("GET", "/api/v1/me/polls")?.path).toBe("/api/v1/me/polls");
    expect(findMobileRoute("DELETE", "/api/v1/me/polls")).toBeNull();
  });
});
