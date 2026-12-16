import { describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

// Guilded 10.1: the companion shows the member's next raid as their Discord status.
const require = createRequire(import.meta.url);
const { statusActivity, whenWord, encodeFrame, decodeFrames, createDiscordStatus } = require("../companion-app/discord-status.cjs");

const answer = (over: Record<string, unknown> = {}) => ({
  applicationId: "999999999", siteUrl: "https://guildedwow.com/", serverOn: true,
  raid: { title: "Hyjal Summit", group: "Pull Before Ready", startsAt: "2026-12-17T00:30:00.000Z", startedAt: null, live: false, guildUrl: "https://guildedwow.com/g/quebec-gold/", language: "en", ...over }
});

describe("companion Discord status", () => {
  it("writes the raid as a Discord activity with guild buttons", () => {
    const activity = statusActivity(answer(), new Date("2026-12-16T22:00:00Z"));
    expect(activity.state).toBe("with Pull Before Ready");
    expect(activity.details).toMatch(/^Raiding Hyjal Summit/);
    expect(activity.buttons).toEqual([{ label: "View the guild", url: "https://guildedwow.com/g/quebec-gold/" }, { label: "Get Guilded", url: "https://guildedwow.com/" }]);
    expect(statusActivity({ ...answer(), raid: null }, new Date())).toBeNull();
    expect(statusActivity(answer({ live: true, startedAt: "2026-12-16T21:00:00.000Z" }), new Date("2026-12-16T22:00:00Z")).details).toBe("Raiding Hyjal Summit now");
  });
  it("names the day in the member's own clock", () => {
    const today = new Date(2026, 11, 16, 12, 0);
    expect(whenWord({ startsAt: new Date(2026, 11, 16, 20, 0).toISOString() }, today)).toBe("tonight");
    expect(whenWord({ startsAt: new Date(2026, 11, 17, 10, 0).toISOString() }, today)).toBe("tomorrow");
    expect(whenWord({ live: true }, today)).toBe("now");
  });
  it("frames and splits Discord IPC messages", () => {
    const one = encodeFrame(1, { cmd: "SET_ACTIVITY" });
    const two = encodeFrame(3, { ping: true });
    const both = Buffer.concat([one, two.subarray(0, 5)]);
    const { frames, rest } = decodeFrames(both);
    expect(frames).toHaveLength(1);
    expect(frames[0].op).toBe(1);
    expect(rest.length).toBe(5);
  });
  it("shows the raid, then clears it when the member turns it off", async () => {
    const config: Record<string, unknown> = { companionCredential: "x".repeat(40), guildDiscordId: "123456789" };
    const ipc = { setActivity: vi.fn(async () => true), clear: vi.fn(async () => undefined) };
    const request = vi.fn<(url: URL, options: unknown) => Promise<{ response: { ok: boolean; status: number }; body: unknown }>>(async () => ({ response: { ok: true, status: 200 }, body: answer() }));
    const onChange = vi.fn();
    const status = createDiscordStatus({ getConfig: () => config, request, headers: () => ({}), ipc, onChange, now: () => new Date("2026-12-16T22:00:00Z") });
    await status.refresh();
    expect(String(request.mock.calls[0]![0])).toBe("https://guilded.kcaron.top/api/v1/me/raid-status?guild=123456789");
    expect(ipc.setActivity).toHaveBeenCalledWith("999999999", expect.objectContaining({ state: "with Pull Before Ready" }));
    expect(onChange).toHaveBeenCalledWith("shown", "Hyjal Summit");
    config["discordStatus"] = false;
    await status.refresh();
    expect(ipc.clear).toHaveBeenCalled();
    expect(request).toHaveBeenCalledTimes(1);
    expect(status.status()).toMatchObject({ on: false });
  });
  it("shows nothing for an older bot that does not know the question", async () => {
    const ipc = { setActivity: vi.fn(async () => true), clear: vi.fn(async () => undefined) };
    const status = createDiscordStatus({ getConfig: () => ({ companionCredential: "x".repeat(40) }), request: async () => ({ response: { ok: false, status: 404 }, body: null }), headers: () => ({}), ipc });
    await status.refresh();
    expect(ipc.setActivity).not.toHaveBeenCalled();
    expect(status.status().error).toBeNull();
  });
  it("ships the file and keeps the window section translated", () => {
    const pkg = JSON.parse(readFileSync(new URL("../companion-app/package.json", import.meta.url), "utf8"));
    expect(pkg.build.files).toContain("discord-status.cjs");
    const fr = JSON.parse(readFileSync(new URL("../companion-app/locales/fr.json", import.meta.url), "utf8"));
    expect(fr["Show my raids on my Discord status"]).toBeTypeOf("string");
  });
});
