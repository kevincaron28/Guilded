import { describe, expect, it, vi } from "vitest";
import worker from "../worker/index.mjs";
import { countVisit, visitEvent } from "../worker/visits.mjs";

const html = (status = 200) => new Response("<html><body>hi</body></html>", { status, headers: { "content-type": "text/html; charset=utf-8" } });
const get = (url: string, headers: Record<string, string> = {}) => new Request(url, { headers });

describe("site visit counts", () => {
  it("counts HTML page views with language, host and a crawler flag, and nothing personal", () => {
    const event = visitEvent(get("https://guildedwow.com/fr/forever/leaderboards/duels/?x=1", { "user-agent": "Mozilla/5.0", cookie: "secret=1" }), html());
    expect(event).toEqual({ indexes: ["page"], blobs: ["page", "guildedwow.com", "/fr/forever/leaderboards/duels/", "fr", "", "visitor", "", "plain", "headers"], doubles: [200] });
    expect(JSON.stringify(event)).not.toContain("secret");
    expect(visitEvent(get("https://guildedwow.com/players/?lang=fr", { "user-agent": "Googlebot/2.1" }), html())!.blobs.slice(3)).toEqual(["fr", "", "crawler", "", "plain", "headers"]);
  });

  it("tells a page opened in a browser from a robot that only borrows a browser's name", () => {
    const chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
    const open = (headers: Record<string, string>, asn?: number) => {
      const request = new Request("https://guildedwow.com/", { headers: { "user-agent": chrome, ...headers } });
      if (asn) Object.defineProperty(request, "cf", { value: { asn } });
      return visitEvent(request, html())!.blobs.slice(5);
    };
    const person = { "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" };
    expect(open(person)).toEqual(["visitor", "", "browser", ""]);
    expect(open({})).toEqual(["visitor", "", "plain", "headers"]);
    // A script: Node's own fetch() adds this line by itself.
    expect(open({ "sec-fetch-mode": "cors" })).toEqual(["visitor", "", "plain", "headers"]);
    // A real browser driven from a rented server (Amazon, Hetzner) against a home network (Videotron) and iCloud Private Relay (Cloudflare).
    expect(open(person, 16509)).toEqual(["visitor", "", "plain", "hosting"]);
    expect(open(person, 24940)).toEqual(["visitor", "", "plain", "hosting"]);
    expect(open(person, 5769)).toEqual(["visitor", "", "browser", ""]);
    expect(open(person, 13335)).toEqual(["visitor", "", "browser", ""]);
  });

  it("counts a download asked for by a page's own link as a browser's", () => {
    const file = () => new Response("exe", { headers: { "content-type": "application/octet-stream" } });
    const address = "https://guildedwow.com/downloads/Guilded.Companion.Setup.exe";
    expect(visitEvent(get(address, { "sec-fetch-mode": "navigate", "sec-fetch-dest": "empty" }), file())!.blobs[7]).toBe("browser");
    expect(visitEvent(get(address), file())!.blobs[7]).toBe("plain");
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
