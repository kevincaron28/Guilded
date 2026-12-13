import { describe, expect, it, vi } from "vitest";
import worker from "../worker/index.mjs";
import { countVisit, visitEvent } from "../worker/visits.mjs";

const html = (status = 200) => new Response("<html><body>hi</body></html>", { status, headers: { "content-type": "text/html; charset=utf-8" } });
const get = (url: string, headers: Record<string, string> = {}) => new Request(url, { headers });

describe("site visit counts", () => {
  it("counts HTML page views with language, host and a crawler flag, and nothing personal", () => {
    const event = visitEvent(get("https://guildedwow.com/fr/forever/leaderboards/duels/?x=1", { "user-agent": "Mozilla/5.0", cookie: "secret=1" }), html());
    expect(event).toEqual({ indexes: ["page"], blobs: ["page", "guildedwow.com", "/fr/forever/leaderboards/duels/", "fr", "", "visitor", ""], doubles: [200] });
    expect(JSON.stringify(event)).not.toContain("secret");
    expect(visitEvent(get("https://guildedwow.com/players/?lang=fr", { "user-agent": "Googlebot/2.1" }), html())!.blobs.slice(3)).toEqual(["fr", "", "crawler", ""]);
  });

  it("keeps the ?ref= source tag of a marketing link, only as a short plain word", () => {
    expect(visitEvent(get("https://guildedwow.com/leaderboards/guild/quebec-gold?ref=CurseForge"), html())!.blobs[6]).toBe("curseforge");
    expect(visitEvent(get("https://guildedwow.com/start/?ref=discord-help&lang=fr"), html())!.blobs[6]).toBe("discord-help");
    expect(visitEvent(get("https://guildedwow.com/start/?ref=%3Cscript%3E"), html())!.blobs[6]).toBe("");
    expect(visitEvent(get(`https://guildedwow.com/start/?ref=${"a".repeat(40)}`), html())!.blobs[6]).toBe("");
  });

  it("counts downloads, but not resumed parts, revisits, errors, HEAD, API answers or images", () => {
    const file = new Response("exe", { headers: { "content-type": "application/octet-stream" } });
    expect(visitEvent(get("https://guildedwow.com/downloads/Guilded.Companion.Setup.exe"), file)!.indexes).toEqual(["download"]);
    expect(visitEvent(get("https://guildedwow.com/downloads/Guilded-Android.apk"), new Response(null, { status: 302 }))!.indexes).toEqual(["download"]);
    expect(visitEvent(get("https://guildedwow.com/downloads/Guilded.Companion.Setup.exe"), new Response("x", { status: 206 }))).toBeNull();
    expect(visitEvent(get("https://guildedwow.com/"), new Response(null, { status: 304 }))).toBeNull();
    expect(visitEvent(get("https://guildedwow.com/nope/"), html(404))).toBeNull();
    expect(visitEvent(new Request("https://guildedwow.com/", { method: "HEAD" }), html())).toBeNull();
    expect(visitEvent(get("https://guildedwow.com/api/v1/standings"), Response.json({}))).toBeNull();
    expect(visitEvent(get("https://guildedwow.com/images/logo.png"), new Response("", { headers: { "content-type": "image/png" } }))).toBeNull();
  });

  it("does nothing without the SITE_VISITS binding and never throws when the binding fails", () => {
    const request = get("https://guildedwow.com/");
    expect(countVisit({}, request, html(), new URL(request.url))).toBe(false);
    const broken = { SITE_VISITS: { writeDataPoint: () => { throw new Error("quota"); } } };
    expect(countVisit(broken, request, html(), new URL(request.url))).toBe(false);
  });

  it("writes one data point for a page the Worker serves when the binding exists", async () => {
    const writeDataPoint = vi.fn();
    const env = { ASSETS: { fetch: vi.fn(async () => html()) }, SITE_VISITS: { writeDataPoint } };
    const response = await worker.fetch(get("https://guildedwow.com/guide/dungeons/"), env);
    expect(response.status).toBe(200);
    expect(writeDataPoint).toHaveBeenCalledTimes(1);
    expect(writeDataPoint.mock.calls[0]![0].blobs.slice(0, 3)).toEqual(["page", "guildedwow.com", "/guide/dungeons/"]);
    const without = await worker.fetch(get("https://guildedwow.com/guide/dungeons/"), { ASSETS: env.ASSETS });
    expect(without.status).toBe(200);
  });
});
